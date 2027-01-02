-- Codex review, "nice to have" (2 Jan 2027): a report's file record and the report are saved in one step, and the
-- person who uploaded a report PDF can remove it only while no report points at it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000e', 'ed@a.test'),
  ('00000000-0000-0000-0000-00000000000b', 'bo@b.test');
insert into public.orgs (id, name) values
  ('a0000000-0000-0000-0000-000000000000', 'Business A'), ('b0000000-0000-0000-0000-000000000000', 'Business B');
insert into public.members (org_id, user_id, role) values
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000e', 'member'),
  ('b0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000b', 'owner');
insert into public.clients (id, org_id, name) values
  ('c0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'Harbour Dental');
insert into public.systems (id, org_id, client_id, name) values
  ('50000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a', 'Surgery');
insert into public.jobs (id, org_id, system_id, type, status, date, completed_at) values
  ('10000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-00000000000a',
   'Annual service', 'completed', current_date, now());
insert into public.files (id, org_id, bucket, path, kind) values
  ('f0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000000', 'photos',
   'a0000000-0000-0000-0000-000000000000/signatures/s.png', 'signature');
insert into public.job_signoffs (job_id, org_id, engineer_name, engineer_signature_file_id, customer_absent, absent_note)
  values ('10000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000000', 'Ed',
    'f0000000-0000-0000-0000-000000000001', true, 'Out');
insert into storage.objects (bucket_id, name, owner_id) values
  ('photos', 'a0000000-0000-0000-0000-000000000000/reports/SR-270102-ABCD-rev1-aaaa.pdf', '00000000-0000-0000-0000-00000000000e'),
  ('photos', 'a0000000-0000-0000-0000-000000000000/reports/SR-270102-ABCD-rev1-bbbb.pdf', '00000000-0000-0000-0000-00000000000e');
create function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true) $$;
grant execute on all functions in schema pg_temp to authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
select throws_ok($$ select public.issue_report('10000000-0000-0000-0000-000000000001', 'SR-270102-ABCD', 1, 'h',
  'a0000000-0000-0000-0000-000000000000/reports/SR-270102-ABCD-rev1-aaaa.pdf', 10) $$, null, null,
  'another business can''t issue a report on the job');
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
set local role authenticated;
select throws_ok($$ select public.issue_report('10000000-0000-0000-0000-000000000001', 'SR-270102-ABCD', 1, 'h',
  'a0000000-0000-0000-0000-000000000000/photos/x.pdf', 10) $$, '22023', null,
  'a report goes in the business''s reports folder');
select is((public.issue_report('10000000-0000-0000-0000-000000000001', 'SR-270102-ABCD', 1, 'h',
  'a0000000-0000-0000-0000-000000000000/reports/SR-270102-ABCD-rev1-aaaa.pdf', 10)).ref, 'SR-270102-ABCD',
  'the engineer issues the report, with its file, in one step');
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where name like '%SR-270102-ABCD-rev1-%';
reset role;
select is((select count(*)::int from public.files where kind = 'report_pdf'), 1, 'the file record was saved with it');
select ok(exists (select 1 from storage.objects where name like '%aaaa.pdf'), 'an issued report''s PDF can''t be removed');
select ok(not exists (select 1 from storage.objects where name like '%bbbb.pdf'),
  'a PDF left by a failed attempt can be tidied away by whoever uploaded it');

select * from finish();
rollback;
