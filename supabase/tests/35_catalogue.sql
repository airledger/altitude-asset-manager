-- Rules every table and function follows, read from the database's own catalogue, so a later migration that
-- forgets one fails here. Each query lists what breaks the rule; the list has to be empty.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

select is_empty($$ select c.relname from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity $$,
  'every table has row-level security on');

select is_empty($$ select c.relname from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
    and not coalesce('security_invoker=true' = any (c.reloptions), false) $$,
  'every view follows the reader''s own permissions');

select set_eq($$ select p.oid::regprocedure::text from pg_proc p
  where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') $$,
  array['org_public(text)', 'invite_info(text)', 'portal_invite_info(text)', 'calendar_ics(uuid,text)',
    'join_waitlist(text,text,text,text,text,text,text)', 'request_demo(text,text,text,text,text,text,text,text,text)'],
  'signed out, only these functions can be called (spec 04)');

select set_eq($$ select c.relname::text from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'p')
    and (has_table_privilege('anon', c.oid, 'select, insert, update, delete')
      or has_any_column_privilege('anon', c.oid, 'select, insert, update')) $$,
  array['plans', 'platform'], 'and only these tables read');

select is_empty($$ select p.oid::regprocedure::text from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
    and not exists (select 1 from unnest(p.proconfig) s where s like 'search_path=%')
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') $$,
  'every function has a fixed search path');

select is_empty($$ select polrelid::regclass || ': ' || polname from pg_policy
  join pg_class c on c.oid = polrelid and c.relnamespace = 'public'::regnamespace
  where coalesce(pg_get_expr(polqual, polrelid), '') || ' ' || coalesce(pg_get_expr(polwithcheck, polrelid), '')
    ~ 'is_(member|owner|sub)\([a-z_.]*org_id\)' $$,
  'no policy checks membership once per row: use org_id in (select my_org_ids())');

-- A link between two of a business's records carries org_id, so it can't reach another business's.
select is_empty($$ select k.conrelid::regclass || ': ' || k.conname from pg_constraint k
  where k.contype = 'f' and k.connamespace = 'public'::regnamespace
    and k.confrelid not in ('public.orgs'::regclass, 'auth.users'::regclass) and k.conrelid <> 'public.platform'::regclass
    and exists (select 1 from pg_attribute a where a.attrelid = k.conrelid and a.attname = 'org_id')
    and exists (select 1 from pg_attribute a where a.attrelid = k.confrelid and a.attname = 'org_id')
    and not exists (select 1 from pg_attribute a where a.attrelid = k.conrelid and a.attname = 'org_id' and a.attnum = any (k.conkey)) $$,
  'links between a business''s records include the business');

-- Except links to auth.users (see 20261222120000_database_findings.sql) and the two tiny lookup tables.
select is_empty($$ select k.conrelid::regclass || ': ' || k.conname from pg_constraint k
  where k.contype = 'f' and k.connamespace = 'public'::regnamespace
    and k.confrelid not in ('auth.users'::regclass, 'public.plans'::regclass) and k.conrelid <> 'public.platform'::regclass
    and not exists (select 1 from pg_index i where i.indrelid = k.conrelid
      -- It starts with the linked column, or with all the link's columns in any order.
      and (i.indkey[0] = k.conkey[1]
        or (i.indkey::int2[])[0:cardinality(k.conkey) - 1] @> k.conkey)) $$,
  'every link has an index');

select * from finish();
rollback;
