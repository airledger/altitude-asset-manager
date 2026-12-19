-- Review B18: saving a contract was four separate requests (contract, installs, price, visits), so a failure
-- part way left a contract with no price or half its installs. Changing the visits or the start date only
-- filled gaps: going from 4 visits a year to 2 left all 4 booked, and moving the start left the old dates.
-- save_contract does it all in one transaction, and cancels future visits nobody is assigned to that no longer
-- fit the schedule (or whose install is no longer covered) before booking what's missing. Visits an engineer
-- has been given are left for the owner to deal with.

create or replace function public.save_contract(p_org uuid, p_contract jsonb, p_systems uuid[], p_price numeric,
  p_billing text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  cid uuid := nullif(p_contract ->> 'id', '')::uuid;
  k public.contracts;
  step int;
begin
  if not public.is_owner(p_org) then
    raise exception 'Only business owners can change contracts' using errcode = '42501';
  end if;
  if cid is null then
    insert into public.contracts (org_id, client_id, name, start_date, end_date, visits_per_year, visit_type,
      auto_renew, notes)
    values (p_org, (p_contract ->> 'client_id')::uuid, coalesce(p_contract ->> 'name', 'Planned maintenance'),
      (p_contract ->> 'start_date')::date, (p_contract ->> 'end_date')::date,
      coalesce((p_contract ->> 'visits_per_year')::int, 1), coalesce(p_contract ->> 'visit_type', 'Annual service'),
      coalesce((p_contract ->> 'auto_renew')::boolean, true), coalesce(p_contract ->> 'notes', ''))
    returning * into k;
  else
    update public.contracts set
      client_id = (p_contract ->> 'client_id')::uuid,
      name = coalesce(p_contract ->> 'name', name),
      start_date = (p_contract ->> 'start_date')::date,
      end_date = (p_contract ->> 'end_date')::date,
      visits_per_year = coalesce((p_contract ->> 'visits_per_year')::int, visits_per_year),
      visit_type = coalesce(p_contract ->> 'visit_type', visit_type),
      auto_renew = coalesce((p_contract ->> 'auto_renew')::boolean, auto_renew),
      notes = coalesce(p_contract ->> 'notes', notes),
      updated_at = now()
    where id = cid and org_id = p_org
    returning * into k;
    if not found then raise exception 'That contract no longer exists' using errcode = 'P0002'; end if;
  end if;

  delete from public.contract_systems where contract_id = k.id and not (system_id = any (coalesce(p_systems, '{}')));
  insert into public.contract_systems (contract_id, system_id, org_id)
    select k.id, s, p_org from unnest(coalesce(p_systems, '{}')) s
    on conflict do nothing;

  insert into public.contract_prices (contract_id, org_id, price, billing)
    values (k.id, p_org, coalesce(p_price, 0), coalesce(p_billing, 'yearly'))
    on conflict (contract_id) do update set price = excluded.price, billing = excluded.billing, updated_at = now();

  -- Visits that no longer belong: unassigned, still to come, and not near any date on the new schedule.
  step := 12 / k.visits_per_year;
  update public.jobs j set status = 'cancelled', updated_at = now()
  where j.contract_id = k.id and j.status = 'booked' and j.deleted_at is null and j.date >= current_date
    and j.engineer_id is null and j.engineer = ''
    and (k.status <> 'active'
      or not (j.system_id = any (coalesce(p_systems, '{}')))
      or not exists (
        select 1 from generate_series(0, k.visits_per_year - 1) v,
          lateral (select (k.start_date + make_interval(months => v * step))::date d) x
        where x.d < k.end_date and j.date between x.d - (step * 15) and x.d + (step * 15 - 1)));

  return jsonb_build_object('id', k.id, 'booked', public.book_contract_visits(k.id));
end $$;
revoke execute on function public.save_contract(uuid, jsonb, uuid[], numeric, text) from public, anon;
grant execute on function public.save_contract(uuid, jsonb, uuid[], numeric, text) to authenticated;
