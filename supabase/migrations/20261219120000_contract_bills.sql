-- Review B18: contract billing.
-- * Bill dates were each the last one plus a month, so a contract starting 31 Jan billed 28 Feb, 28 Mar ... for
--   ever, disagreeing with its visits. Period n now starts on start_date + n periods.
-- * Each instalment was round(price × months / 12, 2), so £1,000 a year monthly collected 12 × £83.33 = £999.96.
--   The last instalment of each contract year now makes up the difference.
-- Bills already made on a drifted date (up to 3 days early) count as that period's bill, so none is made twice.

create or replace function public.bill_contract(p_contract uuid, p_vat boolean, p_payment_days int default 14)
returns int
language plpgsql security definer set search_path = public as $$
declare
  k public.contracts;
  p public.contract_prices;
  months int;
  per_year int;
  per numeric;
  amount numeric;
  i int := 0;
  d date;
  inv uuid;
  n int := 0;
  what text;
begin
  select * into k from public.contracts where id = p_contract;
  if not found or not public.is_owner(k.org_id) then
    raise exception 'Only business owners can bill contracts' using errcode = '42501';
  end if;
  select * into p from public.contract_prices where contract_id = p_contract for update;
  if not found or p.billing = 'visit' or p.price <= 0 or k.status <> 'active' then return 0; end if;
  months := case p.billing when 'monthly' then 1 when 'quarterly' then 3 else 12 end;
  per_year := 12 / months;
  per := round(p.price * months / 12.0, 2);

  -- The first period not yet billed: from the start, skipping those before the stored next bill date.
  d := k.start_date;
  while d < coalesce(p.next_bill_date, k.start_date) - 3 loop
    i := i + 1;
    d := (k.start_date + make_interval(months => i * months))::date;
  end loop;

  while d <= current_date and d < k.end_date and n < 24 loop
    if not exists (select 1 from public.contract_bills where contract_id = p_contract
                   and period_start between d - 3 and d) then
      amount := case when i % per_year = per_year - 1 then p.price - per * (per_year - 1) else per end;
      what := k.name || ' – ' || case p.billing
        when 'monthly' then to_char(d, 'FMMonth YYYY')
        when 'quarterly' then to_char(d, 'FMDD Mon YYYY') || ' to ' || to_char((d + make_interval(months => 3))::date - 1, 'FMDD Mon YYYY')
        else to_char(d, 'FMDD Mon YYYY') || ' to ' || to_char((d + make_interval(months => 12))::date - 1, 'FMDD Mon YYYY') end;
      inv := public.create_invoice(k.org_id, k.client_id, null, d, d + p_payment_days, k.name, p_vat,
        jsonb_build_array(jsonb_build_object('desc', what, 'qty', 1, 'unit', amount)), true);
      insert into public.contract_bills (contract_id, period_start, org_id, invoice_id) values (p_contract, d, k.org_id, inv);
      n := n + 1;
    end if;
    i := i + 1;
    d := (k.start_date + make_interval(months => i * months))::date;
  end loop;
  update public.contract_prices set next_bill_date = d where contract_id = p_contract;
  return n;
end $$;
