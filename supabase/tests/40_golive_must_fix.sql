-- The Codex review's must-fix list (2 Jan 2027): the website's forms signed out, one card payment per invoice,
-- invoices already in Xero or QuickBooks, the engineer on a signed report, and the founding offer.
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000f', 'olivia@a.test'),
  ('00000000-0000-0000-0000-00000000000e', 'ed@a.test'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@b.test');
insert into public.orgs (id, name) values
  ('a0000000-0000-0000-0000-000000000000', 'Business A'),
  ('b0000000-0000-0000-0000-000000000000', 'Business B');
insert into public.members (org_id, user_id, role, email) values
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000f', 'owner', 'olivia@a.test'),
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000e', 'member', 'ed@a.test'),
  ('b0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000b', 'owner', 'bob@b.test');
insert into public.org_plans (org_id, trial_ends) values
  ('a0000000-0000-0000-0000-000000000000', current_date + 30),
  ('b0000000-0000-0000-0000-000000000000', current_date + 30)
  on conflict (org_id) do update set status = 'trial', trial_ends = excluded.trial_ends;
insert into public.clients (id, org_id, name) values
  ('c0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'Harbour Dental');
insert into public.systems (id, org_id, client_id, name) values
  ('50000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a', 'Site');

create function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'email',
    (select email from auth.users where id = u))::text, true) $$;
create function pg_temp.from_ip(ip text) returns void language sql as $$
  select set_config('request.headers', json_build_object('x-forwarded-for', ip)::text, true) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- ==================== 1. the website's forms, signed out ====================
select set_config('request.jwt.claims', '', true);
select pg_temp.from_ip('203.0.113.7');
set local role anon;
select is(public.request_demo('Pat', 'Cool Air Ltd', 'Pat@Cool.test', '0117', '3', 'Mornings', 'Labels', 'google') ->> 'status',
  'saved', 'signed out, a demo request is saved');
select is(public.request_demo('Pat Jones', 'Cool Air Ltd', 'pat@cool.test', null, null, null, 'Labels and invoices') ->> 'status',
  'duplicate', 'a second one from the same email that day says so');
select is(public.request_demo('Pat', 'Cool', 'bot@spam.test', p_website => 'http://x') ->> 'status', 'rejected',
  'the hidden field filled in is turned away');
select is(public.request_demo('Cheap pills www.spam.test', 'Spam', 'bot2@spam.test') ->> 'status', 'rejected',
  'so is a link in the name');
select throws_ok($$ select public.request_demo('', 'Cool', 'x@cool.test') $$, '22023', null, 'a request with no name is refused');
select is(public.join_waitlist('Sam', 'Sam Cooling', 'sam@cool.test', '2') ->> 'status', 'saved', 'the waiting list saves');
select is(public.join_waitlist('Sam Smith', 'Smith Cooling', 'SAM@cool.test', null, 'Spreadsheets') ->> 'status',
  'updated', 'signing up again says so');
select throws_ok($$ select * from public.demo_requests $$, '42501', null, 'signed out, nobody reads the requests');
reset role;
select is((select count(*)::int from public.demo_requests), 1, 'one request kept for the two');
select is((select name || ' / ' || notes || ' / ' || phone from public.demo_requests), 'Pat Jones / Labels and invoices / 0117',
  'with the newer details, and the phone number from the first');
select is((select name || ' / ' || business || ' / ' || current_system from public.waitlist), 'Sam Smith / Smith Cooling / Spreadsheets',
  'the waiting list has the corrected details');
select isnt((select min(ip_hash) from public.form_attempts), '203.0.113.7', 'the connection''s address itself isn''t kept');
set local role anon;
-- 6 tries so far from this connection; 9 more makes 15, the last 5 over the limit.
select is((select count(*)::int from generate_series(1, 9) n
  where public.join_waitlist('N' || n, 'B', 'n' || n || '@flood.test') ->> 'status' = 'limited'), 5,
  'more than 10 tries an hour from one connection are held back');
select pg_temp.from_ip('198.51.100.9');
select is(public.join_waitlist('Other', 'B', 'other@cool.test') ->> 'status', 'saved', 'while other people can still sign up');
reset role;

-- ==================== 2. one card payment per invoice ====================
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
create temp table inv as select public.create_invoice('a0000000-0000-0000-0000-000000000000',
  'c0000000-0000-0000-0000-00000000000a', null, current_date, current_date + 14, '', false,
  '[{"desc":"Callout","qty":1,"unit":100}]'::jsonb, false) id;
grant select on inv to authenticated, service_role;
select throws_ok($$ select * from public.invoice_checkouts $$, '42501', null, 'the open checkouts are the server''s only');
reset role;
insert into public.invoice_checkouts (invoice_id, org_id, stripe_account, session_id, url, amount_pence)
  values ((select id from inv), 'a0000000-0000-0000-0000-000000000000', 'acct_1', 'cs_1', 'https://pay', 10000);
select ok(public.record_card_payment((select id from inv), 'cs_1', 100, 'gbp'), 'a checkout paid is recorded');
select is((select count(*)::int from public.invoice_checkouts), 0, 'and is no longer open');
select ok(not public.record_card_payment((select id from inv), 'cs_1', 100, 'gbp'), 'Stripe telling us twice counts once');
select is((select overpaid from public.invoices where id = (select id from inv)), 0::numeric, 'not overpaid');
select ok(public.record_card_payment((select id from inv), 'cs_2', 100, 'gbp'), 'money that still comes in twice is recorded');
select is((select overpaid from public.invoices where id = (select id from inv)), 100::numeric, 'shows as overpaid by that much');
select is((select count(*)::int from public.audit_log where action = 'overpaid'), 1, 'and is in the audit log');

-- ==================== 3. invoices already in the accounts ====================
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
create temp table inv2 as select public.create_invoice('a0000000-0000-0000-0000-000000000000',
  'c0000000-0000-0000-0000-00000000000a', null, current_date, current_date + 14, '', false,
  '[{"desc":"Service","qty":1,"unit":80}]'::jsonb, false) id;
grant select on inv2 to authenticated, service_role;
reset role;
insert into public.accounts_connections (org_id, system, tenant_id, tenant_name, tokens, expires_at)
  values ('a0000000-0000-0000-0000-000000000000', 'xero', 'tenant-1', 'Company One', 'x', now());
update public.invoices set external_system = 'xero', external_id = 'X-1', external_tenant = 'tenant-1', status = 'exported'
  where id = (select id from inv2);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select throws_like($$ select public.save_invoice((select id from inv2), current_date, current_date + 14, '', false,
  '[{"desc":"Service","qty":1,"unit":95}]'::jsonb) $$, '%is in Xero. Change it there%', 'an invoice in Xero can''t be edited here');
select throws_ok($$ update public.invoice_lines set unit_price = 1 where invoice_id = (select id from inv2) $$, '23514', null,
  'nor its lines directly');
select throws_ok($$ delete from public.invoices where id = (select id from inv2) $$, '23514', null, 'nor deleted');
select lives_ok($$ update public.invoices set status = 'draft' where id = (select id from inv2) $$,
  'it can still be marked to send again');
select lives_ok($$ update public.invoices set status = 'exported' where id = (select id from inv2) $$, 'and back');
reset role;
delete from public.accounts_connections where org_id = 'a0000000-0000-0000-0000-000000000000';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select throws_ok($$ update public.invoices set reference = 'x' where id = (select id from inv2) $$, '23514', null,
  'disconnected, it''s still locked (it''s still in those books)');
reset role;
insert into public.accounts_connections (org_id, system, tenant_id, tenant_name, tokens, expires_at)
  values ('a0000000-0000-0000-0000-000000000000', 'xero', 'tenant-2', 'Company Two', 'x', now());
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select lives_ok($$ select public.save_invoice((select id from inv2), current_date, current_date + 14, '', false,
  '[{"desc":"Service","qty":1,"unit":95}]'::jsonb) $$, 'after switching to another company it can be edited, to send there');
select is((select tenant_id from public.accounts_connection('a0000000-0000-0000-0000-000000000000')), 'tenant-2',
  'the owner can see which company is connected');
reset role;

-- ==================== 4. the engineer on the signed report ====================
-- Ed joined as a member, so he's in the team already.
update public.people set id = '9e000000-0000-0000-0000-00000000000e', name = 'Ed Engineer', fgas_cert = 'ED-123'
  where user_id = '00000000-0000-0000-0000-00000000000e';
insert into public.people (id, org_id, name, email, fgas_cert) values
  ('9e000000-0000-0000-0000-00000000000d', 'a0000000-0000-0000-0000-000000000000', 'Dee New', 'dee@a.test', '');
insert into public.jobs (id, org_id, system_id, type, status, date, completed_at, engineer, engineer_id) values
  ('10000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-00000000000a', 'Annual service', 'completed', current_date, now(), 'Ed Engineer', '9e000000-0000-0000-0000-00000000000e'),
  ('10000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-00000000000a', 'Annual service', 'completed', current_date, now(), 'Dee New', '9e000000-0000-0000-0000-00000000000d');
insert into public.files (id, org_id, bucket, path, kind) values
  ('f0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000000', 'photos', 'a0000000-0000-0000-0000-000000000000/sig.png', 'signature');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
-- The owner finishes Ed's paperwork on a phone last used by someone with another certificate.
insert into public.job_signoffs (job_id, org_id, engineer_name, engineer_cert, customer_name, engineer_signature_file_id, customer_absent, absent_note)
  values ('10000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'Olivia Owner', 'LEFT-ON-PHONE', 'Pat',
    'f0000000-0000-0000-0000-000000000001', true, 'Out');
select is((select engineer_name || ' / ' || engineer_cert from public.job_signoffs where job_id = '10000000-0000-0000-0000-00000000000a'),
  'Ed Engineer / ED-123', 'the report names the job''s engineer with their own certificate, whoever signs in');
select is((select signed_by from public.job_signoffs where job_id = '10000000-0000-0000-0000-00000000000a'),
  '00000000-0000-0000-0000-00000000000f'::uuid, 'and records who was signed in');
insert into public.job_signoffs (job_id, org_id, engineer_name, engineer_cert, engineer_signature_file_id, customer_absent, absent_note)
  values ('10000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-000000000000', 'Someone', 'DEE-9',
    'f0000000-0000-0000-0000-000000000001', true, 'Out');
select is((select engineer_name || ' / ' || engineer_cert from public.job_signoffs where job_id = '10000000-0000-0000-0000-00000000000b'),
  'Dee New / DEE-9', 'a certificate typed in is used only when the engineer has none on file');
select throws_ok($$ update public.job_signoffs set engineer_person_id = '9e000000-0000-0000-0000-00000000000f'
  where job_id = '10000000-0000-0000-0000-00000000000a' $$, '23503', null, 'someone outside the team can''t be named');
reset role;

-- ==================== 6. the founding offer ====================
update public.platform set founding_places = 1, founding_open = true, founding_plan = 'pro', founding_monthly = 30, founding_months = 12;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select lives_ok($$ select public.choose_plan('a0000000-0000-0000-0000-000000000000', 'pro', 'monthly', 0, '', 'a@a.test') $$,
  'A picks Pro monthly in the trial');
select is((select place from public.my_founding('a0000000-0000-0000-0000-000000000000')), 1, 'and gets founding place 1');
select is((select amount_now from public.my_founding('a0000000-0000-0000-0000-000000000000')), 30::numeric, 'paying £30 a month');
select is((select places_left from public.my_founding('a0000000-0000-0000-0000-000000000000')), 0, 'no places left');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
select public.choose_plan('b0000000-0000-0000-0000-000000000000', 'pro', 'monthly', 0, '', 'b@b.test');
select is((select place from public.my_founding('b0000000-0000-0000-0000-000000000000')), null, 'B can''t have more than the places');
select is((select amount_now from public.my_founding('b0000000-0000-0000-0000-000000000000')), 50::numeric, 'so pays the normal price');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select public.choose_plan('a0000000-0000-0000-0000-000000000000', 'pro', 'yearly', 0, '', 'a@a.test');
select is((select place from public.my_founding('a0000000-0000-0000-0000-000000000000')), null,
  'moving to yearly before paying hands the place back (the offer is monthly)');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
select public.choose_plan('b0000000-0000-0000-0000-000000000000', 'pro', 'monthly', 0, '', 'b@b.test');
select is((select place from public.my_founding('b0000000-0000-0000-0000-000000000000')), 1, 'so B can have it');
reset role;
-- B's trial ended a month ago and Air Ledger marks it paying.
update public.org_plans set trial_ends = current_date - 30 where org_id = 'b0000000-0000-0000-0000-000000000000';
update public.org_plans set status = 'active' where org_id = 'b0000000-0000-0000-0000-000000000000';
select is((select founding_starts from public.org_plans where org_id = 'b0000000-0000-0000-0000-000000000000'), current_date - 30,
  'the 12 months start the day the trial ended, when paying started');
select is((select public.plan_amount(o, current_date + 300) from public.org_plans o where org_id = 'b0000000-0000-0000-0000-000000000000'),
  30::numeric, 'month 11 is still £30');
select is((select public.plan_amount(o, (current_date - 30 + interval '12 months')::date) from public.org_plans o
  where org_id = 'b0000000-0000-0000-0000-000000000000'), 50::numeric, 'month 13 goes to the normal £50 by itself');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
select public.cancel_plan('b0000000-0000-0000-0000-000000000000');
reset role;
select is((select founding_place from public.org_plans where org_id = 'b0000000-0000-0000-0000-000000000000'), 1,
  'once paying has started, the place is kept');
set local role authenticated;
select throws_ok($$ update public.org_plans set founding_place = 2 $$, '42501', null, 'owners can''t give themselves a place');
reset role;

select * from finish();
rollback;
