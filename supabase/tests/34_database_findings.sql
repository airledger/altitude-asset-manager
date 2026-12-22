-- The database findings from the December 2026 review (specs/review-2026-12/database.md) fixed by
-- 20261222120000_database_findings.sql: live plans, the audit log, and links that stay inside the business.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'olivia@a.test'),
  ('00000000-0000-0000-0000-00000000000b', 'bea@b.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'pat@client.test'),
  ('00000000-0000-0000-0000-0000000000ad', 'admin@airledger.test');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');
insert into public.orgs (id, name) values
  ('a0000000-0000-0000-0000-000000000000', 'Business A'),
  ('b0000000-0000-0000-0000-000000000000', 'Business B');
insert into public.members (org_id, user_id, role) values
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('b0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000b', 'owner');
insert into public.clients (id, org_id, name) values
  ('c0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'Harbour Dental'),
  ('c0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-000000000000', 'Cliff Hotel');
insert into public.systems (id, org_id, client_id, name) values
  ('50000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a', 'Surgery'),
  ('50000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000b', 'Bar');
insert into public.jobs (id, org_id, system_id, type) values
  ('10000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-00000000000a', 'Annual service'),
  ('10000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-00000000000b', 'Annual service');
insert into public.portal_users (client_id, user_id, org_id, email) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-000000000000', 'pat@client.test');
update public.org_settings set portal_self_booking = true where org_id = 'a0000000-0000-0000-0000-000000000000';
create function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'email',
    (select email from auth.users where id = u))::text, true) $$;
create function pg_temp.logged(e text, a text) returns setof public.audit_log language sql security definer as $$
  select * from public.audit_log where entity = e and action = a $$;
grant execute on all functions in schema pg_temp to authenticated;

-- ---------- renewing keeps the contract's length ----------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
insert into public.contracts (id, org_id, client_id, start_date, end_date) values
  ('d0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a', '2026-01-01', '2026-12-31'),
  ('d0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a', current_date, (current_date + interval '1 year')::date),
  ('d0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a', '2026-01-01', '2026-07-01');
select is(public.renew_contract('d0000000-0000-0000-0000-000000000001'), '2027-12-31'::date,
  '1 January to 31 December renews for a year, not eleven months');
select is(public.renew_contract('d0000000-0000-0000-0000-000000000003'), '2027-01-01'::date, 'a six-month contract for six months');

-- ---------- what the audit log says ----------
insert into public.contract_prices (contract_id, org_id, price, billing)
  values ('d0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000000', 1200, 'yearly');
select is((select entity_id from pg_temp.logged('contract_prices', 'insert')), 'd0000000-0000-0000-0000-000000000002',
  'a contract price is logged against its contract');
insert into public.job_quotes (org_id, job_id, quote) values
  ('a0000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-00000000000a', 2500);
select is((select entity_id from pg_temp.logged('job_quotes', 'insert')), '10000000-0000-0000-0000-00000000000a',
  'a quote is logged against its job');
create temp table inv as select public.create_invoice('a0000000-0000-0000-0000-000000000000',
  'c0000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', current_date, null, '', false,
  '[{"desc":"Service","qty":1,"unit":95},{"desc":"Filter","qty":2,"unit":4.5}]') id;
select is((select entity_id from pg_temp.logged('invoices', 'insert')), (select id::text from inv), 'a new invoice is logged');
select is((select jsonb_array_length(detail -> 'after') from pg_temp.logged('invoice_lines', 'insert')), 2,
  'with its lines, in one entry');
select lives_ok($$ select public.save_invoice((select id from inv), current_date, null, '', false,
  '[{"desc":"Service","qty":1,"unit":120}]') $$, 'the owner changes the price');
select is((select detail #>> '{before,0,unit_price}' from pg_temp.logged('invoice_lines', 'delete')), '95',
  'the old price is logged');
select ok(exists (select 1 from pg_temp.logged('invoice_lines', 'insert') where detail #>> '{after,0,unit_price}' = '120'),
  'and the new one');
update public.invoice_lines set unit_price = 130;
select is((select detail #>> '{before,0,unit_price}' || ' ' || (detail #>> '{after,0,unit_price}')
  from pg_temp.logged('invoice_lines', 'update')), '120 130', 'and a line changed on its own');
update public.invoices set reference = 'PO 7';
select is((select count(*)::int from pg_temp.logged('invoices', 'update')), 0, 'a new reference isn''t worth logging');
update public.invoices set due_date = current_date + 30;
select is((select count(*)::int from pg_temp.logged('invoices', 'update')), 1, 'a new due date is');

-- ---------- another business's invoice stays theirs ----------
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
select throws_ok($$ select public.create_invoice('b0000000-0000-0000-0000-000000000000',
  'c0000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000a', current_date, null, '', false,
  '[{"desc":"x","qty":1,"unit":1}]') $$, 'P0001', 'Job not found', 'asking with another business''s job says nothing about its invoice');
reset role;

-- ---------- links can't cross businesses ----------
insert into public.sticker_batches (id, org_id, quantity) values
  ('ba000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-000000000000', 1);
select throws_ok($$ insert into public.sticker_reservations (code, org_id, batch_id) values
  ('AC-XBATC', 'a0000000-0000-0000-0000-000000000000', 'ba000000-0000-0000-0000-00000000000b') $$, '23503', null,
  'a sticker can''t join another business''s batch');
select throws_ok($$ insert into public.job_invites (job_id, org_id, email) values
  ('10000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-000000000000', 'ed@a.test') $$, '23503', null,
  'or an invite another business''s job');

-- ---------- once the plan has ended ----------
insert into public.contract_systems (contract_id, system_id, org_id) values
  ('d0000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select ok((select count(*) > 0 from public.portal_slots('c0000000-0000-0000-0000-00000000000a')), 'a customer is offered places');
reset role;
update public.org_plans set status = 'trial', trial_ends = current_date - 1 where org_id = 'a0000000-0000-0000-0000-000000000000';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from public.portal_slots('c0000000-0000-0000-0000-00000000000a')), 0, 'but not once the plan has ended');
select throws_like($$ select public.portal_request('c0000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a',
  'Service', '', '', current_date + 7, 'am') $$, 'Sorry, that time has just gone%', 'and can''t book one');
select lives_ok($$ select public.portal_request('c0000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a',
  'Repair', 'Dripping') $$, 'they can still ask for a visit');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select is(public.book_contract_visits('d0000000-0000-0000-0000-000000000002'), 0, 'contract visits aren''t booked');
select throws_like($$ select public.renew_contract('d0000000-0000-0000-0000-000000000002') $$, 'Your plan has ended%',
  'or contracts renewed');
select throws_ok($$ select public.plan_is_live('b0000000-0000-0000-0000-000000000000') $$, '42501', null,
  'nobody can ask about another business''s plan');
reset role;
update public.org_plans set status = 'active' where org_id = 'a0000000-0000-0000-0000-000000000000';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select is(public.book_contract_visits('d0000000-0000-0000-0000-000000000002'), 1, 'paying again, the missing visit is booked');
reset role;

-- ---------- deleting a business is recorded ----------
select lives_ok($$ select public.delete_business_for('00000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-000000000000') $$,
  'business B is deleted');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
set local role authenticated;
select is((select deleted_by from public.deleted_businesses where org_id = 'b0000000-0000-0000-0000-000000000000'),
  '00000000-0000-0000-0000-00000000000b'::uuid, 'Air Ledger can see when, and by whom');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select is((select count(*)::int from public.deleted_businesses), 0, 'other businesses can''t');
reset role;
select is((select count(*)::int from public.audit_log where org_id = 'b0000000-0000-0000-0000-000000000000'), 0,
  'and B''s own log went with it');

select * from finish();
rollback;
