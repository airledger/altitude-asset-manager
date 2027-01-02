-- What each plan includes: contracts and the customer portal on Pro and above; the live accounts link and
-- subcontractors on Complete only. Moving down stops new ones but leaves what's there, and moving up brings it back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(51);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000f', 'olivia@a.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'cara@customer.test'),
  ('00000000-0000-0000-0000-0000000000c2', 'carl@customer.test');
update public.platform set require_invite = false;
create function pg_temp.as_user(u uuid) returns void language sql security definer as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'email',
    (select email from auth.users where id = u))::text, true) $$;
create function pg_temp.on_plan(p text, s text default 'active') returns void language sql security definer as $$
  update public.org_plans set plan = p, status = s where org_id = (select id from public.orgs where name = 'Cool Co') $$;
grant execute on all functions in schema pg_temp to authenticated;

select is((select string_agg(code || ':' || array_to_string(features, ','), ' ' order by sort) from public.plans),
  'starter: pro:contracts,portal complete:contracts,portal,accounts_sync,subcontractors', 'what each plan includes');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
create temp table biz as select public.create_business('Cool Co', null) id;
select throws_ok($$ select public.plan_has((select id from biz), 'portal') $$, '42501', null,
  'only the server asks about a business''s plan');
reset role;
grant select on biz to service_role;

-- ---------- a trial ----------
select ok(public.plan_has((select id from biz), f), 'a new trial includes ' || f)
  from unnest(array['contracts', 'portal', 'accounts_sync', 'subcontractors']) f;

-- ---------- set up on the trial: one of everything ----------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
insert into public.clients (id, org_id, name) values
  ('c0000000-0000-0000-0000-0000000000cc', (select id from biz), 'Client'),
  ('c0000000-0000-0000-0000-0000000000cd', (select id from biz), 'Other client');
insert into public.systems (id, org_id, client_id, name) values
  ('50000000-0000-0000-0000-0000000000cc', (select id from biz), 'c0000000-0000-0000-0000-0000000000cc', 'Site');
create temp table con as select (public.save_contract((select id from biz), jsonb_build_object(
  'client_id', 'c0000000-0000-0000-0000-0000000000cc', 'start_date', current_date - 330, 'end_date', current_date + 35,
  'visits_per_year', 12), array['50000000-0000-0000-0000-0000000000cc'::uuid], 1200, 'monthly') ->> 'id')::uuid id;
insert into public.people (id, org_id, name, email, sub) values
  ('9e000000-0000-0000-0000-000000000005', (select id from biz), 'Sam', 'sam@subs.test', true),
  ('9e000000-0000-0000-0000-000000000006', (select id from biz), 'Ed', 'ed@a.test', false);
insert into public.jobs (id, org_id, system_id, type, engineer_id) values
  ('10000000-0000-0000-0000-000000000001', (select id from biz), '50000000-0000-0000-0000-0000000000cc', 'Annual service', '9e000000-0000-0000-0000-000000000005'),
  ('10000000-0000-0000-0000-000000000002', (select id from biz), '50000000-0000-0000-0000-0000000000cc', 'Annual service', null);
create temp table codes as select public.create_portal_invite('c0000000-0000-0000-0000-0000000000cc', '') used,
  public.create_portal_invite('c0000000-0000-0000-0000-0000000000cc', '') waiting;
update public.org_settings set portal_self_booking = true;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select lives_ok($$ select public.accept_portal_invite((select used from codes)) $$, 'a customer joins the portal');
select ok((public.portal_overview('c0000000-0000-0000-0000-0000000000cc') -> 'business' ->> 'can_request')::boolean,
  'and can ask for visits');
select isnt_empty($$ select * from public.portal_slots('c0000000-0000-0000-0000-0000000000cc') $$, 'or pick a time');
reset role;
insert into public.accounts_connections (org_id, system, tenant_id, tokens, expires_at)
  values ((select id from biz), 'xero', 't', 'x', now());

-- ---------- choosing Starter in the trial: the trial carries on with what Starter has ----------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select lives_ok($$ select public.choose_plan((select id from biz), 'starter', 'monthly', 0, '', 'a@cool.test') $$,
  'having contracts, customers and subcontractors doesn''t stop a move to Starter');

-- Contracts.
select throws_ok($$ select public.save_contract((select id from biz), jsonb_build_object(
    'client_id', 'c0000000-0000-0000-0000-0000000000cd', 'start_date', current_date, 'end_date', current_date + 365),
    '{}', 100, 'yearly') $$, 'P0001',
  'Contracts are on the Pro and Complete plans. An owner can change plan in Business → Plan and billing.',
  'Starter can''t add a contract, and says which plans can');
select throws_like($$ insert into public.contracts (org_id, client_id, start_date, end_date) values
  ((select id from biz), 'c0000000-0000-0000-0000-0000000000cd', current_date, current_date + 365) $$,
  'Contracts are on the%', 'nor straight into the table');
select is((select count(*)::int from public.contracts), 1, 'the contract it has is still there');
select is((select price from public.contract_prices), 1200::numeric, 'with its price');
select is((select count(*)::int from public.jobs where contract_id = (select id from con) and status = 'booked'), 1,
  'and its booked visit');
select lives_ok($$ update public.contracts set notes = 'Key at reception' $$, 'it can be changed');
select throws_like($$ update public.contracts set end_date = end_date + 365 $$, 'Contracts are on the%', 'but not made longer');
select throws_like($$ update public.contracts set client_id = 'c0000000-0000-0000-0000-0000000000cd' $$,
  'Contracts are on the%', 'or moved to another client');
select throws_like($$ select public.renew_contract((select id from con)) $$, 'Contracts are on the%', 'or renewed');
update public.jobs set status = 'cancelled' where contract_id = (select id from con);
select is(public.book_contract_visits((select id from con)), 0, 'no more visits are booked');
select cmp_ok(public.bill_due_contracts((select id from biz)), '>', 0, 'it''s still billed to its end');
reset role;
update public.contracts set start_date = current_date - 370, end_date = current_date - 5;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select lives_ok($$ select public.bill_due_contracts((select id from biz)) $$, 'billing still runs once it has ended');
select is((select end_date from public.contracts), current_date - 5, 'without renewing it by itself');
select lives_ok($$ select public.cancel_contract((select id from con)) $$, 'it can be cancelled');
select throws_like($$ update public.contracts set status = 'active' $$, 'Contracts are on the%', 'but not brought back');

-- The portal.
select throws_like($$ select public.create_portal_invite('c0000000-0000-0000-0000-0000000000cc', '') $$,
  'The customer portal is on the Pro and Complete plans.%', 'Starter can''t invite a customer');
select throws_like($$ insert into public.portal_users (client_id, user_id, org_id) values
  ('c0000000-0000-0000-0000-0000000000cc', '00000000-0000-0000-0000-0000000000c2', (select id from biz)) $$,
  'The customer portal is on the%', 'nor add one straight into the table');
select is((select count(*)::int from public.portal_users), 1, 'the customer it has is still there');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select throws_ok($$ select public.accept_portal_invite((select waiting from codes)) $$, null,
  'Cool Co isn''t adding anyone to their portal at the moment. Please contact them directly.',
  'a link sent before doesn''t let anyone new in, and says nothing about the plan');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select is(jsonb_array_length(public.portal_overview('c0000000-0000-0000-0000-0000000000cc') -> 'sites'), 1,
  'the customer still sees their records');
select ok(not (public.portal_overview('c0000000-0000-0000-0000-0000000000cc') -> 'business' ->> 'can_request')::boolean,
  'but can''t ask for visits');
select is_empty($$ select * from public.portal_slots('c0000000-0000-0000-0000-0000000000cc') $$, 'or book them');
select throws_ok($$ select public.portal_request('c0000000-0000-0000-0000-0000000000cc', null, 'Service', '') $$, null,
  'Cool Co isn''t taking visit requests here at the moment. Please contact them directly.', 'whatever the app sends');

-- Subcontractors.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
select throws_ok($$ insert into public.people (org_id, name, email, sub) values ((select id from biz), 'Sue', 'sue@subs.test', true) $$,
  'P0001', 'Subcontractors are on the Complete plan. An owner can change plan in Business → Plan and billing.',
  'Starter can''t add a subcontractor');
select throws_like($$ update public.people set sub = true where name = 'Ed' $$, 'Subcontractors are on the%',
  'or make an engineer one');
select lives_ok($$ update public.people set phone = '07700 900000', sub = true, active = true where name = 'Sam' $$,
  'the one it has can be edited');
select is((select engineer_id from public.jobs where id = '10000000-0000-0000-0000-000000000001'),
  '9e000000-0000-0000-0000-000000000005'::uuid, 'and keeps the job they were sent');
select lives_ok($$ update public.jobs set date = current_date + 3, engineer_id = engineer_id
  where id = '10000000-0000-0000-0000-000000000001' $$, 'which can be moved to another day');
select throws_like($$ update public.jobs set engineer_id = '9e000000-0000-0000-0000-000000000005'
  where id = '10000000-0000-0000-0000-000000000002' $$, 'Subcontractors are on the%', 'but they can''t be given another');
select throws_like($$ insert into public.jobs (org_id, system_id, type, engineer_id) values ((select id from biz),
  '50000000-0000-0000-0000-0000000000cc', 'Annual service', '9e000000-0000-0000-0000-000000000005') $$,
  'Subcontractors are on the%', 'or booked on a new one');
select lives_ok($$ update public.jobs set engineer_id = '9e000000-0000-0000-0000-000000000006'
  where id = '10000000-0000-0000-0000-000000000002' $$, 'engineers can');
reset role;

-- Xero and QuickBooks.
set local role service_role;
select throws_ok($$ select public.require_feature((select id from biz), 'accounts_sync') $$, 'P0001',
  'The live link to Xero or QuickBooks is on the Complete plan. An owner can change plan in Business → Plan and billing.',
  'the accounts server function is refused');
select is((select count(*)::int from public.accounts_connections), 1, 'the connection is kept');
select throws_like($$ insert into public.accounts_connections (org_id, system, tenant_id, tokens, expires_at)
  values ((select id from biz), 'quickbooks', 't2', 'x', now()) on conflict (org_id) do update set tenant_id = 't2' $$,
  'The live link to Xero or QuickBooks is on the%', 'and can''t be replaced');
reset role;

-- ---------- moving up ----------
select pg_temp.on_plan('pro');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select lives_ok($$ update public.contracts set status = 'active', end_date = current_date + 200 $$, 'Pro has contracts');
select lives_ok($$ select public.create_portal_invite('c0000000-0000-0000-0000-0000000000cc', '') $$, 'and the portal');
select throws_like($$ update public.people set sub = true where name = 'Ed' $$, 'Subcontractors are on the Complete plan.%',
  'but not subcontractors');
reset role;
select ok(not public.plan_has((select id from biz), 'accounts_sync'), 'or the live accounts link');
select pg_temp.on_plan('complete');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select lives_ok($$ insert into public.jobs (org_id, system_id, type, engineer_id) values ((select id from biz),
  '50000000-0000-0000-0000-0000000000cc', 'Annual service', '9e000000-0000-0000-0000-000000000005') $$,
  'Complete sends subcontractors jobs');
reset role;
select ok(public.plan_has((select id from biz), 'accounts_sync'), 'and has the live accounts link');
select pg_temp.on_plan('starter', 'free');
select ok(public.plan_has((select id from biz), 'accounts_sync') and public.plan_has((select id from biz), 'contracts'),
  'a free business has everything, whatever its plan says');

select * from finish();
rollback;
