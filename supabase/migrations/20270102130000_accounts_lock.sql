-- Invoices already sent to Xero or QuickBooks (Codex review, 2 Jan 2027, must-fix 3).
--
-- 1. Once an invoice is in the connected accounts, Air Ledger's copy is locked: its lines, customer, dates,
--    reference and VAT can't be changed, and it can't be deleted. Changes are made in Xero or QuickBooks, which
--    is where the money is. Before, an edit here never reached the accounts and the two quietly disagreed.
-- 2. Each invoice and customer remembers WHICH company it went to, not just "Xero". After switching to a
--    different Xero or QuickBooks company, invoices sent to the old one show as sent there, unlock (they aren't
--    in the company connected now), and can be sent to the new one; customers are found or made again in the
--    new company instead of using ids from the old one.

alter table public.invoices add column if not exists external_tenant text;
alter table public.client_billing add column if not exists external_tenant text;

-- What's already been sent went to the company connected now (a business can only have had one so far without
-- this column, unless it switched, which is what this fixes).
update public.invoices i set external_tenant = c.tenant_id
  from public.accounts_connections c
  where c.org_id = i.org_id and c.system = i.external_system and i.external_id is not null and i.external_tenant is null;
update public.client_billing b set external_tenant = c.tenant_id
  from public.accounts_connections c
  where c.org_id = b.org_id and c.system = b.external_system and b.external_id is not null and b.external_tenant is null;

-- Locked while it's in the connected company's books, or when nothing is connected (it's still in the books
-- it went to). Open again only if a different company is connected now.
create or replace function public.invoice_in_accounts(p_org uuid, p_system text, p_id text, p_tenant text)
returns boolean
language sql stable security definer set search_path = public as $$
  select p_id is not null and p_system in ('xero', 'quickbooks')
    and not exists (select 1 from public.accounts_connections c
                    where c.org_id = p_org and (c.system <> p_system or c.tenant_id is distinct from p_tenant))
$$;
revoke all on function public.invoice_in_accounts(uuid, text, text, text) from public, anon;
grant execute on function public.invoice_in_accounts(uuid, text, text, text) to authenticated, service_role;

create or replace function public.guard_sent_invoice() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  i public.invoices;
  sys text;
begin
  -- Deleting the whole business still takes them.
  if not exists (select 1 from public.orgs where id = coalesce(new.org_id, old.org_id)) then return coalesce(new, old); end if;
  if tg_table_name = 'invoices' then
    i := old;
    if not public.invoice_in_accounts(i.org_id, i.external_system, i.external_id, i.external_tenant) then
      return coalesce(new, old);
    end if;
    if tg_op = 'DELETE' or (new.client_id, new.date, new.due_date, new.reference, new.vat_rate, new.number)
        is distinct from (old.client_id, old.date, old.due_date, old.reference, old.vat_rate, old.number) then
      sys := case i.external_system when 'xero' then 'Xero' else 'QuickBooks' end;
      raise exception 'Invoice % is in %. Change it there: Air Ledger keeps the copy that was sent.', i.number, sys
        using errcode = '23514';
    end if;
    return coalesce(new, old);
  end if;
  -- invoice_lines
  select * into i from public.invoices where id = coalesce(new.invoice_id, old.invoice_id);
  if found and public.invoice_in_accounts(i.org_id, i.external_system, i.external_id, i.external_tenant) then
    sys := case i.external_system when 'xero' then 'Xero' else 'QuickBooks' end;
    raise exception 'Invoice % is in %. Change it there: Air Ledger keeps the copy that was sent.', i.number, sys
      using errcode = '23514';
  end if;
  return coalesce(new, old);
end $$;
revoke all on function public.guard_sent_invoice() from public, anon, authenticated;

drop trigger if exists guard_sent on public.invoices;
create trigger guard_sent before update or delete on public.invoices
  for each row execute function public.guard_sent_invoice();
drop trigger if exists guard_sent on public.invoice_lines;
create trigger guard_sent before insert or update or delete on public.invoice_lines
  for each row execute function public.guard_sent_invoice();

-- The Prices and accounts page and the invoice editor need to know which company is connected.
drop function if exists public.accounts_connection(uuid);
create function public.accounts_connection(p_org uuid)
returns table (system text, tenant_id text, tenant_name text, connected_at timestamptz, last_sync_at timestamptz,
  last_error text)
language sql stable security definer set search_path = public as $$
  select c.system, c.tenant_id, c.tenant_name, c.connected_at, c.last_sync_at, c.last_error
  from public.accounts_connections c
  where c.org_id = p_org and public.is_owner(p_org)
$$;
revoke all on function public.accounts_connection(uuid) from public, anon;
grant execute on function public.accounts_connection(uuid) to authenticated;
