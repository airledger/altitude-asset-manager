-- Review B17: an invoice with a payment against it can't have its lines changed.
begin;
create extension if not exists pgtap with schema extensions;
select plan(2);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000f', 'olivia@a.test');
insert into public.orgs (id, name) values ('a0000000-0000-0000-0000-000000000000', 'Business A');
insert into public.members (org_id, user_id, role, email) values
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000f', 'owner', 'olivia@a.test');
insert into public.clients (id, org_id, name) values
  ('c0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'Harbour Dental');

create function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'email',
    (select email from auth.users where id = u))::text, true) $$;
grant execute on all functions in schema pg_temp to authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
create temp table inv as select public.create_invoice('a0000000-0000-0000-0000-000000000000',
  'c0000000-0000-0000-0000-00000000000a', null, current_date, current_date + 14, '', false,
  '[{"desc":"Callout","qty":1,"unit":100}]'::jsonb, false) id;
grant select on inv to authenticated;
select lives_ok($$ select public.save_invoice((select id from inv), current_date, current_date + 14, '', false,
  '[{"desc":"Callout","qty":1,"unit":90}]'::jsonb) $$, 'an unpaid invoice can be edited');
reset role;
select public.record_card_payment((select id from inv), 'cs_test_1', 90, 'gbp');
set local role authenticated;
select throws_ok($$ select public.save_invoice((select id from inv), current_date, current_date + 14, '', false,
  '[{"desc":"Callout","qty":1,"unit":120}]'::jsonb) $$, '23514', null, 'a paid invoice''s lines are locked');
reset role;

select * from finish();
rollback;
