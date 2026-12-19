-- Review B5: saving accounts settings wrote back the invoice counter read when the page opened, so an invoice
-- drafted meanwhile (or a lower number typed in) made the next create_invoice hit unique (org_id, number) and
-- broke the Invoices page. The counter now changes only through set_invoice_counter, which locks the row and
-- refuses a prefix and number that would reuse an invoice number already given out.

create or replace function public.set_invoice_counter(p_org uuid, p_prefix text, p_next int)
returns void language plpgsql security definer set search_path = public as $$
declare
  pre text := coalesce(p_prefix, '');
  used bigint;
begin
  if not public.is_owner(p_org) then
    raise exception 'Only business owners can change invoice numbering' using errcode = '42501';
  end if;
  if p_next is null or p_next < 1 then raise exception 'The next invoice number must be 1 or more'; end if;
  if length(pre) > 20 then raise exception 'Keep the invoice prefix to 20 characters or fewer'; end if;

  insert into invoice_counters (org_id) values (p_org) on conflict (org_id) do nothing;
  perform 1 from invoice_counters where org_id = p_org for update;

  select max(substr(number, length(pre) + 1)::bigint) into used from invoices
    where org_id = p_org and left(number, length(pre)) = pre and substr(number, length(pre) + 1) ~ '^[0-9]{1,15}$';
  if used is not null and p_next <= used then
    raise exception 'Invoice % is already used. The next number must be % or more.', pre || used, used + 1
      using errcode = '23505';
  end if;

  update invoice_counters set prefix = pre, next_number = p_next, updated_at = now() where org_id = p_org;
end $$;

revoke all on function public.set_invoice_counter(uuid, text, int) from public, anon;
grant execute on function public.set_invoice_counter(uuid, text, int) to authenticated;

-- Only create_invoice and set_invoice_counter (both security definer) change the counter now.
revoke insert, update, delete on public.invoice_counters from anon, authenticated;
