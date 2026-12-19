-- Review B18: contract bills fall on the start date's day each period and add up to the yearly price.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000f', 'olivia@a.test');
insert into public.orgs (id, name) values ('a0000000-0000-0000-0000-000000000000', 'Business A');
insert into public.members (org_id, user_id, role, email) values
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000f', 'owner', 'olivia@a.test');
insert into public.clients (id, org_id, name) values
  ('c0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000000', 'Harbour Dental');
insert into public.contracts (id, org_id, client_id, name, start_date, end_date, auto_renew) values
  ('d0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000000',
   'c0000000-0000-0000-0000-00000000000a', 'Maintenance', '2025-01-31', '2026-01-31', false);
insert into public.contract_prices (contract_id, org_id, price, billing) values
  ('d0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000000', 1000, 'monthly');

create function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'email',
    (select email from auth.users where id = u))::text, true) $$;
grant execute on all functions in schema pg_temp to authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select is(public.bill_contract('d0000000-0000-0000-0000-000000000001', false), 12, 'twelve monthly bills');
reset role;

select is((select sum(l.qty * l.unit_price) from public.contract_bills b join public.invoice_lines l on l.invoice_id = b.invoice_id
  where b.contract_id = 'd0000000-0000-0000-0000-000000000001'), 1000::numeric, 'they add up to the yearly price, not £999.96');
select ok(exists (select 1 from public.contract_bills where contract_id = 'd0000000-0000-0000-0000-000000000001'
  and period_start = '2025-03-31'), 'March is billed on the 31st, not drifted to the 28th');

set local role authenticated;
select is(public.bill_contract('d0000000-0000-0000-0000-000000000001', false), 0, 'billing again makes nothing twice');
reset role;

select * from finish();
rollback;
