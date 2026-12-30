-- Stored files (the photos and logos buckets): each business only reaches its own folder, issued reports and
-- signatures never change, only owners change the logo, and customers and subcontractors see only what's theirs.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'olivia@a.test'),
  ('00000000-0000-0000-0000-00000000000e', 'ed@a.test'),
  ('00000000-0000-0000-0000-000000000005', 'sam@subs.test'),
  ('00000000-0000-0000-0000-00000000000b', 'bea@b.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'pat@client.test');
insert into public.orgs (id, name) values
  ('a0000000-0000-0000-0000-000000000000', 'Business A'), ('b0000000-0000-0000-0000-000000000000', 'Business B');
insert into public.members (org_id, user_id, role, email) values
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000a', 'owner', 'olivia@a.test'),
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000e', 'member', 'ed@a.test'),
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000005', 'sub', 'sam@subs.test'),
  ('b0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000b', 'owner', 'bea@b.test');
insert into public.clients (id, org_id, name) values
  ('c0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'Harbour Dental');
insert into public.systems (id, org_id, client_id, name) values
  ('50000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000a', 'Surgery');
insert into public.jobs (id, org_id, system_id, type, status, completed_at) values
  ('10000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-00000000000a',
   'Annual service', 'completed', now());
insert into public.files (id, org_id, bucket, path, kind) values
  ('f0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000000', 'photos', 'a0000000-0000-0000-0000-000000000000/reports/SR.pdf', 'report_pdf'),
  ('f0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000000', 'photos', 'a0000000-0000-0000-0000-000000000000/p1.jpg', 'photo');
insert into public.service_reports (org_id, job_id, ref, rev, hash, pdf_file_id) values
  ('a0000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-00000000000a', 'SR-261222-ABCD', 1, 'h', 'f0000000-0000-0000-0000-000000000001');
insert into public.portal_users (client_id, user_id, org_id, email) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-000000000000', 'pat@client.test');
insert into storage.objects (bucket_id, name) values
  ('photos', 'a0000000-0000-0000-0000-000000000000/reports/SR.pdf'),
  ('photos', 'a0000000-0000-0000-0000-000000000000/signatures/s1.png'),
  ('photos', 'a0000000-0000-0000-0000-000000000000/p1.jpg'),
  ('photos', 'b0000000-0000-0000-0000-000000000000/p1.jpg');

-- Supabase refuses deletes made straight on the table, whoever asks; allowed here so the policies are what's tested.
select set_config('storage.allow_delete_query', 'true', true);
create function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true) $$;
create function pg_temp.affected(q text) returns int language plpgsql as $$
declare n int;
begin execute q; get diagnostics n = row_count; return n; end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- ---------- engineer ----------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
set local role authenticated;
select is((select count(*)::int from storage.objects), 3, 'an engineer sees their business''s files, not another''s');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('photos', 'a0000000-0000-0000-0000-000000000000/p2.jpg') $$,
  'and adds photos');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('photos', 'b0000000-0000-0000-0000-000000000000/p2.jpg') $$,
  '42501', null, 'but not to another business');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('photos', 'loose.jpg') $$, '42501', null, 'or outside any folder');
select is(pg_temp.affected($$ update storage.objects set metadata = '{}' where name like '%/reports/%' $$), 0,
  'an issued report can''t be replaced');
select is(pg_temp.affected($$ update storage.objects set metadata = '{}' where name like '%/signatures/%' $$), 0, 'or a signature');
select is(pg_temp.affected($$ delete from storage.objects where name like '%/reports/%' or name like '%/signatures/%' $$), 0, 'or removed');
select is(pg_temp.affected($$ delete from storage.objects where name like '%/p2.jpg' $$), 1, 'a photo can be');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('logos', 'a0000000-0000-0000-0000-000000000000/logo.png') $$,
  '42501', null, 'an engineer can''t change the logo');
reset role;

-- ---------- owner ----------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('logos', 'a0000000-0000-0000-0000-000000000000/logo.png') $$,
  'an owner can');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('logos', 'b0000000-0000-0000-0000-000000000000/logo.png') $$,
  '42501', null, 'but not another business''s');
select is(pg_temp.affected($$ delete from storage.objects where name like '%/reports/%' $$), 0, 'not even an owner removes an issued report');
reset role;

-- ---------- customer ----------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select array_agg(name) from storage.objects where bucket_id = 'photos'),
  array['a0000000-0000-0000-0000-000000000000/reports/SR.pdf'], 'a customer sees their report and nothing else');
reset role;

-- ---------- subcontractor ----------
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
set local role authenticated;
select is((select count(*)::int from storage.objects where bucket_id = 'photos'), 0, 'a subcontractor sees nothing until a job is theirs');
reset role;
insert into public.site_records (org_id, system_id, job_id, kind, photo_file_ids) values
  ('a0000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a',
   'Photos', '{f0000000-0000-0000-0000-000000000002}');
update public.jobs set engineer_id = (select id from public.people where user_id = '00000000-0000-0000-0000-000000000005');
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
set local role authenticated;
select is((select array_agg(name order by name) from storage.objects where bucket_id = 'photos'),
  array['a0000000-0000-0000-0000-000000000000/p1.jpg', 'a0000000-0000-0000-0000-000000000000/reports/SR.pdf'],
  'then its photos and report');
reset role;

-- ---------- signed out ----------
select set_config('request.jwt.claims', '', true);
set local role anon;
select is((select count(*)::int from storage.objects where bucket_id = 'photos'), 0, 'signed out: nothing');
reset role;

select * from finish();
rollback;
