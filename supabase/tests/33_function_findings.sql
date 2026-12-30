-- Late card payments after disconnecting Stripe, busy times swapped and cleared, and files left to remove.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'olivia@a.test'),
  ('00000000-0000-0000-0000-00000000000b', 'bea@b.test');
insert into public.orgs (id, name) values
  ('a0000000-0000-0000-0000-000000000000', 'Business A'),
  ('b0000000-0000-0000-0000-000000000000', 'Business B');
insert into public.members (org_id, user_id, role) values
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('b0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000b', 'owner');
create function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true) $$;
grant execute on all functions in schema pg_temp to authenticated;
insert into public.clients (id, org_id, name) values
  ('c0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'Harbour Dental');
insert into public.invoices (id, org_id, number, client_id, date, vat_rate, pay_token) values
  ('b1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000000', '1001',
   'c0000000-0000-0000-0000-00000000000a', '2026-11-10', 0, 'f0000000-0000-0000-0000-000000000001');
insert into public.invoice_lines (org_id, invoice_id, description, qty, unit_price) values
  ('a0000000-0000-0000-0000-000000000000', 'b1000000-0000-0000-0000-000000000001', 'Service', 1, 100);

-- ---------- disconnecting Stripe ----------
insert into public.payment_accounts (org_id, stripe_account, charges_enabled, details_submitted)
  values ('a0000000-0000-0000-0000-000000000000', 'acct_a', true, true);
update public.payment_accounts set disconnected_at = now();
select is((select can_pay from public.invoice_for_payment('f0000000-0000-0000-0000-000000000001')), false,
  'a disconnected business takes no new card payments');
select is((select stripe_account from public.invoice_for_payment('f0000000-0000-0000-0000-000000000001')), null,
  'and no checkout can be opened on its account');
select is((select org_id::text from public.payment_accounts where stripe_account = 'acct_a'),
  'a0000000-0000-0000-0000-000000000000', 'but a late payment can still be matched to the business');
select is((select count(*)::int from public.audit_log where entity = 'payment_accounts' and action = 'disconnect'), 1,
  'disconnecting is in the audit log');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select is((select count(*)::int from public.payment_status('a0000000-0000-0000-0000-000000000000')), 0,
  'the owner sees card payments as not connected');
select throws_ok($$ select public.replace_busy_blocks(gen_random_uuid(), now(), '[]') $$, '42501', null,
  'busy times can''t be swapped from the app');
select throws_ok($$ select * from public.file_purges $$, '42501', null, 'files left to remove aren''t shown to anyone');

-- ---------- calendars ----------
insert into public.diary_links (org_id, url) values
  ('a0000000-0000-0000-0000-000000000000', 'https://calendar.google.com/a');
reset role;
update public.diary_links set id = 'd0000000-0000-0000-0000-000000000001', claimed_at = now(), error = 'old';
select public.replace_busy_blocks('d0000000-0000-0000-0000-000000000001', now(),
  '[{"starts_at":"2026-12-22T09:00:00Z","ends_at":"2026-12-22T10:00:00Z","all_day":false,"title":"Dentist"}]');
select is((select string_agg(title, ',') from public.busy_blocks), 'Busy', 'titles stay private unless shared');
select is((select error from public.diary_links), '', 'a good read clears the last error');
select ok((select synced_at >= claimed_at from public.diary_links), 'and says when it was read');
select public.replace_busy_blocks('d0000000-0000-0000-0000-000000000001', now() - interval '1 minute', '[]');
select is((select count(*)::int from public.busy_blocks), 1, 'a read that was overtaken by a newer one is dropped');
select throws_ok($$ select public.replace_busy_blocks('d0000000-0000-0000-0000-000000000001', now(),
  '[{"starts_at":"2026-12-22T09:00:00Z","ends_at":"2026-12-22T08:00:00Z","all_day":false,"title":"x"}]') $$,
  '23514', null, 'a bad entry is refused');
select is((select count(*)::int from public.busy_blocks), 1, 'and the times already saved are kept');
select lives_ok($$ select public.replace_busy_blocks(gen_random_uuid(), now(), '[]') $$, 'a calendar disconnected mid-read is skipped');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
update public.diary_links set show_titles = true;
select is((select coalesce(synced_at, claimed_at) from public.diary_links), null, 'a changed calendar is read again straight away');
delete from public.diary_links;
reset role;
select is((select count(*)::int from public.busy_blocks), 0, 'disconnecting a calendar clears its busy times');

-- ---------- files of deleted businesses ----------
select throws_ok($$ select public.delete_business_for('00000000-0000-0000-0000-00000000000b',
  'a0000000-0000-0000-0000-000000000000') $$, '42501', null, 'someone else''s business can''t be deleted');
select is((select count(*)::int from public.file_purges), 0, 'and its files aren''t queued to be removed');
select public.delete_business_for('00000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000');
select public.delete_account_for('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.file_purges), 2, 'a deleted business''s files are remembered until removed');
select is((select count(*)::int from public.orgs where id::text like any (array['a0%', 'b0%'])), 0, 'the records are gone');

select * from finish();
rollback;
