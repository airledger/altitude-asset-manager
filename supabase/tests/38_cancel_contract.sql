-- Cancelling a contract: owners only, in one step, leaving alone what's past or under way.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'olivia@a.test'), ('00000000-0000-0000-0000-00000000000e', 'ed@a.test');
insert into public.orgs (id, name) values ('a0000000-0000-0000-0000-000000000000', 'Business A');
insert into public.members (org_id, user_id, role, email) values
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000a', 'owner', 'olivia@a.test'),
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000e', 'member', 'ed@a.test');
insert into public.clients (id, org_id, name) values
  ('c0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'Harbour Dental');
insert into public.systems (id, org_id, client_id, name) values
  ('50000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a', 'Surgery');
insert into public.contracts (id, org_id, client_id, start_date, end_date) values
  ('d0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a',
   public.uk_today() - 30, public.uk_today() + 335);
insert into public.jobs (id, org_id, system_id, contract_id, type, date, notes, engineer_id)
  select x.id::uuid, 'a0000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-00000000000a',
    'd0000000-0000-0000-0000-00000000000a', 'Annual service', public.uk_today() + x.d, x.n,
    case when x.eng then (select id from public.people where user_id = '00000000-0000-0000-0000-00000000000e') end
  from (values ('10000000-0000-0000-0000-000000000001', -5, 'past', true), ('10000000-0000-0000-0000-000000000002', 0, 'there now', true),
    ('10000000-0000-0000-0000-000000000003', 30, 'given out', true), ('10000000-0000-0000-0000-000000000004', 60, 'unassigned', false))
    x(id, d, n, eng);
insert into public.job_times (org_id, job_id, user_id, name, arrived_at) values
  ('a0000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000e', 'Ed', now());
create function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true) $$;
grant execute on all functions in schema pg_temp to authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
set local role authenticated;
select throws_ok($$ select public.cancel_contract('d0000000-0000-0000-0000-00000000000a') $$, '42501', null, 'an engineer can''t');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select results_eq($$ select public.cancel_contract('d0000000-0000-0000-0000-00000000000a') $$,
  array['10000000-0000-0000-0000-000000000003'::uuid], 'the owner is told which engineers'' visits went');
select is((select status from public.contracts), 'cancelled', 'the contract is cancelled');
select is((select string_agg(notes, ', ' order by notes) from public.jobs where status = 'cancelled'), 'given out, unassigned',
  'with the visits still to come');
select is((select string_agg(notes, ', ' order by notes) from public.jobs where status = 'booked'), 'past, there now',
  'but not one that''s past or an engineer is at');
reset role;
select * from finish();
rollback;
