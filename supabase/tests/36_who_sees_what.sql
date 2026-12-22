-- Tables the other files don't cover: who can read and change each one, as an owner, an engineer, a subcontractor,
-- a portal customer, another business, Air Ledger's admin and someone signed out.
begin;
create extension if not exists pgtap with schema extensions;
select plan(49);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'olivia@a.test'),
  ('00000000-0000-0000-0000-00000000000e', 'ed@a.test'),
  ('00000000-0000-0000-0000-000000000005', 'sam@subs.test'),
  ('00000000-0000-0000-0000-00000000000b', 'bea@b.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'pat@client.test'),
  ('00000000-0000-0000-0000-0000000000ad', 'admin@airledger.test');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');
insert into public.orgs (id, name) values
  ('a0000000-0000-0000-0000-000000000000', 'Business A'),
  ('b0000000-0000-0000-0000-000000000000', 'Business B');
insert into public.people (id, org_id, name, email, sub) values
  ('9e000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000000', 'Sam', 'sam@subs.test', true);
insert into public.members (org_id, user_id, role, email) values
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000a', 'owner', 'olivia@a.test'),
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000e', 'member', 'ed@a.test'),
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000005', 'sub', 'sam@subs.test'),
  ('b0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000b', 'owner', 'bea@b.test');
insert into public.clients (id, org_id, name) values
  ('c0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'Harbour Dental');
insert into public.systems (id, org_id, client_id, name) values
  ('50000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a', 'Surgery');
insert into public.jobs (id, org_id, system_id, type, status, completed_at, engineer_id) values
  ('10000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-00000000000a',
   'Annual service', 'completed', now(), '9e000000-0000-0000-0000-000000000005');
insert into public.docs (org_id, col, id) values
  ('a0000000-0000-0000-0000-000000000000', 'clients', 'c1'), ('a0000000-0000-0000-0000-000000000000', 'pricing', 'p1'),
  ('a0000000-0000-0000-0000-000000000000', 'invoices', 'i1');
insert into public.contracts (id, org_id, client_id, start_date, end_date) values
  ('d0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a',
   current_date, current_date + 365);
insert into public.contract_systems (contract_id, system_id, org_id) values
  ('d0000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000');
insert into public.contract_bills (contract_id, period_start, org_id) values
  ('d0000000-0000-0000-0000-00000000000a', current_date, 'a0000000-0000-0000-0000-000000000000');
insert into public.sticker_batches (org_id, quantity) values ('a0000000-0000-0000-0000-000000000000', 1);
insert into public.portal_invites (code, org_id, client_id) values
  ('PCODE', 'a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a');
insert into public.portal_users (client_id, user_id, org_id, email) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-000000000000', 'pat@client.test');
insert into public.service_requests (org_id, client_id, kind, message) values
  ('a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a', 'Other', 'Hello');
insert into public.imports (org_id) values ('a0000000-0000-0000-0000-000000000000');
insert into public.sub_charges (org_id, job_id, person_id, amount) values
  ('a0000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-00000000000a', '9e000000-0000-0000-0000-000000000005', 180);
insert into public.cylinders (org_id, code, refrigerant, kind, size_kg) values ('a0000000-0000-0000-0000-000000000000', 'CYL 1', 'R32', 'new', 9);
insert into public.job_leak_checks (job_id, org_id, added_kg) values
  ('10000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 1);

create function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'email',
    (select email from auth.users where id = u))::text, true) $$;
-- How many of business A's rows this person sees.
create function pg_temp.sees(t text) returns int language plpgsql as $$
declare n int;
begin execute format('select count(*) from public.%I where org_id = ''a0000000-0000-0000-0000-000000000000''', t) into n; return n; end $$;
create function pg_temp.affected(q text) returns int language plpgsql as $$
declare n int;
begin execute q; get diagnostics n = row_count; return n; end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- ---------- owner ----------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select is(pg_temp.sees('docs'), 3, 'owner reads the old store, prices included');
select is(pg_temp.sees(t), 1, 'owner reads: ' || t) from unnest(array['contract_systems', 'contract_bills', 'sticker_batches',
  'portal_invites', 'portal_users', 'service_requests', 'imports', 'org_plans', 'sub_charges']) t;
select throws_ok($q$ update public.org_plans set status = 'free' $q$, '42501', null, 'an owner can''t give themselves a plan');
select is(pg_temp.affected($q$ update public.orgs set name = 'Business A Ltd' where id = 'a0000000-0000-0000-0000-000000000000' $q$), 1,
  'an owner renames the business');
select is(pg_temp.affected($q$ delete from public.members where user_id = '00000000-0000-0000-0000-00000000000a' $q$), 0,
  'but can''t remove themselves');
select throws_ok($q$ insert into public.audit_log (org_id, action, entity) values
  ('a0000000-0000-0000-0000-000000000000', 'x', 'x') $q$, '42501', null, 'or write in the audit log');
reset role;

-- ---------- engineer ----------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
set local role authenticated;
select is(pg_temp.sees('docs'), 1, 'engineer reads the old store, but not prices or invoices');
select throws_ok($q$ insert into public.docs (org_id, col, id) values ('a0000000-0000-0000-0000-000000000000', 'pricing', 'p2') $q$,
  '42501', null, 'or adds any');
select is(pg_temp.sees(t), 0, 'engineer can''t read: ' || t) from unnest(array['contract_bills', 'portal_invites', 'imports',
  'sub_charges', 'invoice_counters', 'card_payments']) t;
select is(pg_temp.sees('org_plans'), 1, 'engineer sees which plan they''re on');
select is(pg_temp.affected($q$ update public.orgs set name = 'Mine' $q$), 0, 'engineer can''t rename the business');
select is(pg_temp.affected($q$ delete from public.members where user_id = '00000000-0000-0000-0000-000000000005' $q$), 0,
  'engineer can''t remove anyone');
select throws_ok($q$ insert into public.portal_users (client_id, user_id, org_id, email) values ('c0000000-0000-0000-0000-00000000000a',
  '00000000-0000-0000-0000-00000000000e', 'a0000000-0000-0000-0000-000000000000', 'ed@a.test') $q$, '42501', null,
  'engineer can''t give anyone the customer portal');
reset role;

-- ---------- subcontractor ----------
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
set local role authenticated;
select is(pg_temp.sees(t), 0, 'subcontractor can''t read: ' || t) from unnest(array['docs', 'portal_invites', 'portal_users',
  'service_requests', 'org_plans', 'contract_bills']) t;
select is(pg_temp.sees('sub_charges'), 1, 'subcontractor sees their own charge');
select throws_ok($q$ update public.sub_charges set status = 'approved' $q$, '42501', null, 'but can''t approve it');
reset role;

-- ---------- another business ----------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
select is(pg_temp.sees(t), 0, 'another business can''t read: ' || t) from unnest(array['docs', 'refrigerant_log',
  'cylinder_levels', 'sticker_batches', 'service_requests']) t;
select throws_ok($q$ insert into public.sticker_reservations (code, org_id) values ('AC-XBIZZ', 'a0000000-0000-0000-0000-000000000000') $q$,
  '42501', null, 'or reserve stickers in this one');
reset role;

-- ---------- Air Ledger's settings, and the public lists ----------
select is(pg_temp.affected($q$ update public.platform set trial_days = trial_days $q$), 1, 'set-up: there is a settings row');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
select is(pg_temp.affected($q$ update public.platform set require_invite = false $q$), 0, 'an owner can''t change Air Ledger''s settings');
select is(pg_temp.affected($q$ update public.plans set monthly = 0 $q$), 0, 'or a plan''s price');
select ok((select count(*) > 0 from public.part_catalogue), 'everyone signed in reads the parts list');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
set local role authenticated;
select is(pg_temp.affected($q$ update public.platform set require_invite = require_invite $q$), 1, 'Air Ledger''s admin can');
reset role;

-- ---------- signed out ----------
select set_config('request.jwt.claims', '', true);
set local role anon;
select ok((select count(*) > 0 from public.plans), 'signed out: the plans are public');
select lives_ok($q$ select require_invite, dd_setup_url, vat_registered, trial_days from public.platform $q$, 'and whether an invite is needed');
select throws_ok($q$ select legacy_org from public.platform $q$, '42501', null, 'but no business''s id');
select throws_ok($q$ select * from public.waitlist $q$, '42501', null, 'the waiting list is private');
reset role;

select * from finish();
rollback;
