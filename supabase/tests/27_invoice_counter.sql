-- Review B5: the invoice counter can't be wound back onto a number already used.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000f', 'olivia@a.test'),
  ('00000000-0000-0000-0000-00000000000e', 'ed@a.test');
insert into public.orgs (id, name) values ('a0000000-0000-0000-0000-000000000000', 'Business A');
insert into public.members (org_id, user_id, role, email) values
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000f', 'owner', 'olivia@a.test'),
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000e', 'member', 'ed@a.test');
insert into public.clients (id, org_id, name) values
  ('c0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'Harbour Dental');

create function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'email',
    (select email from auth.users where id = u))::text, true) $$;
create function pg_temp.draft() returns void language sql as $$
  select public.create_invoice('a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a',
    null, current_date, current_date + 30, '', false, '[{"desc":"Callout","qty":1,"unit":90}]'::jsonb, false) $$;
grant execute on all functions in schema pg_temp to authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select public.set_invoice_counter('a0000000-0000-0000-0000-000000000000', 'INV-', 1005);
select pg_temp.draft();
select pg_temp.draft();

select throws_ok($$ select public.set_invoice_counter('a0000000-0000-0000-0000-000000000000', 'INV-', 1005) $$,
  '23505', 'Invoice INV-1006 is already used. The next number must be 1007 or more.',
  'winding the counter back onto a used number is refused');
select lives_ok($$ select public.set_invoice_counter('a0000000-0000-0000-0000-000000000000', 'INV-', 2000) $$,
  'moving it forward is fine');
select lives_ok($$ select public.set_invoice_counter('a0000000-0000-0000-0000-000000000000', 'B-', 1) $$,
  'a new prefix can start again from 1');
select throws_ok($$ update public.invoice_counters set next_number = 1 $$, '42501', null,
  'the counter can''t be written directly');
reset role;
select is((select prefix || next_number from public.invoice_counters
  where org_id = 'a0000000-0000-0000-0000-000000000000'), 'B-1', 'the counter holds what was set');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
set local role authenticated;
select throws_ok($$ select public.set_invoice_counter('a0000000-0000-0000-0000-000000000000', '', 5000) $$,
  '42501', null, 'engineers can''t change numbering');
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select lives_ok($$ select pg_temp.draft() $$, 'invoices still draft after the counter moves');
reset role;

select * from finish();
rollback;
