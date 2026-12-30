-- Database findings from the December 2026 review (specs/review-2026-12/database.md). What the earlier fixes left:
-- the audit log's gaps, work added after a plan ends, links that didn't check the business, missing indexes,
-- permission checks run once per row, and what a signed-out visitor can reach.
-- supabase/tests/34 to 37 prove each one; 35_catalogue.sql stops later migrations from undoing them.

-- ==================== a live plan ====================
-- Adding work needs a live plan. The "live plan" policies don't reach inside functions that run as the database
-- owner, so contract visits and customers' own bookings carried on after a trial ended. Internal: it answers for
-- any business. org_can_add is the version for signed-in members.
create or replace function public.plan_is_live(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select status in ('free', 'active', 'past_due') or (status = 'trial' and trial_ends >= current_date)
                   from public.org_plans where org_id = p_org), true)
$$;
revoke all on function public.plan_is_live(uuid) from public, anon, authenticated;

create or replace function public.org_can_add(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_member(p_org) and public.plan_is_live(p_org)
$$;

create or replace function public.book_contract_visits(p_contract uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  k public.contracts;
  n int := 0;
  step int;
  v int;
  d date;
  s record;
begin
  select * into k from public.contracts where id = p_contract;
  if not found or not public.is_owner(k.org_id) then
    raise exception 'Only business owners can book contract visits' using errcode = '42501';
  end if;
  -- Visits are new work, which needs a live plan. Saving the contract still works; the gaps fill later.
  if k.status <> 'active' or not public.plan_is_live(k.org_id) then return 0; end if;
  step := 12 / k.visits_per_year;
  for s in select cs.system_id from public.contract_systems cs
           join public.systems y on y.id = cs.system_id and not y.inactive and y.deleted_at is null
           where cs.contract_id = p_contract loop
    for v in 0 .. k.visits_per_year - 1 loop
      d := (k.start_date + make_interval(months => v * step))::date;
      continue when d >= k.end_date or d < current_date;
      -- Already booked for this visit (anything for this install within half a step counts).
      continue when exists (
        select 1 from public.jobs j
        where j.contract_id = p_contract and j.system_id = s.system_id and j.deleted_at is null
          and j.date between d - (step * 15) and d + (step * 15 - 1));
      insert into public.jobs (org_id, system_id, type, status, date, duration_hrs, contract_id, notes)
        values (k.org_id, s.system_id, k.visit_type, 'booked', d, 1, p_contract, k.name || ' visit');
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;

-- Same as before, plus the live plan and the length to the nearest month.
create or replace function public.renew_contract(p_contract uuid) returns date
language plpgsql security definer set search_path = public as $$
declare
  k public.contracts;
  len interval;
  term interval;
begin
  select * into k from public.contracts where id = p_contract for update;
  if not found or not public.is_owner(k.org_id) then
    raise exception 'Only business owners can renew contracts' using errcode = '42501';
  end if;
  if not public.plan_is_live(k.org_id) then
    raise exception 'Your plan has ended, so contracts can''t be renewed. Choose a plan in Business → Plan and billing.';
  end if;
  -- To the nearest month: 1 January to 31 December is a year, not eleven months.
  term := age(k.end_date, k.start_date);
  len := make_interval(months => (extract(year from term) * 12 + extract(month from term)
    + case when extract(day from term) >= 15 then 1 else 0 end)::int);
  if len = interval '0' then len := interval '1 year'; end if;
  update public.contracts set start_date = k.end_date, end_date = (k.end_date + len)::date, status = 'active'
    where id = p_contract;
  update public.contract_prices set next_bill_date = greatest(coalesce(next_bill_date, k.end_date), k.end_date)
    where contract_id = p_contract and billing <> 'visit';
  perform public.book_contract_visits(p_contract);
  return (k.end_date + len)::date;
end $$;

-- Contracts due to renew wait until the plan is live again; they catch up then.
create or replace function public.bill_due_contracts(p_org uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  vat boolean;
  days int;
  k record;
  i int;
  n int := 0;
begin
  if not public.is_owner(p_org) then
    raise exception 'Only business owners can bill contracts' using errcode = '42501';
  end if;
  select coalesce(s.vat_registered, false), coalesce(s.payment_days, 14) into vat, days
    from public.org_settings s where s.org_id = p_org;
  for k in select id from public.contracts
           where org_id = p_org and status = 'active' and auto_renew and end_date <= current_date
             and public.plan_is_live(p_org) loop
    for i in 1 .. 5 loop
      exit when (select end_date from public.contracts where id = k.id) > current_date;
      perform public.renew_contract(k.id);
    end loop;
  end loop;
  for k in select c.id from public.contracts c join public.contract_prices p on p.contract_id = c.id
           where c.org_id = p_org and c.status = 'active' and p.billing <> 'visit' and p.price > 0
             and coalesce(p.next_bill_date, c.start_date) <= current_date
             and coalesce(p.next_bill_date, c.start_date) < c.end_date loop
    n := n + public.bill_contract(k.id, coalesce(vat, false), coalesce(days, 14));
  end loop;
  return n;
end $$;

-- No places are offered once the plan has ended, so portal_request refuses them too. Customers can still ask.
create or replace function public.portal_slots(p_client uuid) returns table (day date, part text)
language plpgsql stable security definer set search_path = public as $$
declare
  c public.clients;
  st public.org_settings;
begin
  if not public.is_portal_user(p_client) then raise exception 'Not found' using errcode = '42501'; end if;
  select * into c from public.clients where id = p_client;
  select * into st from public.org_settings where org_id = c.org_id;
  if not coalesce(st.portal_self_booking, false) or not public.plan_is_live(c.org_id) then return; end if;
  return query
    select d::date, h.part
    from generate_series(current_date + 2, current_date + 29, interval '1 day') d
    cross join (values ('am'), ('pm')) h(part)
    where extract(isodow from d) < 6
      and (select count(*) from public.jobs j
           where j.org_id = c.org_id and j.date = d::date and j.status <> 'cancelled' and j.deleted_at is null
             and (case when coalesce(j.time, '09:00') < '12:00' then 'am' else 'pm' end) = h.part)
          < st.portal_slots_per_half
    order by 1, 2;
end $$;

-- ==================== invoices ====================
-- Given another business's job, this used to answer with that job's invoice id before checking whose job it was.
create or replace function public.create_invoice(
  p_org uuid, p_client uuid, p_job uuid, p_date date, p_due_date date, p_reference text,
  p_vat boolean, p_lines jsonb, p_auto boolean default false
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  inv uuid;
  num text;
begin
  if not public.is_owner(p_org) then raise exception 'Only business owners can create invoices' using errcode = '42501'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'An invoice needs at least one line'; end if;
  if p_job is not null then
    select id into inv from public.invoices where job_id = p_job and org_id = p_org;
    if found then return inv; end if;
    -- Lock the job so two owners' devices drafting it at once can't both get past the check above.
    perform 1 from public.jobs where id = p_job and org_id = p_org for update;
    if not found then raise exception 'Job not found'; end if;
    select id into inv from public.invoices where job_id = p_job and org_id = p_org;
    if found then return inv; end if;
  end if;

  insert into public.invoice_counters (org_id) values (p_org) on conflict (org_id) do nothing;
  update public.invoice_counters set next_number = next_number + 1
    where org_id = p_org returning prefix || (next_number - 1) into num;

  insert into public.invoices (org_id, number, client_id, job_id, date, due_date, reference, vat_rate, auto)
    values (p_org, num, p_client, p_job, p_date, p_due_date, coalesce(p_reference, ''), case when p_vat then 0.2 else 0 end, p_auto)
    returning id into inv;
  insert into public.invoice_lines (org_id, invoice_id, position, description, qty, unit_price)
    select p_org, inv, (l.ord - 1)::int, l.v ->> 'desc', (l.v ->> 'qty')::numeric, (l.v ->> 'unit')::numeric
    from jsonb_array_elements(p_lines) with ordinality as l(v, ord);
  if p_job is not null then
    update public.jobs set billing = case when exists(select 1 from public.clients c where c.id = p_client and c.on_service_plan)
      then 'plan-extras' else 'charged' end where id = p_job;
  end if;
  return inv;
end $$;

-- ==================== audit log ====================
-- The trigger can now be told which column says what changed; contract prices were logged against the business.
create or replace function public.audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  row_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  row_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  r jsonb := coalesce(row_new, row_old);
  what text := lower(tg_op);
begin
  if tg_table_name = 'invoices' and tg_op = 'UPDATE' then
    if row_new ->> 'status' is distinct from row_old ->> 'status' then what := 'status ' || (row_new ->> 'status');
    -- Payments and the accounts sync touch invoices all the time; only what the customer is asked for is logged.
    elsif (new.number, new.client_id, new.date, new.due_date, new.vat_rate)
        is not distinct from (old.number, old.client_id, old.date, old.due_date, old.vat_rate) then return null;
    end if;
  end if;
  -- Nothing to log when the whole business is being deleted (deleted_businesses records that).
  if not exists(select 1 from public.orgs where id = (r ->> 'org_id')::uuid) then return null; end if;
  insert into public.audit_log (org_id, action, entity, entity_id, detail)
    values ((r ->> 'org_id')::uuid, what, tg_table_name,
            case when tg_nargs > 0 then r ->> tg_argv[0]
              else coalesce(r ->> 'id', r ->> 'material_id', r ->> 'client_id', r ->> 'user_id', r ->> 'org_id') end,
            jsonb_strip_nulls(jsonb_build_object('before', row_old, 'after', row_new)));
  return null;
end $$;

drop trigger audit on public.contract_prices;
create trigger audit after insert or update or delete on public.contract_prices for each row
  execute function public.audit('contract_id');
create trigger audit after insert or update or delete on public.job_quotes for each row
  execute function public.audit('job_id');
drop trigger audit on public.invoices;
create trigger audit after insert or update or delete on public.invoices for each row execute function public.audit();
create trigger audit after insert or update or delete on public.sub_charges for each row execute function public.audit();

-- Saving an invoice replaces all its lines, so they're logged once per invoice, not once per line.
create or replace function public.audit_invoice_lines() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_log (org_id, action, entity, entity_id, detail)
      select l.org_id, 'insert', 'invoice_lines', l.invoice_id, jsonb_build_object('after', jsonb_agg(to_jsonb(l) order by l.position))
      from new_lines l join public.orgs o on o.id = l.org_id group by l.org_id, l.invoice_id;
  elsif tg_op = 'DELETE' then
    insert into public.audit_log (org_id, action, entity, entity_id, detail)
      select l.org_id, 'delete', 'invoice_lines', l.invoice_id, jsonb_build_object('before', jsonb_agg(to_jsonb(l) order by l.position))
      from old_lines l join public.orgs o on o.id = l.org_id group by l.org_id, l.invoice_id;
  else
    insert into public.audit_log (org_id, action, entity, entity_id, detail)
      select l.org_id, 'update', 'invoice_lines', l.invoice_id, jsonb_build_object(
        'before', (select jsonb_agg(to_jsonb(b) order by b.position) from old_lines b where b.invoice_id = l.invoice_id),
        'after', jsonb_agg(to_jsonb(l) order by l.position))
      from new_lines l join public.orgs o on o.id = l.org_id group by l.org_id, l.invoice_id;
  end if;
  return null;
end $$;
create trigger audit_add after insert on public.invoice_lines referencing new table as new_lines
  for each statement execute function public.audit_invoice_lines();
create trigger audit_change after update on public.invoice_lines referencing old table as old_lines new table as new_lines
  for each statement execute function public.audit_invoice_lines();
create trigger audit_remove after delete on public.invoice_lines referencing old table as old_lines
  for each statement execute function public.audit_invoice_lines();

-- A business's own log goes when the business does, so its deletion is recorded here (spec 04 §9). Ids only:
-- the name and everything else really is deleted.
create table public.deleted_businesses (
  org_id uuid primary key,
  deleted_by uuid not null,
  deleted_at timestamptz not null default now()
);
alter table public.deleted_businesses enable row level security;
revoke all on public.deleted_businesses from anon, authenticated;
grant select on public.deleted_businesses to authenticated;
create policy "admins read" on public.deleted_businesses for select to authenticated using (public.is_platform_admin());

create or replace function public.delete_business_for(p_user uuid, p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.members where org_id = p_org and user_id = p_user and role = 'owner') then
    raise exception 'Only the business owner can delete it' using errcode = '42501';
  end if;
  delete from public.orgs where id = p_org;
  insert into public.deleted_businesses (org_id, deleted_by) values (p_org, p_user);
  insert into public.file_purges (org_id) values (p_org) on conflict do nothing;
end $$;

create or replace function public.delete_account_for(p_user uuid) returns setof uuid
language plpgsql security definer set search_path = public, auth as $$
declare v_orgs uuid[];
begin
  select coalesce(array_agg(p.org_id), '{}') into v_orgs from public.deletion_plan_for(p_user) p;
  delete from public.orgs where id = any(v_orgs);
  insert into public.deleted_businesses (org_id, deleted_by) select unnest(v_orgs), p_user;
  insert into public.file_purges (org_id) select unnest(v_orgs) on conflict do nothing;
  delete from public.platform_admins where user_id = p_user;
  delete from auth.users where id = p_user;
  return query select unnest(v_orgs);
end $$;

-- ==================== links stay inside the business ====================
-- These pointed at the other record by id alone, so a row could name another business's batch, invoice, job,
-- person or import. Any that do are unlinked first.
alter table public.sticker_batches add unique (id, org_id);
update public.sticker_reservations x set batch_id = null where batch_id is not null
  and not exists (select 1 from public.sticker_batches p where p.id = x.batch_id and p.org_id = x.org_id);
update public.contract_bills x set invoice_id = null where invoice_id is not null
  and not exists (select 1 from public.invoices p where p.id = x.invoice_id and p.org_id = x.org_id);
update public.email_log x set report_id = null where report_id is not null
  and not exists (select 1 from public.service_reports p where p.id = x.report_id and p.org_id = x.org_id);
update public.clients x set import_id = null where import_id is not null
  and not exists (select 1 from public.imports p where p.id = x.import_id and p.org_id = x.org_id);
update public.systems x set import_id = null where import_id is not null
  and not exists (select 1 from public.imports p where p.id = x.import_id and p.org_id = x.org_id);
update public.units x set import_id = null where import_id is not null
  and not exists (select 1 from public.imports p where p.id = x.import_id and p.org_id = x.org_id);
update public.jobs x set import_id = null where import_id is not null
  and not exists (select 1 from public.imports p where p.id = x.import_id and p.org_id = x.org_id);
alter table public.sticker_reservations drop constraint sticker_reservations_batch_id_fkey,
  add constraint sticker_reservations_batch_id_fkey foreign key (batch_id, org_id) references public.sticker_batches (id, org_id) on delete set null (batch_id);
alter table public.contract_bills drop constraint contract_bills_invoice_id_fkey,
  add constraint contract_bills_invoice_id_fkey foreign key (invoice_id, org_id) references public.invoices (id, org_id) on delete set null (invoice_id);
alter table public.job_invites drop constraint job_invites_job_id_fkey,
  add constraint job_invites_job_id_fkey foreign key (job_id, org_id) references public.jobs (id, org_id) on delete cascade;
alter table public.invites drop constraint invites_person_id_fkey,
  add constraint invites_person_id_fkey foreign key (person_id, org_id) references public.people (id, org_id) on delete cascade;
alter table public.calendar_feeds drop constraint calendar_feeds_person_id_fkey,
  add constraint calendar_feeds_person_id_fkey foreign key (person_id, org_id) references public.people (id, org_id) on delete cascade;
alter table public.email_log drop constraint email_log_report_id_fkey,
  add constraint email_log_report_id_fkey foreign key (report_id, org_id) references public.service_reports (id, org_id) on delete set null (report_id);
alter table public.clients drop constraint clients_import_id_fkey,
  add constraint clients_import_id_fkey foreign key (import_id, org_id) references public.imports (id, org_id) on delete set null (import_id);
alter table public.systems drop constraint systems_import_id_fkey,
  add constraint systems_import_id_fkey foreign key (import_id, org_id) references public.imports (id, org_id) on delete set null (import_id);
alter table public.units drop constraint units_import_id_fkey,
  add constraint units_import_id_fkey foreign key (import_id, org_id) references public.imports (id, org_id) on delete set null (import_id);
alter table public.jobs drop constraint jobs_import_id_fkey,
  add constraint jobs_import_id_fkey foreign key (import_id, org_id) references public.imports (id, org_id) on delete set null (import_id);

-- ==================== indexes ====================
-- One for every link between records, so deleting or looking up a record doesn't read a whole table. Links to
-- auth.users (created_by and the like) have none on purpose: they're only followed when an account is deleted, and
-- an index on each would slow every save.
create index on public.site_records (job_id) where job_id is not null;
create index on public.site_records (unit_id) where unit_id is not null;
create index on public.job_unit_checks (unit_id);
create index on public.job_parts (material_id) where material_id is not null;
create index on public.job_signoffs (engineer_signature_file_id);
create index on public.job_signoffs (customer_signature_file_id) where customer_signature_file_id is not null;
create index on public.service_reports (pdf_file_id);
create index on public.documents (file_id);
create index on public.documents (unit_id) where unit_id is not null;
create index on public.invoices (client_id);
create index on public.contract_bills (invoice_id) where invoice_id is not null;
create index on public.contract_systems (system_id);
create index on public.service_requests (client_id);
create index on public.service_requests (system_id) where system_id is not null;
create index on public.service_requests (job_id) where job_id is not null;
create index on public.portal_invites (client_id);
create index on public.review_requests (client_id);
create index on public.review_requests (job_id) where job_id is not null;
create index on public.systems (client_id);
create index on public.units (system_id);
create index on public.job_leak_checks (added_cylinder) where added_cylinder is not null;
create index on public.job_leak_checks (recovered_cylinder) where recovered_cylinder is not null;
create index on public.job_commissioning (added_cylinder) where added_cylinder is not null;
create index on public.sms_log (client_id) where client_id is not null;
create index on public.sms_log (job_id) where job_id is not null;
create index on public.sms_log (system_id) where system_id is not null;
create index on public.job_forms (template_id) where template_id is not null;
create index on public.sub_charges (person_id);
create index on public.calendar_feeds (person_id) where person_id is not null;
create index on public.invites (person_id) where person_id is not null;
create index on public.email_log (report_id) where report_id is not null;
create index on public.clients (import_id) where import_id is not null;
create index on public.systems (import_id) where import_id is not null;
create index on public.units (import_id) where import_id is not null;
create index on public.jobs (import_id) where import_id is not null;
create index on public.site_records using gin (photo_file_ids);
create index on public.members (user_id);
-- Reading and deleting by business.
create index on public.contact_logs (org_id);
create index on public.sticker_reservations (org_id);
create index on public.files (org_id);
create index on public.job_unit_checks (org_id);
create index on public.job_leak_checks (org_id);
create index on public.job_commissioning (org_id);
create index on public.job_parts (org_id);
create index on public.job_signoffs (org_id);
create index on public.report_sends (org_id);
create index on public.material_prices (org_id);
create index on public.client_billing (org_id);
create index on public.job_quotes (org_id);
create index on public.invoice_lines (org_id);
create index on public.contract_prices (org_id);
create index on public.contract_systems (org_id);
create index on public.contract_bills (org_id);
create index on public.portal_users (org_id);
create index on public.portal_invites (org_id);
create index on public.job_invites (org_id);
create index on public.invites (org_id);
create index on public.accounts_oauth_states (org_id);

-- A subcontractor's files: uses the index on photo_file_ids.
create or replace function public.sub_file_ok(p_file uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.files where id = p_file and created_by = auth.uid())
    or exists(select 1 from public.documents d where d.file_id = p_file and (
         d.person_id = public.my_person(d.org_id)
         or (d.person_id is null and public.sub_system_ok(d.system_id) and (d.job_id is null or public.sub_job_ok(d.job_id)))))
    or exists(select 1 from public.service_reports r where r.pdf_file_id = p_file and public.sub_job_ok(r.job_id))
    or exists(select 1 from public.job_signoffs s where p_file in (s.engineer_signature_file_id, s.customer_signature_file_id)
              and public.sub_job_ok(s.job_id))
    or exists(select 1 from public.site_records r where r.photo_file_ids @> array[p_file] and public.sub_system_ok(r.system_id)
              and (r.job_id is null or public.sub_job_ok(r.job_id)))
$$;

-- ==================== permission checks once per query, not once per row ====================
-- "org_id in (select my_org_ids())" is worked out once and reused for every row; "is_member(org_id)" ran for each.
create or replace function public.my_sub_org_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select org_id from public.members where user_id = auth.uid() and role = 'sub'
$$;
revoke all on function public.my_sub_org_ids() from public, anon;
grant execute on function public.my_sub_org_ids() to authenticated;

-- Tables added from now on.
create or replace function public.apply_tenant_rules(p_table text, p_access text, p_delete_by text default 'owners')
returns void language plpgsql set search_path = public as $$
declare
  t regclass := ('public.' || p_table)::regclass;
  has_updated boolean := exists(select 1 from information_schema.columns
    where table_schema = 'public' and table_name = p_table and column_name = 'updated_at');
  has_deleted boolean := exists(select 1 from information_schema.columns
    where table_schema = 'public' and table_name = p_table and column_name = 'deleted_at');
  writer text := case when p_access = 'members' then 'org_id in (select public.my_org_ids())' else 'org_id in (select public.my_owned_org_ids())' end;
  reader text := case when p_access = 'owners' then 'org_id in (select public.my_owned_org_ids())' else 'org_id in (select public.my_org_ids())' end;
  deleter text := case when p_access = 'members' and p_delete_by = 'members' then 'org_id in (select public.my_org_ids())' else 'org_id in (select public.my_owned_org_ids())' end;
begin
  execute format('alter table %s enable row level security', t);
  execute format('revoke all on %s from anon', t);
  if has_updated then
    execute format('create trigger touch before update on %s for each row execute function public.touch_updated_at()', t);
  end if;
  if has_deleted then
    execute format('create trigger guard_soft_delete before update on %s for each row execute function public.guard_soft_delete()', t);
  end if;
  execute format('create trigger guard_org_id before update on %s for each row execute function public.guard_org_id()', t);
  execute format('create policy "read" on %s for select to authenticated using (%s)', t, reader);
  execute format('create policy "add" on %s for insert to authenticated with check (%s)', t, writer);
  execute format('create policy "edit" on %s for update to authenticated using (%s) with check (%s)', t, writer, writer);
  execute format('create policy "delete" on %s for delete to authenticated using (%s)', t, deleter);
end $$;

create or replace function public.sub_rule(p_table text, p_pred text, p_add boolean default true)
returns void language plpgsql set search_path = public as $$
begin
  execute format('create policy "subcontractors" on public.%I as restrictive for all to authenticated '
    'using (org_id not in (select public.my_sub_org_ids()) or (%s)) with check (org_id not in (select public.my_sub_org_ids()) or (%s))', p_table, p_pred, p_pred);
  if not p_add then
    execute format('create policy "subcontractors add" on public.%I as restrictive for insert to authenticated '
      'with check (org_id not in (select public.my_sub_org_ids()))', p_table);
  end if;
end $$;

-- Tables that exist: the same rules, reworded.
do $$
declare
  p record;
  path text := current_setting('search_path');
  reword text[][] := array[
    ['public\.is_member\(([a-z_.]*org_id)\)', '(\1 in (select public.my_org_ids()))'],
    ['public\.is_owner\(([a-z_.]*org_id)\)', '(\1 in (select public.my_owned_org_ids()))'],
    ['public\.is_sub\(([a-z_.]*org_id)\)', '(\1 in (select public.my_sub_org_ids()))'],
    ['auth\.uid\(\)', '(select auth.uid())']];
  can_see text;
  can_write text;
begin
  -- With no search path every name is written out in full, so the patterns can't miss one.
  perform set_config('search_path', '', true);
  for p in select pol.polname, pol.polrelid::regclass as tbl, pg_get_expr(pol.polqual, pol.polrelid) as q,
             pg_get_expr(pol.polwithcheck, pol.polrelid) as w
           from pg_policy pol join pg_class c on c.oid = pol.polrelid
           where c.relnamespace = 'public'::regnamespace loop
    can_see := p.q;
    can_write := p.w;
    for i in 1 .. array_length(reword, 1) loop
      can_see := regexp_replace(can_see, reword[i][1], reword[i][2], 'g');
      can_write := regexp_replace(can_write, reword[i][1], reword[i][2], 'g');
    end loop;
    if (can_see, can_write) is distinct from (p.q, p.w) then
      execute format('alter policy %I on %s', p.polname, p.tbl)
        || coalesce(' using (' || can_see || ')', '') || coalesce(' with check (' || can_write || ')', '');
    end if;
  end loop;
  perform set_config('search_path', path, true);
end $$;

-- ==================== signed out ====================
-- What a visitor who isn't signed in can reach, in one place: two tables and five functions. Everything else is
-- refused outright instead of relying on row-level security alone.
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
grant select on public.plans to anon;
-- Not legacy_org, which is a business's id.
grant select (id, require_invite, dd_setup_url, vat_registered, trial_days) on public.platform to anon;

do $$
declare
  f record;
  allowed constant regprocedure[] := array['public.org_public(text)', 'public.invite_info(text)',
    'public.portal_invite_info(text)', 'public.calendar_ics(uuid, text)',
    'public.join_waitlist(text, text, text, text, text, text)']::regprocedure[];
begin
  for f in select p.oid::regprocedure as fn, has_function_privilege('authenticated', p.oid, 'execute') as signed_in,
             has_function_privilege('service_role', p.oid, 'execute') as server
           from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and not (p.oid = any (allowed))
             and has_function_privilege('anon', p.oid, 'execute')
             and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('revoke all on function %s from public, anon', f.fn);
    if f.signed_in then execute format('grant execute on function %s to authenticated', f.fn); end if;
    if f.server then execute format('grant execute on function %s to service_role', f.fn); end if;
  end loop;
end $$;
-- Only the functions that create and rename businesses need it.
revoke all on function public.unique_slug(text, uuid) from authenticated;

-- ==================== functions with no fixed search path ====================
alter function public.touch_updated_at() set search_path = '';
alter function public.slugify(text) set search_path = '';
alter function public.ics_text(text) set search_path = '';
alter function public.stamp_job_form() set search_path = '';
