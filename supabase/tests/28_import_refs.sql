-- Review B15: re-importing a row whose earlier client and install were deleted works.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000f', 'olivia@a.test');
insert into public.orgs (id, name) values ('a0000000-0000-0000-0000-000000000000', 'Business A');
insert into public.members (org_id, user_id, role, email) values
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000f', 'owner', 'olivia@a.test');
update public.org_plans set status = 'active', plan = 'pro' where org_id = 'a0000000-0000-0000-0000-000000000000';

create function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'email',
    (select email from auth.users where id = u))::text, true) $$;
create function pg_temp.row() returns jsonb language sql as $$
  select '[{"client":{"name":"Harbour Dental","ref":"C-1"},"system":{"name":"Surgery","ref":"S-1","site_postcode":"BH1 1AA"}}]'::jsonb $$;
grant execute on all functions in schema pg_temp to authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select public.import_rows('a0000000-0000-0000-0000-000000000000', null, 'first.csv', pg_temp.row());
update public.systems set deleted_at = now() where legacy_id = 'S-1';
update public.clients set deleted_at = now() where legacy_id = 'C-1';

select lives_ok($$ select public.import_rows('a0000000-0000-0000-0000-000000000000', null, 'again.csv', pg_temp.row()) $$,
  're-importing after the client and install were deleted works');
reset role;
select is((select count(*) from public.clients where legacy_id = 'C-1' and deleted_at is null), 1::bigint,
  'one live client holds the reference');
select is((select count(*) from public.clients where deleted_at is not null and legacy_id is null), 1::bigint,
  'the deleted client gave its reference up');

select * from finish();
rollback;
