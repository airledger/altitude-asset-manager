-- Review B17 / S15: save_invoice rewrote the lines of an invoice already part or fully paid, so a £100 invoice
-- paid by card could become £120 still marked Paid, or £80 overpaid with no signal. It now refuses once any
-- payment is recorded. (Same function as 20261104200000_invoices.sql, plus that check.)

create or replace function public.save_invoice(
  p_invoice uuid, p_date date, p_due_date date, p_reference text, p_vat boolean, p_lines jsonb
) returns void
language plpgsql security definer set search_path = public as $$
declare
  inv public.invoices;
begin
  select * into inv from public.invoices where id = p_invoice for update;
  if not found or not public.is_owner(inv.org_id) then
    raise exception 'Only business owners can change invoices' using errcode = '42501';
  end if;
  -- Once money is in, the lines are what the customer paid for: editing them would leave the paid state wrong
  -- (review B17, S15).
  if inv.amount_paid > 0 then
    raise exception 'This invoice has payments against it, so its lines can''t be changed. Raise a new invoice for anything extra.'
      using errcode = '23514';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'An invoice needs at least one line';
  end if;
  update public.invoices set
    date = coalesce(p_date, date),
    due_date = p_due_date,
    reference = coalesce(p_reference, ''),
    vat_rate = case when p_vat then 0.2 else 0 end
  where id = p_invoice;
  delete from public.invoice_lines where invoice_id = p_invoice;
  insert into public.invoice_lines (org_id, invoice_id, position, description, qty, unit_price)
    select inv.org_id, p_invoice, (l.ord - 1)::int, l.v ->> 'desc', (l.v ->> 'qty')::numeric, (l.v ->> 'unit')::numeric
    from jsonb_array_elements(p_lines) with ordinality as l(v, ord);
end $$;
