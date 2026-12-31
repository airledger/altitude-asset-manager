-- Money findings (specs/review-2026-12/money.md). Cancelling a contract was two separate requests, so a failure
-- between them left a cancelled contract with its visits still in the diary, and it took away a visit an engineer
-- was already at. Now one step: the contract, and its visits from today on that nobody has arrived at.
-- Returns the visits that had an engineer, so the app can take them out of that person's calendar.
create function public.cancel_contract(p_contract uuid) returns setof uuid
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  select org_id into v_org from public.contracts where id = p_contract for update;
  if v_org is null or not public.is_owner(v_org) then
    raise exception 'Only business owners can cancel contracts' using errcode = '42501';
  end if;
  update public.contracts set status = 'cancelled' where id = p_contract;
  return query
    with gone as (
      update public.jobs j set status = 'cancelled'
      where j.contract_id = p_contract and j.status = 'booked' and j.deleted_at is null and j.date >= public.uk_today()
        and not exists (select 1 from public.job_times t where t.job_id = j.id and t.arrived_at is not null)
      returning j.id, j.engineer_id)
    select id from gone where engineer_id is not null;
end $$;
revoke all on function public.cancel_contract(uuid) from public, anon;
grant execute on function public.cancel_contract(uuid) to authenticated;
