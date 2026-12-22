-- Review B18: save_contract saves everything at once and takes visits off the diary that no longer fit.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000f', 'olivia@a.test');
insert into public.orgs (id, name) values ('a0000000-0000-0000-0000-000000000000', 'Business A');
insert into public.members (org_id, user_id, role, email) values
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000f', 'owner', 'olivia@a.test');
insert into public.clients (id, org_id, name) values
  ('c0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'Harbour Dental');
insert into public.systems (id, org_id, client_id, name) values
  ('50000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a', 'Surgery');

create function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'email',
    (select email from auth.users where id = u))::text, true) $$;
create function pg_temp.booked() returns bigint language sql as $$
  select count(*) from public.jobs where status = 'booked' and deleted_at is null $$;
grant execute on all functions in schema pg_temp to authenticated;
create temp table k (id uuid, start date);
grant all on k to authenticated;
insert into k (start) values (current_date + 1);

select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
update k set id = (public.save_contract('a0000000-0000-0000-0000-000000000000',
  jsonb_build_object('client_id', 'c0000000-0000-0000-0000-00000000000a', 'name', 'Maintenance',
    'start_date', (select start from k), 'end_date', (select start from k) + 365, 'visits_per_year', 4),
  array['50000000-0000-0000-0000-00000000000a']::uuid[], 800, 'quarterly') ->> 'id')::uuid;
reset role;

select is(pg_temp.booked(), 4::bigint, 'four visits booked');
select is((select billing from public.contract_prices where contract_id = (select id from k)), 'quarterly', 'price saved with it');

-- The last visit has been given to an engineer.
update public.jobs set engineer = 'Sam' where contract_id = (select id from k)
  and date = ((select start from k) + interval '9 months')::date;

set local role authenticated;
select is((public.save_contract('a0000000-0000-0000-0000-000000000000',
  jsonb_build_object('id', (select id from k), 'client_id', 'c0000000-0000-0000-0000-00000000000a', 'name', 'Maintenance',
    'start_date', (select start from k), 'end_date', (select start from k) + 365, 'visits_per_year', 2),
  array['50000000-0000-0000-0000-00000000000a']::uuid[], 800, 'quarterly') ->> 'booked')::int, 0, 'nothing new to book');
reset role;
select ok(exists (select 1 from public.jobs where contract_id = (select id from k) and status = 'cancelled'
  and date = ((select start from k) + interval '3 months')::date), 'the visit no longer on the schedule is cancelled');
select ok(exists (select 1 from public.jobs where contract_id = (select id from k) and status = 'booked'
  and engineer = 'Sam'), 'a visit an engineer was given is left alone');
select is(pg_temp.booked(), 3::bigint, 'the two scheduled visits and the assigned one remain');

set local role authenticated;
select throws_ok($$ select public.save_contract('a0000000-0000-0000-0000-000000000000',
  jsonb_build_object('client_id', 'c0000000-0000-0000-0000-00000000000a', 'start_date', current_date,
    'end_date', current_date + 365), array['50000000-0000-0000-0000-00000000000a']::uuid[], 100, 'fortnightly') $$,
  '23514', null, 'a bad billing choice saves nothing');
reset role;

select * from finish();
rollback;
