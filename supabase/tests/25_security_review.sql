-- The security fixes from the December 2026 review (specs/review-2026-12/README.md, S1–S14), one check each.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000f', 'olivia@a.test'),
  ('00000000-0000-0000-0000-00000000000e', 'ed@a.test'),
  ('00000000-0000-0000-0000-000000000005', 'sam@subs.test'),
  ('00000000-0000-0000-0000-000000000007', 'jo@a.test'),
  ('00000000-0000-0000-0000-00000000000b', 'bea@b.test'),
  ('00000000-0000-0000-0000-0000000000ad', 'admin@airledger.test');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');
insert into public.orgs (id, name) values
  ('a0000000-0000-0000-0000-000000000000', 'Business A'),
  ('b0000000-0000-0000-0000-000000000000', 'Business B');
insert into public.members (org_id, user_id, role, email) values
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000f', 'owner', 'olivia@a.test'),
  ('b0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000b', 'owner', 'bea@b.test');
insert into public.clients (id, org_id, name) values
  ('c0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'Harbour Dental'),
  ('c0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-000000000000', 'Cliff Hotel');
insert into public.systems (id, org_id, client_id, name) values
  ('50000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a', 'Surgery'),
  ('50000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000b', 'Restaurant');
create function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'email',
    (select email from auth.users where id = u))::text, true) $$;
grant execute on all functions in schema pg_temp to authenticated;

-- ---------- S1: a subcontractor joining with a plain team code joins as a subcontractor ----------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
insert into public.people (id, org_id, name, email, sub) values
  ('9e000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000000', 'Sam', 'sam@subs.test', true);
create temp table codes as select
  public.create_invite('a0000000-0000-0000-0000-000000000000', null) as sam,
  public.create_invite('a0000000-0000-0000-0000-000000000000', null) as ed,
  public.create_invite('a0000000-0000-0000-0000-000000000000', null) as jo;
grant select on codes to authenticated;
insert into public.jobs (id, org_id, system_id, type, engineer_id) values
  ('10000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000000',
   '50000000-0000-0000-0000-00000000000a', 'Annual service', '9e000000-0000-0000-0000-000000000005');
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
set local role authenticated;
select lives_ok($$ select public.join_business((select sam from codes)) $$, 'Sam joins with a plain team code');
reset role;
select is((select role from public.members where user_id = '00000000-0000-0000-0000-000000000005'), 'sub',
  'and is a subcontractor, because the owner added them as one');

-- ---------- S12: they can't move their job onto another install ----------
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
set local role authenticated;
select throws_ok($$ update public.jobs set system_id = '50000000-0000-0000-0000-00000000000b'
  where id = '10000000-0000-0000-0000-000000000001' $$, '42501', null,
  'a subcontractor can''t move their job to another install');
select is((select count(*)::int from public.clients), 1, 'so they still see only their job''s client');
reset role;

-- ---------- S14: joining has to fit in the plan; plan limits stay private ----------
-- Business A pays for Starter: two engineers, owners included.
update public.org_plans set status = 'active', plan = 'starter', extra_engineers = 0
  where org_id = 'a0000000-0000-0000-0000-000000000000';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
set local role authenticated;
select lives_ok($$ select public.join_business((select ed from codes)) $$, 'Ed joins: two engineers with the owner');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
set local role authenticated;
select throws_like($$ select public.join_business((select jo from codes)) $$,
  'This business''s plan has no room for another engineer%', 'a third engineer can''t join a Starter plan');
select throws_ok($$ select * from public.org_limits('a0000000-0000-0000-0000-000000000000') $$, '42501', null,
  'signed-in users can''t read a business''s plan limits');
select is(public.org_can_add('a0000000-0000-0000-0000-000000000000'), false,
  'and get no answer about a business they''re not in');
reset role;
-- The rest needs the customer portal, which Starter doesn't have.
update public.org_plans set plan = 'complete' where org_id = 'a0000000-0000-0000-0000-000000000000';
select is((select used_by from public.invites where code = (select jo from codes)), null::uuid,
  'the refused invite is still unused');

-- ---------- S3: signatures and sign-offs ----------
insert into public.files (id, org_id, bucket, path, kind) values
  ('f0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000000', 'photos',
   'a0000000-0000-0000-0000-000000000000/signatures/s1.png', 'signature'),
  ('f0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000000', 'photos',
   'a0000000-0000-0000-0000-000000000000/reports/SR-1.pdf', 'report_pdf');
insert into public.jobs (id, org_id, system_id, type, status, date, completed_at) values
  ('10000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000000',
   '50000000-0000-0000-0000-00000000000a', 'Annual service', 'completed', '2026-12-01', now());
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
set local role authenticated;
select throws_ok($$ update public.files set path = 'a0000000-0000-0000-0000-000000000000/signatures/other.png'
  where id = 'f0000000-0000-0000-0000-000000000001' $$, '42501', null, 'a signature file can''t be changed');
reset role;
-- Engineers can't delete files at all; the owner can delete most, but not a signature.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select throws_ok($$ delete from public.files where id = 'f0000000-0000-0000-0000-000000000001' $$, '42501', null,
  'or deleted, even by the owner');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
set local role authenticated;
insert into public.job_signoffs (job_id, org_id, engineer_name, engineer_signature_file_id, customer_absent,
  absent_note, signed_at) values
  ('10000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000000', 'Ed',
   'f0000000-0000-0000-0000-000000000001', true, 'Site closed', '2001-01-01');
select ok((select signed_at > now() - interval '1 minute' from public.job_signoffs), 'the sign-off time is the server''s');
insert into public.service_reports (org_id, job_id, ref, rev, hash, pdf_file_id) values
  ('a0000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000002', 'SR-261201-ABCD', 1, 'h',
   'f0000000-0000-0000-0000-000000000002');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select throws_ok($$ delete from public.job_signoffs where job_id = '10000000-0000-0000-0000-000000000002' $$, '42501', null,
  'once its report is issued, a sign-off can''t be removed, even by the owner');
reset role;

-- ---------- S13: a new-business code works only for the email it was sent to ----------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
set local role authenticated;
create temp table biz_code as select public.create_invite(null, 'someone@new.test') c;
grant select on biz_code to authenticated;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
set local role authenticated;
select throws_ok($$ select public.create_business('Not mine', (select c from biz_code)) $$, null,
  'This invite was sent to a different email address', 'someone else can''t use a new-business code');
reset role;

-- ---------- S2: the text log is the server's; the daily limit holds ----------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
set local role authenticated;
select throws_ok($$ insert into public.sms_log (org_id, kind, sent_to, body)
  values ('a0000000-0000-0000-0000-000000000000', 'other', '+447700900123', 'x') $$, '42501', null,
  'engineers can''t write to the text log');
select throws_ok($$ select public.reserve_sms('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000e',
  300, null, null, null, 'other', '+447700900123', 'x') $$, '42501', null, 'or reserve texts themselves');
reset role;
select ok(public.reserve_sms('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000e', 1,
  'c0000000-0000-0000-0000-0000000000ff', null, null, 'other', '+447700900123', 'x') is not null,
  'the server reserves a text, even with a client id that doesn''t exist');
select ok(public.reserve_sms('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000e', 1,
  null, null, null, 'other', '+447700900123', 'y') is null, 'and that text counts towards the limit');
select throws_ok($$ select public.reserve_sms('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000b',
  300, null, null, null, 'other', '+447700900123', 'x') $$, '42501', null, 'someone outside the business can''t text for it');

-- ---------- S4: report emails are limited and logged ----------
select ok(public.reserve_email('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000e', 1,
  'report', null, array['pat@harbour.test'], 'Your report') is not null, 'a report email is logged');
select ok(public.reserve_email('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000e', 1,
  'report', null, array['pat@harbour.test'], 'Again') is null, 'and the daily limit holds');

-- ---------- S7: an invoice with a card payment can't be deleted ----------
insert into public.invoices (id, org_id, number, client_id, date) values
  ('1e000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000000', 'INV-1',
   'c0000000-0000-0000-0000-00000000000a', '2026-12-01');
insert into public.card_payments (org_id, invoice_id, stripe_session, amount) values
  ('a0000000-0000-0000-0000-000000000000', '1e000000-0000-0000-0000-000000000001', 'cs_test_1', 120);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select throws_ok($$ delete from public.invoices where id = '1e000000-0000-0000-0000-000000000001' $$, '23503', null,
  'an invoice with a card payment can''t be deleted');

-- ---------- S8: undoing an import never removes later work ----------
create temp table imp as select public.import_rows('a0000000-0000-0000-0000-000000000000', null, 'old.csv',
  '[{"client": {"name": "Imported Ltd"}, "system": {"name": "Office"}, "unit": null, "last_service": null}]'::jsonb) r;
insert into public.site_records (org_id, system_id, kind, text)
  select 'a0000000-0000-0000-0000-000000000000', id, 'Site note', 'Key safe by the side door'
  from public.systems where name = 'Office';
select throws_ok($$ select public.undo_import((select (r ->> 'import')::uuid from imp)) $$, '23503', null,
  'a site note added to an imported install stops the undo');
delete from public.site_records where text = 'Key safe by the side door';
select lives_ok($$ select public.undo_import((select (r ->> 'import')::uuid from imp)) $$, 'without it, undo works');

-- ---------- portal codes are long enough ----------
select is(length(public.create_portal_invite('c0000000-0000-0000-0000-00000000000a', 'pat@harbour.test')), 13,
  'portal invite codes have 12 random characters');
reset role;

-- ---------- deleting a whole business still works with payments, signatures and reports in it ----------
select lives_ok($$ select public.delete_business_for('00000000-0000-0000-0000-00000000000f', 'a0000000-0000-0000-0000-000000000000') $$,
  'the business can still be deleted');
select is((select count(*)::int from public.card_payments), 0, 'its payments go with it');

select * from finish();
rollback;
