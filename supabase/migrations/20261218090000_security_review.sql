-- Security fixes from the December 2026 line-by-line review (specs/review-2026-12, items S1–S14).
-- Every change here is enforced by the database, so it holds whatever calls it; supabase/tests/25_security_review.sql
-- proves each one.

-- ---------- S1: someone the owner added as a subcontractor joins as one, whatever code they use ----------
-- join_business takes the role from the invite's person. A plain team code has no person, and sync_people then
-- links the new member to the owner's row by email, which may say they're a subcontractor. The role now follows
-- that row. S14: joining as an engineer also has to fit in the plan, because these inserts run as the database
-- owner and so skip the plan_limits trigger on people.

-- The plan's limits, for the database's own use. Signed-in users don't call it (S14: it answered for any business).
revoke execute on function public.org_limits(uuid) from authenticated;

-- Adding work needs a live plan. Only a member gets an answer about a business.
create or replace function public.org_can_add(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_member(p_org)
     and coalesce((select status in ('free', 'active', 'past_due') or (status = 'trial' and trial_ends >= current_date)
                   from public.org_plans where org_id = p_org), true)
$$;

create or replace function public.check_engineer_room(p_org uuid, p_except uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  lim record;
  n int;
begin
  select * into lim from public.org_limits(p_org);
  if lim.engineers is null then return; end if;
  select count(*) into n from public.people where org_id = p_org and active and not sub and id is distinct from p_except;
  if n >= lim.engineers then
    raise exception 'This business''s plan has no room for another engineer. Ask the owner to add one in Business → Plan and billing.'
      using errcode = 'P0001';
  end if;
end $$;
revoke all on function public.check_engineer_room(uuid, uuid) from public, anon, authenticated;

create or replace function public.sync_people() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_email text;
  v_person public.people;
begin
  if tg_op = 'DELETE' then
    update public.people set active = false, user_id = null where org_id = old.org_id and user_id = old.user_id;
    return old;
  end if;
  v_email := lower(coalesce(new.email, ''));
  if exists(select 1 from public.people where org_id = new.org_id and user_id = new.user_id) then return new; end if;
  select * into v_person from public.people
    where org_id = new.org_id and user_id is null and v_email <> '' and lower(email) = v_email
    order by active desc, created_at limit 1;
  if v_person.id is not null and v_person.sub and new.role = 'member' then
    update public.members set role = 'sub' where org_id = new.org_id and user_id = new.user_id;
  elsif new.role = 'member' and not coalesce(v_person.active and not v_person.sub, false) then
    -- A new engineer, or one coming back: they have to fit in the plan.
    perform public.check_engineer_room(new.org_id, v_person.id);
  end if;
  if v_person.id is not null then
    update public.people set user_id = new.user_id, active = true where id = v_person.id;
  else
    insert into public.people (org_id, user_id, name, email)
      values (new.org_id, new.user_id, initcap(split_part(v_email, '@', 1)), v_email);
  end if;
  return new;
end $$;

-- ---------- S12: a subcontractor can't move their job somewhere else ----------
-- Moving a job to another install would open that install and its client to them.
create or replace function public.guard_sub_job_move() returns trigger
language plpgsql set search_path = public as $$
begin
  if public.is_sub(new.org_id) and (new.system_id is distinct from old.system_id
      or new.contract_id is distinct from old.contract_id) then
    raise exception 'Only the business can move a job to another install' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_sub_job_move before update on public.jobs for each row
  when (current_user = 'authenticated') execute function public.guard_sub_job_move();

-- ---------- S3: signatures are write-once, like report PDFs (spec 04 §3) ----------
-- Report PDFs and signatures share the photos bucket. Anything under <org>/reports/ or <org>/signatures/ can be
-- added and read, never changed or removed by the app's users. Deleting the business still clears them out.
drop policy if exists "members change photos" on storage.objects;
drop policy if exists "members delete photos" on storage.objects;
create policy "members change photos" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and coalesce((storage.foldername(name))[2], '') not in ('reports', 'signatures') and (
    (storage.foldername(name))[1] in (select org_id::text from public.my_org_ids() org_id)
    or (position('/' in name) = 0 and (select legacy_org from public.platform) in (select public.my_org_ids()))))
  with check (bucket_id = 'photos' and coalesce((storage.foldername(name))[2], '') not in ('reports', 'signatures')
    and (storage.foldername(name))[1] in (select org_id::text from public.my_org_ids() org_id));
create policy "members delete photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and coalesce((storage.foldername(name))[2], '') not in ('reports', 'signatures') and (
    (storage.foldername(name))[1] in (select org_id::text from public.my_org_ids() org_id)
    or (position('/' in name) = 0 and (select legacy_org from public.platform) in (select public.my_org_ids()))));

create or replace function public.guard_report_file() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.kind in ('report_pdf', 'signature') and exists (select 1 from public.orgs where id = old.org_id) then
    raise exception 'A signature or issued report can''t be changed' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- The sign-off time is the server's, not the phone's. A new revision may be signed again, but once a report has
-- been issued from a sign-off it can't be removed; it goes when the job or business does.
create or replace function public.stamp_signoff() returns trigger
language plpgsql set search_path = public as $$
begin
  new.signed_at := now();
  return new;
end $$;
create trigger stamp_signoff before insert or update on public.job_signoffs for each row
  when (current_user = 'authenticated') execute function public.stamp_signoff();

create or replace function public.guard_signoff_delete() returns trigger
language plpgsql set search_path = public as $$
begin
  -- Deleting the job or the whole business still takes it.
  if exists (select 1 from public.service_reports where job_id = old.job_id)
     and exists (select 1 from public.jobs where id = old.job_id)
     and exists (select 1 from public.orgs where id = old.org_id) then
    raise exception 'This job''s report has been issued, so its sign-off can''t be removed' using errcode = '42501';
  end if;
  return old;
end $$;
create trigger guard_signoff_delete before delete on public.job_signoffs for each row
  execute function public.guard_signoff_delete();

-- ---------- S13: new-business codes are locked to their email; deleting goes through the server ----------
create or replace function public.create_business(p_name text, p_code text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_inv public.invites; v_req boolean;
begin
  if auth.uid() is null then raise exception 'Please sign in'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Please enter your business name'; end if;
  select require_invite into v_req from public.platform;
  if p_code is not null and trim(p_code) <> '' then
    select * into v_inv from public.invites
      where code = upper(trim(p_code)) and used_by is null and org_id is null and expires_at > now() for update;
    if not found then raise exception 'That invite code isn''t valid, has expired or has already been used'; end if;
    if v_inv.email is not null and v_inv.email <> '' and v_inv.email <> lower(auth.jwt()->>'email') then
      raise exception 'This invite was sent to a different email address';
    end if;
  elsif v_req and not public.is_platform_admin() then
    raise exception 'You need an invite code to create a business';
  end if;
  insert into public.orgs (name, slug, created_by) values (trim(p_name), public.unique_slug(p_name), auth.uid()) returning id into v_org;
  insert into public.members (org_id, user_id, email, role) values (v_org, auth.uid(), auth.jwt()->>'email', 'owner');
  if v_inv.code is not null then update public.invites set used_by = auth.uid(), used_at = now() where code = v_inv.code; end if;
  return v_org;
end $$;

-- Deleting removes stored files too, which only the delete-account function can do (issued reports and signatures
-- are write-once). So the records are only deleted from there, by these service-key functions, never straight from
-- the browser (spec 04, "Account and business deletion").
create or replace function public.deletion_plan_for(p_user uuid) returns table (org_id uuid, name text)
language plpgsql stable security definer set search_path = public as $$
declare r record;
begin
  for r in select o.id, o.name from public.orgs o join public.members m on m.org_id = o.id
           where m.user_id = p_user and m.role = 'owner'
             and not exists(select 1 from public.members x where x.org_id = o.id and x.role = 'owner' and x.user_id <> p_user) loop
    if exists(select 1 from public.members x where x.org_id = r.id and x.user_id <> p_user) then
      raise exception 'You''re the only owner of %. Make someone else in the team an owner, or delete the business, first.', r.name;
    end if;
    org_id := r.id; name := r.name; return next;
  end loop;
end $$;

create or replace function public.account_deletion_plan() returns table (org_id uuid, name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in'; end if;
  return query select * from public.deletion_plan_for(auth.uid());
end $$;

create or replace function public.delete_business_for(p_user uuid, p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.members where org_id = p_org and user_id = p_user and role = 'owner') then
    raise exception 'Only the business owner can delete it' using errcode = '42501';
  end if;
  delete from public.orgs where id = p_org;
end $$;

-- Returns the businesses deleted with the account, so their files can be removed.
create or replace function public.delete_account_for(p_user uuid) returns setof uuid
language plpgsql security definer set search_path = public, auth as $$
declare v_orgs uuid[];
begin
  select coalesce(array_agg(p.org_id), '{}') into v_orgs from public.deletion_plan_for(p_user) p;
  delete from public.orgs where id = any(v_orgs);
  delete from public.platform_admins where user_id = p_user;
  delete from auth.users where id = p_user;
  return query select unnest(v_orgs);
end $$;

drop function public.delete_business(uuid);
drop function public.delete_my_account();
revoke all on function public.deletion_plan_for(uuid), public.delete_business_for(uuid, uuid),
  public.delete_account_for(uuid) from public, anon, authenticated;
grant execute on function public.deletion_plan_for(uuid), public.delete_business_for(uuid, uuid),
  public.delete_account_for(uuid) to service_role;

-- ---------- S2: the text log is written by the server only, and the daily limit holds ----------
-- The send-sms function reserves a row (counted and written in one locked step) before it calls Twilio, then
-- records Twilio's id, or removes the row if the text didn't go. Signed-in users only read the log.
drop policy if exists "add" on public.sms_log;
drop policy if exists "edit" on public.sms_log;
drop policy if exists "delete" on public.sms_log;
alter table public.sms_log add column sent boolean not null default true;

create or replace function public.reserve_sms(p_org uuid, p_user uuid, p_limit int, p_client uuid, p_job uuid,
  p_system uuid, p_kind text, p_to text, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  n int;
begin
  if not exists (select 1 from public.members where org_id = p_org and user_id = p_user) then
    raise exception 'Not a member of this business' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('sms:' || p_org::text));
  select count(*) into n from public.sms_log where org_id = p_org and sent_at > now() - interval '24 hours';
  if n >= p_limit then return null; end if;
  insert into public.sms_log (org_id, client_id, job_id, system_id, kind, sent_to, body, sent_by, sent)
    values (p_org,
            (select id from public.clients where id = p_client and org_id = p_org),
            (select id from public.jobs where id = p_job and org_id = p_org),
            (select id from public.systems where id = p_system and org_id = p_org),
            case when p_kind in ('on_the_way', 'service_due') then p_kind else 'other' end,
            p_to, p_body, p_user, false)
    returning id into v_id;
  return v_id;
end $$;
revoke all on function public.reserve_sms(uuid, uuid, int, uuid, uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.reserve_sms(uuid, uuid, int, uuid, uuid, uuid, text, text, text) to service_role;

-- ---------- S4: report emails are logged and limited ----------
create table public.email_log (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs on delete cascade,
  kind text not null check (kind in ('report', 'review_request')),
  report_id uuid references public.service_reports on delete set null,
  sent_to text[] not null,
  subject text not null default '',
  sent boolean not null default false,
  provider_id text not null default '',
  sent_by uuid references auth.users on delete set null,
  sent_at timestamptz not null default now()
);
create index on public.email_log (org_id, sent_at desc);
alter table public.email_log enable row level security;
revoke all on public.email_log from anon, authenticated;
grant select on public.email_log to authenticated;
create policy "owners read" on public.email_log for select to authenticated using (public.is_owner(org_id));

create or replace function public.reserve_email(p_org uuid, p_user uuid, p_limit int, p_kind text, p_report uuid,
  p_to text[], p_subject text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  n int;
begin
  if not exists (select 1 from public.members where org_id = p_org and user_id = p_user) then
    raise exception 'Not a member of this business' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('email:' || p_org::text));
  select count(*) into n from public.email_log where org_id = p_org and sent_at > now() - interval '24 hours';
  if n >= p_limit then return null; end if;
  insert into public.email_log (org_id, kind, report_id, sent_to, subject, sent_by)
    values (p_org, p_kind, p_report, p_to, left(p_subject, 200), p_user)
    returning id into v_id;
  return v_id;
end $$;
revoke all on function public.reserve_email(uuid, uuid, int, text, uuid, text[], text) from public, anon, authenticated;
grant execute on function public.reserve_email(uuid, uuid, int, text, uuid, text[], text) to service_role;

-- ---------- S10: a customer's request emails the owners once ----------
alter table public.service_requests add column notified_at timestamptz;

-- ---------- S5: the accounts sign-in finishes only for the person who started it ----------
-- The provider's callback stores its code here; the app then finishes with the owner's own sign-in.
alter table public.accounts_oauth_states
  add column code text,
  add column realm_id text,
  add column called_back_at timestamptz;

-- ---------- S7: card payments are never deleted with their invoice ----------
-- An invoice with a card payment can't be deleted (Lewis, 18 Dec 2026). "no action" is checked at the end of the
-- statement, so deleting a whole business, which removes both, still works.
alter table public.card_payments drop constraint card_payments_invoice_id_org_id_fkey;
alter table public.card_payments add constraint card_payments_invoice_id_org_id_fkey
  foreign key (invoice_id, org_id) references public.invoices (id, org_id) on delete no action;

-- ---------- S8: undoing an import never takes later work with it ----------
-- Any row anywhere that points at an imported client, install, unit or job, and wasn't added by the import itself,
-- stops the undo. The list of tables comes from the foreign keys, so tables added later are covered too.
create or replace function public.undo_import(p_import uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  r record;
  v_used boolean;
  v_imported constant regclass[] := array['public.clients', 'public.systems', 'public.units', 'public.jobs']::regclass[];
begin
  select org_id into v_org from public.imports where id = p_import and undone_at is null for update;
  if v_org is null or not public.is_owner(v_org) then
    raise exception 'Import not found' using errcode = '42501';
  end if;
  for r in
    select c.conrelid::regclass as child, c.confrelid::regclass as parent, a.attname as col,
           exists (select 1 from pg_attribute i where i.attrelid = c.conrelid and i.attname = 'import_id'
                   and not i.attisdropped) as child_imports
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = any(v_imported) and c.conrelid <> 'public.imports'::regclass
  loop
    execute format(
      'select exists (select 1 from %s x join %s p on p.id = x.%I where p.import_id = $1 %s)',
      r.child, r.parent, r.col,
      case when r.child_imports then 'and x.import_id is distinct from $1' else '' end)
      into v_used using p_import;
    if v_used then
      raise exception 'Records have been added to or used with this import''s clients and installs since, so it can''t be undone.'
        using errcode = '23503';
    end if;
  end loop;
  delete from public.jobs where import_id = p_import;
  delete from public.units where import_id = p_import;
  delete from public.systems where import_id = p_import;
  delete from public.clients where import_id = p_import;
  update public.imports set undone_at = now() where id = p_import;
end $$;

-- ---------- portal invite codes: 12 random characters (spec 04 asks for at least 10) ----------
create or replace function public.create_portal_invite(p_client uuid, p_email text default '') returns text
language plpgsql security definer set search_path = public as $$
declare
  c public.clients;
  v_code text;
begin
  select * into c from public.clients where id = p_client;
  if not found or not public.is_owner(c.org_id) then
    raise exception 'Only business owners can invite customers' using errcode = '42501';
  end if;
  v_code := 'P' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  insert into public.portal_invites (code, org_id, client_id, email)
    values (v_code, c.org_id, c.id, lower(trim(coalesce(p_email, ''))));
  return v_code;
end $$;
