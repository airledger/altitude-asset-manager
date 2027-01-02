-- Codex review, "worth doing soon" (2 Jan 2027): a subcontractor can only reply to, and complete, a job sent to
-- them; a portal customer can't flood the business with visit requests.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000f', 'olivia@a.test'),
  ('00000000-0000-0000-0000-000000000005', 'sam@subs.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'pat@harbour.test');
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
grant execute on all functions in schema pg_temp to authenticated;

-- The owner sends a job to Sam, a subcontractor, and invites Sam and the customer.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
insert into public.people (id, org_id, name, email, sub, company) values
  ('9e000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000000', 'Sam', 'sam@subs.test', true, 'Sam Cooling Ltd'),
  ('9e000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000000', 'Kim', 'kim@subs.test', true, 'Kim Air');
create temp table code as select public.invite_person('9e000000-0000-0000-0000-000000000005') c,
  public.create_portal_invite('c0000000-0000-0000-0000-00000000000a', 'pat@harbour.test') portal;
insert into public.jobs (id, org_id, system_id, type, status, date, time, engineer_id, engineer) values
  ('10000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-00000000000a',
   'Annual service', 'booked', current_date + 3, '09:00', '9e000000-0000-0000-0000-000000000005', 'Sam');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
set local role authenticated;
select public.join_business((select c from code));
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select public.accept_portal_invite((select portal from code));
reset role;

-- ---------- subcontractors ----------
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
set local role authenticated;
select throws_ok($$ update public.jobs set status = 'cancelled' where id = '10000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'a subcontractor can''t cancel the job');
select throws_ok($$ update public.jobs set date = current_date + 10 where id = '10000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'or move it to another day');
select throws_ok($$ update public.jobs set time = '15:00' where id = '10000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'or another time');
select throws_ok($$ update public.jobs set engineer_id = '9e000000-0000-0000-0000-000000000006', engineer = 'Kim'
  where id = '10000000-0000-0000-0000-000000000001' $$, '42501', null, 'or hand it to someone else');
select throws_ok($$ update public.jobs set deleted_at = now() where id = '10000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'or delete it');
select throws_ok($$ update public.jobs set notes = 'Free service' where id = '10000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'or change the business''s notes');
select lives_ok($$ select public.sub_reply('10000000-0000-0000-0000-000000000001', true) $$, 'they can reply to it');
select lives_ok($$ update public.jobs set status = 'completed', completed_at = now(), date = current_date, type = 'Service + repair'
  where id = '10000000-0000-0000-0000-000000000001' $$, 'and complete it, with the day it was done and what it was');
reset role;
select is((select status || ' ' || date::text || ' ' || type from public.jobs where id = '10000000-0000-0000-0000-000000000001'),
  'completed ' || current_date::text || ' Service + repair', 'the job shows it done');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select lives_ok($$ update public.jobs set notes = 'Checked' where id = '10000000-0000-0000-0000-000000000001' $$,
  'the business can still change it');
reset role;

-- ---------- portal requests ----------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select lives_ok($$ select public.portal_request('c0000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'Repair', 'One', '');
  select public.portal_request('c0000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'Repair', 'Two', '');
  select public.portal_request('c0000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'Repair', 'Three', '') $$,
  'a customer can send three requests');
select throws_ok($$ select public.portal_request('c0000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'Repair', 'Four', '') $$,
  'P0001', 'You already have 3 requests waiting for an answer. The business will be in touch; you can withdraw one to send another.',
  'but not a fourth while three wait for an answer');
reset role;
update public.service_requests set status = 'declined';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select throws_ok($$ select public.portal_request('c0000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'Repair', 'Four', '');
  select public.portal_request('c0000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'Repair', 'Five', '');
  select public.portal_request('c0000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'Repair', 'Six', '') $$,
  'P0001', 'That''s the most requests for today. Please try again tomorrow, or contact the business directly.',
  'and no more than five in a day');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select lives_ok($$ insert into public.service_requests (org_id, client_id, system_id, kind, message)
  values ('a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'Repair', 'Office') $$,
  'the business''s own team isn''t limited');
reset role;

select * from finish();
rollback;
