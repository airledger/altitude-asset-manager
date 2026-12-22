-- The server-function findings left over from the December review (specs/review-2026-12/functions.md).

-- ---------- Stripe: disconnecting keeps the account ----------
-- A customer can still pay a checkout opened before the business disconnected. The payment belongs to the invoice
-- whether or not the business is still connected, so the account is kept (and used again on reconnecting) and only
-- marked as disconnected: nothing new can be paid, but what arrives late is still recorded.
alter table public.payment_accounts add column disconnected_at timestamptz;

create or replace function public.payment_status(p_org uuid)
returns table (connected boolean, charges_enabled boolean, details_submitted boolean)
language sql stable security definer set search_path = public as $$
  select true, a.charges_enabled, a.details_submitted
  from public.payment_accounts a
  where a.org_id = p_org and a.disconnected_at is null and public.is_owner(p_org)
$$;

create or replace function public.invoice_for_payment(p_token uuid)
returns table (invoice_id uuid, org_id uuid, number text, business text, client text, gross numeric,
  paid numeric, due numeric, stripe_account text, can_pay boolean)
language sql stable security definer set search_path = public as $$
  select i.id, i.org_id, i.number, coalesce(nullif(s.trading_as, ''), o.name), c.name,
    public.invoice_gross(i.id), i.amount_paid,
    greatest(public.invoice_gross(i.id) - i.amount_paid, 0),
    a.stripe_account, coalesce(a.charges_enabled, false)
  from public.invoices i
  join public.orgs o on o.id = i.org_id
  join public.clients c on c.id = i.client_id
  left join public.org_settings s on s.org_id = i.org_id
  left join public.payment_accounts a on a.org_id = i.org_id and a.disconnected_at is null
  where i.pay_token = p_token
$$;

create or replace function public.audit_payment_account() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.payment_accounts := coalesce(new, old);
  v_action text := case tg_op when 'DELETE' then 'disconnect' when 'INSERT' then 'connect' else 'update' end;
begin
  if not exists(select 1 from public.orgs where id = r.org_id) then return null; end if;
  if tg_op = 'UPDATE' then
    if (new.disconnected_at is null) <> (old.disconnected_at is null) then
      v_action := case when new.disconnected_at is null then 'connect' else 'disconnect' end;
    elsif new.charges_enabled = old.charges_enabled then
      return null;
    end if;
  end if;
  insert into public.audit_log (org_id, actor, action, entity, entity_id, detail)
    values (r.org_id, coalesce(auth.uid(), r.connected_by), v_action,
            'payment_accounts', r.org_id::text, jsonb_build_object('charges_enabled', r.charges_enabled));
  return null;
end $$;

-- ---------- calendars ----------
-- Swaps a person's busy times in one go, so a failed save can't leave them looking free.
create or replace function public.replace_busy_blocks(p_link uuid, p_blocks jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v public.diary_links;
begin
  -- Gone if they disconnected while their calendar was being read: then there's nothing to save.
  select * into v from public.diary_links where id = p_link for update;
  if not found then return; end if;
  delete from public.busy_blocks where org_id = v.org_id and user_id = v.user_id;
  insert into public.busy_blocks (org_id, user_id, starts_at, ends_at, all_day, title)
    select v.org_id, v.user_id, b.starts_at, b.ends_at, b.all_day, case when v.show_titles then b.title else 'Busy' end
    from jsonb_to_recordset(p_blocks) as b(starts_at timestamptz, ends_at timestamptz, all_day boolean, title text);
  update public.diary_links set error = '' where id = p_link;
end $$;
revoke all on function public.replace_busy_blocks(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.replace_busy_blocks(uuid, jsonb) to service_role;

-- Disconnecting a calendar takes its busy times off the Schedule.
create or replace function public.clear_busy_on_disconnect() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.busy_blocks where org_id = old.org_id and user_id = old.user_id;
  return null;
end $$;
revoke all on function public.clear_busy_on_disconnect() from public, anon, authenticated;
create trigger clear_busy after delete on public.diary_links
  for each row execute function public.clear_busy_on_disconnect();
delete from public.busy_blocks b where not exists (
  select 1 from public.diary_links l where l.org_id = b.org_id and l.user_id = b.user_id);

-- A changed address or title setting is read straight away, however recently the old one was.
create or replace function public.diary_link_changed() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.url <> old.url or new.show_titles <> old.show_titles then new.synced_at := null; end if;
  return new;
end $$;
revoke all on function public.diary_link_changed() from public, anon, authenticated;
create trigger changed before update of url, show_titles on public.diary_links
  for each row execute function public.diary_link_changed();

-- ---------- deleting a business: its files are remembered until they're gone ----------
-- Files are removed after the records. If that fails, this is what's left to remove, and the next deletion tries
-- again. No foreign key: the business no longer exists. Service key only.
create table public.file_purges (
  org_id uuid primary key,
  deleted_at timestamptz not null default now()
);
alter table public.file_purges enable row level security;
revoke all on public.file_purges from anon, authenticated;

create or replace function public.delete_business_for(p_user uuid, p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.members where org_id = p_org and user_id = p_user and role = 'owner') then
    raise exception 'Only the business owner can delete it' using errcode = '42501';
  end if;
  delete from public.orgs where id = p_org;
  insert into public.file_purges (org_id) values (p_org) on conflict do nothing;
end $$;

create or replace function public.delete_account_for(p_user uuid) returns setof uuid
language plpgsql security definer set search_path = public, auth as $$
declare v_orgs uuid[];
begin
  select coalesce(array_agg(p.org_id), '{}') into v_orgs from public.deletion_plan_for(p_user) p;
  delete from public.orgs where id = any(v_orgs);
  insert into public.file_purges (org_id) select unnest(v_orgs) on conflict do nothing;
  delete from public.platform_admins where user_id = p_user;
  delete from auth.users where id = p_user;
  return query select unnest(v_orgs);
end $$;
