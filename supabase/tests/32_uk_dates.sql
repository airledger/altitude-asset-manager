-- Review B20: "today" in the database is the UK day, not the UTC one.
begin;
create extension if not exists pgtap with schema extensions;
select plan(2);
select is(public.uk_today(), (now() at time zone 'Europe/London')::date, 'uk_today is the UK calendar day');
select matches(pg_get_functiondef('public.record_card_payment(uuid, text, numeric, text)'::regprocedure),
  'uk_today', 'card payments are dated by the UK day');
select * from finish();
rollback;
