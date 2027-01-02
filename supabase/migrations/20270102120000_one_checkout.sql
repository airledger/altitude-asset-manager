-- An invoice can't be paid twice by card (Codex review, 2 Jan 2027, must-fix 2).
--
-- Each time the pay link was opened, the payments function made a new Stripe checkout for what was owed, so two
-- tabs (or the email link clicked twice) could both be paid in full. Now each invoice has at most one open
-- checkout: opening the link again gives the same one, and Stripe only lets a checkout be paid once. If what's
-- owed has changed (a part payment came in another way), the old checkout is closed at Stripe before a new one is
-- made. A checkout that's been paid but not yet recorded stops a new one being made.
--
-- invoice_checkouts   the open checkout per invoice. Service key only (the payments function).

create table public.invoice_checkouts (
  invoice_id uuid primary key,
  org_id uuid not null references public.orgs on delete cascade,
  stripe_account text not null,
  session_id text not null,
  url text not null,
  amount_pence int not null check (amount_pence > 0),
  created_at timestamptz not null default now(),
  foreign key (invoice_id, org_id) references public.invoices (id, org_id) on delete cascade
);
create index on public.invoice_checkouts (org_id);
alter table public.invoice_checkouts enable row level security;
revoke all on public.invoice_checkouts from anon, authenticated;

-- If money still comes in twice (paid by card after being marked paid another way, say), it's recorded, and the
-- business is told on the invoice list: it shows as overpaid, with the amount to refund.
alter table public.invoices add column if not exists overpaid numeric not null default 0;

create or replace function public.record_card_payment(p_invoice uuid, p_session text, p_amount numeric,
  p_currency text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v_gross numeric;
begin
  select org_id into v_org from public.invoices where id = p_invoice for update;
  if not found then raise exception 'Invoice not found'; end if;
  insert into public.card_payments (org_id, invoice_id, stripe_session, amount, currency)
    values (v_org, p_invoice, p_session, p_amount, lower(p_currency))
    on conflict (stripe_session) do nothing;
  if not found then return false; end if;
  v_gross := public.invoice_gross(p_invoice);
  update public.invoices set
    amount_paid = amount_paid + p_amount,
    paid_at = case when amount_paid + p_amount >= v_gross then coalesce(paid_at, public.uk_today()) else paid_at end,
    overpaid = greatest(amount_paid + p_amount - v_gross, 0)
  where id = p_invoice;
  delete from public.invoice_checkouts where invoice_id = p_invoice and session_id = p_session;
  if (select overpaid from public.invoices where id = p_invoice) > 0 then
    insert into public.audit_log (org_id, actor, action, entity, entity_id, detail)
      values (v_org, null, 'overpaid', 'invoices', p_invoice::text,
              jsonb_build_object('session', p_session, 'amount', p_amount, 'gross', v_gross));
  end if;
  return true;
end $$;
revoke all on function public.record_card_payment(uuid, text, numeric, text) from public, anon, authenticated;
grant execute on function public.record_card_payment(uuid, text, numeric, text) to service_role;
