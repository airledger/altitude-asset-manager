-- What each plan includes (as Lewis decided). Until now the plans differed only in engineers and assets.
--   Pro and above:  contracts, and the customer portal.
--   Complete only:  the live link to Xero or QuickBooks, and subcontractors.
-- The same rules as the other limits: a free business has everything, and a trial has what's on the plan picked
-- (Complete until one is). Without a feature nothing new can be started with it, but nothing already there is
-- deleted or hidden, and it all carries on if the business moves back up. supabase/tests/39_plan_features.sql.

alter table public.plans add column features text[] not null default '{}'
  check (features <@ array['contracts', 'portal', 'accounts_sync', 'subcontractors']);
update public.plans set features = array['contracts', 'portal'] where code = 'pro';
update public.plans set features = array['contracts', 'portal', 'accounts_sync', 'subcontractors'] where code = 'complete';

-- Whether a business's plan includes a feature. Internal, like plan_is_live: it answers for any business. Whether
-- the plan is still live is a separate question.
create function public.plan_has(p_org uuid, p_feature text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select o.status = 'free' or p_feature = any (p.features)
                   from public.org_plans o join public.plans p on p.code = o.plan where o.org_id = p_org), true)
$$;

-- Stops with a message that says which plans do include it. No prices: the phone apps show this too.
create function public.require_feature(p_org uuid, p_feature text) returns void
language plpgsql stable security definer set search_path = public as $$
declare
  names text;
begin
  if public.plan_has(p_org, p_feature) then return; end if;
  select string_agg(name, ' and ' order by sort) || case when count(*) = 1 then ' plan' else ' plans' end into names
    from public.plans where active and p_feature = any (features);
  raise exception '% on the %. An owner can change plan in Business → Plan and billing.',
    case p_feature when 'contracts' then 'Contracts are' when 'portal' then 'The customer portal is'
      when 'accounts_sync' then 'The live link to Xero or QuickBooks is' else 'Subcontractors are' end,
    coalesce(names, 'bigger plans') using errcode = 'P0001';
end $$;
-- The accounts and portal-notify server functions ask as the service.
revoke all on function public.plan_has(uuid, text), public.require_feature(uuid, text) from public, anon, authenticated;
grant execute on function public.plan_has(uuid, text), public.require_feature(uuid, text) to service_role;

-- Starting something new that needs a feature, named by the trigger. These hold for the database's own functions
-- too (save_contract, create_portal_invite), not only for what the app writes itself.
create function public.check_plan_feature() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_feature(new.org_id, tg_argv[0]);
  return new;
end $$;

-- ==================== contracts ====================
-- A contract already agreed can be changed, billed to its end and cancelled, and its booked visits stay. It can't
-- be made longer, brought back or moved to another client, which would be a new one by another name.
create trigger plan_feature before insert on public.contracts
  for each row execute function public.check_plan_feature('contracts');
create trigger plan_feature_longer before update on public.contracts for each row
  when (new.end_date > old.end_date or new.client_id <> old.client_id
    or (new.status = 'active' and old.status <> 'active'))
  execute function public.check_plan_feature('contracts');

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
  -- Visits are new work, which needs a live plan with contracts. Saving still works; the gaps fill later.
  if k.status <> 'active' or not public.plan_is_live(k.org_id) or not public.plan_has(k.org_id, 'contracts') then
    return 0;
  end if;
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
  perform public.require_feature(k.org_id, 'contracts');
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
             and public.plan_is_live(p_org) and public.plan_has(p_org, 'contracts') loop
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

-- ==================== customer portal ====================
-- Customers already in the portal still see their visits, reports and units, and can answer visits. Nobody new is
-- let in, and customers can't ask for visits or book them.
create trigger plan_feature before insert on public.portal_invites
  for each row execute function public.check_plan_feature('portal');
create trigger plan_feature before insert on public.portal_users
  for each row execute function public.check_plan_feature('portal');

create or replace function public.accept_portal_invite(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v public.portal_invites;
begin
  if auth.uid() is null then raise exception 'Please sign in'; end if;
  select * into v from public.portal_invites
    where code = upper(trim(p_code)) and used_by is null and expires_at > now() for update;
  if not found then raise exception 'That portal link has expired or has already been used. Ask for a new one.'; end if;
  if v.email <> '' and v.email <> lower(auth.jwt() ->> 'email') then
    raise exception 'This portal link was sent to a different email address';
  end if;
  if not public.plan_has(v.org_id, 'portal') then
    raise exception '% isn''t adding anyone to their portal at the moment. Please contact them directly.',
      (select name from public.orgs where id = v.org_id);
  end if;
  insert into public.portal_users (client_id, user_id, org_id, email)
    values (v.client_id, auth.uid(), v.org_id, lower(coalesce(auth.jwt() ->> 'email', '')))
  on conflict do nothing;
  update public.portal_invites set used_by = auth.uid(), used_at = now() where code = v.code;
  return v.client_id;
end $$;

create or replace function public.portal_overview(p_client uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c public.clients;
  out jsonb;
begin
  if not public.is_portal_user(p_client) then raise exception 'Not found' using errcode = '42501'; end if;
  select * into c from public.clients where id = p_client;
  select jsonb_build_object(
    'business', (select jsonb_build_object('name', o.name, 'logo_url', o.logo_url,
        'phone', coalesce(s.phone, ''), 'email', coalesce(nullif(s.email, ''), ''),
        'self_booking', coalesce(s.portal_self_booking, false) and public.plan_has(c.org_id, 'portal'),
        'can_request', public.plan_has(c.org_id, 'portal'))
      from public.orgs o left join public.org_settings s on s.org_id = o.id where o.id = c.org_id),
    'client', jsonb_build_object('id', c.id, 'name', c.name),
    'sites', coalesce((select jsonb_agg(jsonb_build_object(
        'id', y.id, 'name', y.name, 'address', y.site_address, 'postcode', y.site_postcode,
        'refrigerant', y.refrigerant,
        'units', coalesce((select jsonb_agg(jsonb_build_object(
            'asset_no', u.asset_no, 'sticker_code', u.sticker_code, 'role', u.role, 'indoor_type', u.indoor_type,
            'manufacturer', u.manufacturer, 'model', u.model, 'location', u.location) order by u.role desc, u.asset_no)
          from public.units u where u.system_id = y.id), '[]'::jsonb)) order by y.name)
      from public.systems y where y.client_id = c.id and y.deleted_at is null and not y.inactive), '[]'::jsonb),
    'visits', coalesce((select jsonb_agg(jsonb_build_object(
        'id', j.id, 'date', j.date, 'time', j.time, 'type', j.type, 'status', j.status, 'site', y.name,
        'engineer', split_part(coalesce(nullif(j.engineer, ''), ''), ' ', 1),
        'customer_response', j.customer_response, 'customer_note', j.customer_note) order by j.date desc nulls last, j.time desc)
      from public.jobs j join public.systems y on y.id = j.system_id
      where y.client_id = c.id and j.deleted_at is null and j.status <> 'cancelled'
        and (j.date is null or j.date >= current_date - 730)), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'ref', r.ref, 'rev', r.rev, 'issued_at', r.issued_at, 'type', j.type, 'date', j.date,
        'site', y.name, 'path', f.path) order by r.issued_at desc)
      from public.service_reports r
      join public.jobs j on j.id = r.job_id join public.systems y on y.id = j.system_id
      join public.files f on f.id = r.pdf_file_id
      where y.client_id = c.id and j.deleted_at is null
        and r.rev = (select max(r2.rev) from public.service_reports r2 where r2.job_id = r.job_id)), '[]'::jsonb),
    'contracts', coalesce((select jsonb_agg(jsonb_build_object(
        'name', k.name, 'start_date', k.start_date, 'end_date', k.end_date, 'visits_per_year', k.visits_per_year,
        'visit_type', k.visit_type) order by k.end_date desc)
      from public.contracts k where k.client_id = c.id and k.status = 'active'), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(jsonb_build_object(
        'id', q.id, 'kind', q.kind, 'message', q.message, 'preferred', q.preferred, 'status', q.status,
        'reply', q.reply, 'created_at', q.created_at, 'site', y.name) order by q.created_at desc)
      from public.service_requests q left join public.systems y on y.id = q.system_id
      where q.client_id = c.id and q.created_at > now() - interval '1 year'), '[]'::jsonb)
  ) into out;
  return out;
end $$;

create or replace function public.portal_slots(p_client uuid) returns table (day date, part text)
language plpgsql stable security definer set search_path = public as $$
declare
  c public.clients;
  st public.org_settings;
begin
  if not public.is_portal_user(p_client) then raise exception 'Not found' using errcode = '42501'; end if;
  select * into c from public.clients where id = p_client;
  select * into st from public.org_settings where org_id = c.org_id;
  if not coalesce(st.portal_self_booking, false) or not public.plan_is_live(c.org_id)
     or not public.plan_has(c.org_id, 'portal') then return; end if;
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

create or replace function public.portal_request(
  p_client uuid, p_system uuid, p_kind text, p_message text, p_preferred text default '',
  p_slot_date date default null, p_slot_part text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c public.clients;
  q uuid;
  j uuid;
begin
  if not public.is_portal_user(p_client) then raise exception 'Not found' using errcode = '42501'; end if;
  select * into c from public.clients where id = p_client;
  if not public.plan_has(c.org_id, 'portal') then
    raise exception '% isn''t taking visit requests here at the moment. Please contact them directly.',
      (select name from public.orgs where id = c.org_id);
  end if;
  if p_system is not null and not exists (select 1 from public.systems where id = p_system and client_id = p_client) then
    raise exception 'Choose one of your sites';
  end if;
  if coalesce(trim(p_message), '') = '' and p_kind <> 'Service' then raise exception 'Say what the problem is'; end if;
  insert into public.service_requests (org_id, client_id, system_id, kind, message, preferred)
    values (c.org_id, c.id, p_system, case when p_kind in ('Service', 'Repair', 'Other') then p_kind else 'Other' end,
            left(coalesce(trim(p_message), ''), 2000), left(coalesce(trim(p_preferred), ''), 200))
    returning id into q;
  if p_slot_date is not null then
    if p_system is null then raise exception 'Choose the site for the visit'; end if;
    -- Lock the business's diary for the day so two customers can't take the last place at once.
    perform pg_advisory_xact_lock(hashtext(c.org_id::text || p_slot_date::text));
    if not exists (select 1 from public.portal_slots(p_client) s where s.day = p_slot_date and s.part = p_slot_part) then
      raise exception 'Sorry, that time has just gone. Pick another.';
    end if;
    insert into public.jobs (org_id, system_id, type, status, date, time, duration_hrs, notes, customer_response,
                             customer_responded_at)
      values (c.org_id, p_system, case p_kind when 'Service' then 'Annual service' else 'Repair / breakdown' end,
              'booked', p_slot_date, case p_slot_part when 'pm' then '13:00'::time else '09:00'::time end, 1,
              'Booked by the customer in the portal' || coalesce(': ' || nullif(left(trim(p_message), 500), ''), ''),
              'accepted', now())
      returning id into j;
    update public.service_requests set status = 'booked', job_id = j where id = q;
  end if;
  return jsonb_build_object('request', q, 'job', j);
end $$;

-- ==================== Xero and QuickBooks ====================
-- The accounts server function refuses first; this is the database's own check. A connection already made is kept,
-- unused, and can be disconnected.
create trigger plan_feature before insert on public.accounts_connections
  for each row execute function public.check_plan_feature('accounts_sync');

-- ==================== subcontractors ====================
-- Subcontractors already in the team stay, with the jobs they've been sent and their charges. No more can be added
-- (or added back), and they can't be sent more jobs. Runs after people_sub_role, which can turn sub off.
create trigger plan_subs_add before insert on public.people for each row
  when (new.sub and new.active) execute function public.check_plan_feature('subcontractors');
create trigger plan_subs_change before update of sub, active on public.people for each row
  when (new.sub and new.active and not (old.sub and old.active))
  execute function public.check_plan_feature('subcontractors');

create function public.check_sub_job() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.people where id = new.engineer_id and sub) then
    perform public.require_feature(new.org_id, 'subcontractors');
  end if;
  return new;
end $$;
create trigger plan_subs_insert before insert on public.jobs for each row
  when (new.engineer_id is not null) execute function public.check_sub_job();
create trigger plan_subs_update before update of engineer_id on public.jobs for each row
  when (new.engineer_id is not null and new.engineer_id is distinct from old.engineer_id)
  execute function public.check_sub_job();

revoke all on function public.check_plan_feature(), public.check_sub_job() from public, anon, authenticated;
