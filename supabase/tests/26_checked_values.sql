-- The app's types narrow these text columns to the values their check constraints allow (the `Checked` list in
-- supabase/functions/_shared/database.ts). If a migration changes a constraint, this fails: change that list to match.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

-- The values a column's check constraint allows, sorted.
create function pg_temp.allowed(t text, c text) returns text[] language sql stable as $$
  select array(select v from (select distinct m[1] as v from pg_constraint k,
    regexp_matches(pg_get_constraintdef(k.oid), '''([^'']*)''::text', 'g') m
    where k.conrelid = ('public.' || t)::regclass and k.contype = 'c'
      and pg_get_constraintdef(k.oid) ~ ('\m' || c || '\M')
    ) vals order by v collate "C") $$;

select is(pg_temp.allowed('client_billing', 'plan_billing'), array['separate', 'visit']::text[], 'client_billing.plan_billing');
select is(pg_temp.allowed('contract_prices', 'billing'), array['monthly', 'quarterly', 'visit', 'yearly']::text[], 'contract_prices.billing');
select is(pg_temp.allowed('contracts', 'status'), array['active', 'cancelled']::text[], 'contracts.status');
select is(pg_temp.allowed('cylinders', 'kind'), array['new', 'recovery']::text[], 'cylinders.kind');
select is(pg_temp.allowed('cylinders', 'status'), array['empty', 'in_use', 'returned']::text[], 'cylinders.status');
select is(pg_temp.allowed('documents', 'kind'), array['certificate', 'insurance', 'other', 'rams', 'warranty']::text[], 'documents.kind');
select is(pg_temp.allowed('equipment_models', 'role'), array['indoor', 'outdoor']::text[], 'equipment_models.role');
select is(pg_temp.allowed('invoices', 'status'), array['draft', 'exported']::text[], 'invoices.status');
select is(pg_temp.allowed('invoices', 'external_system'), array['quickbooks', 'sage', 'xero']::text[], 'invoices.external_system');
select is(pg_temp.allowed('invoices', 'sync_status'), array['failed', 'pending', 'synced']::text[], 'invoices.sync_status');
select is(pg_temp.allowed('job_leak_checks', 'result'), array['fail', 'pass']::text[], 'job_leak_checks.result');
select is(pg_temp.allowed('jobs', 'status'), array['booked', 'cancelled', 'completed']::text[], 'jobs.status');
select is(pg_temp.allowed('jobs', 'customer_response'), array['accepted', 'change']::text[], 'jobs.customer_response');
select is(pg_temp.allowed('jobs', 'sub_reply'), array['', 'accepted', 'declined']::text[], 'jobs.sub_reply');
select is(pg_temp.allowed('members', 'role'), array['member', 'owner', 'sub']::text[], 'members.role');
select is(pg_temp.allowed('org_plans', 'billing'), array['monthly', 'yearly']::text[], 'org_plans.billing');
select is(pg_temp.allowed('org_plans', 'status'), array['active', 'cancelled', 'free', 'past_due', 'trial']::text[], 'org_plans.status');
select is(pg_temp.allowed('org_plans', 'dd_status'), array['active', 'cancelled', 'failed', 'none', 'requested']::text[], 'org_plans.dd_status');
select is(pg_temp.allowed('org_settings', 'accounts_app'), array['quickbooks', 'sage', 'xero']::text[], 'org_settings.accounts_app');
select is(pg_temp.allowed('report_sends', 'via'), array['download', 'email', 'mail-app', 'share']::text[], 'report_sends.via');
select is(pg_temp.allowed('sub_charges', 'status'), array['approved', 'rejected', 'submitted']::text[], 'sub_charges.status');
select is(pg_temp.allowed('units', 'role'), array['indoor', 'outdoor']::text[], 'units.role');

select * from finish();
rollback;
