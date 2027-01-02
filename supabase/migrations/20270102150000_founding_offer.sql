-- The founding offer (Lewis, 2 Jan 2027): the Pro plan at £30 a month for a business's first 12 months of paying,
-- for the first 50 businesses, then the normal Pro price. The 30-day free trial comes first, so the 12 months
-- start when paying starts (the day the trial ends, which is the date of the first bill).
--
-- Places are counted here, one at a time (the settings row is locked while a place is given), so there can never
-- be more than 50. A business gets a place when its owner picks Pro, paid monthly, while places are left. A place
-- is handed back if the business leaves Pro or cancels before paying has started, or if its trial ended more than
-- 14 days ago with no Direct Debit set up. Once paying has started the place is kept, and the founding price
-- applies whenever the business is on Pro monthly within its 12 months. After month 12 the normal price applies by
-- itself: every price shown and billed is worked out from the date.
--
-- Air Ledger's admins can change the offer (price, months, places, which plan, open or closed) in platform.

alter table public.platform
  add column if not exists founding_open boolean not null default true,
  add column if not exists founding_plan text not null default 'pro' references public.plans on update cascade,
  add column if not exists founding_monthly numeric(8, 2) not null default 30 check (founding_monthly >= 0),
  add column if not exists founding_months int not null default 12 check (founding_months between 1 and 60),
  add column if not exists founding_places int not null default 50 check (founding_places between 0 and 10000);
grant select (founding_open, founding_plan, founding_monthly, founding_months, founding_places) on public.platform to anon;

alter table public.org_plans
  add column if not exists founding_place int check (founding_place > 0),
  add column if not exists founding_claimed_at timestamptz,
  -- The first day paid for; set when the business starts paying. Until then it's expected to be trial_ends.
  add column if not exists founding_starts date;
create unique index if not exists org_plans_founding_place on public.org_plans (founding_place) where founding_place is not null;

-- When a business's founding price ends (the day after its last founding month), or null if it has no place.
create or replace function public.founding_ends(o public.org_plans) returns date
language sql stable set search_path = public as $$
  select case when o.founding_place is null then null
    else (coalesce(o.founding_starts, o.trial_ends)
          + make_interval(months => coalesce((select founding_months from public.platform), 12)))::date end
$$;

-- Whether the founding price applies to a bill dated p_on.
create or replace function public.founding_applies(o public.org_plans, p_on date) returns boolean
language sql stable set search_path = public as $$
  select o.founding_place is not null and o.billing = 'monthly'
    and o.plan = (select founding_plan from public.platform) and p_on < public.founding_ends(o)
$$;

-- What a business pays for a bill dated p_on: founding price or the plan's, plus extra engineers.
create or replace function public.plan_amount(o public.org_plans, p_on date) returns numeric
language sql stable set search_path = public as $$
  select case when o.billing = 'yearly' then p.yearly + o.extra_engineers * p.extra_engineer * 12
              when public.founding_applies(o, p_on) then (select founding_monthly from public.platform) + o.extra_engineers * p.extra_engineer
              else p.monthly + o.extra_engineers * p.extra_engineer end
  from public.plans p where p.code = o.plan
$$;
revoke all on function public.founding_ends(public.org_plans), public.founding_applies(public.org_plans, date),
  public.plan_amount(public.org_plans, date) from public, anon;
grant execute on function public.founding_ends(public.org_plans), public.founding_applies(public.org_plans, date),
  public.plan_amount(public.org_plans, date) to authenticated;

-- Places handed back: trials that ended over 14 days ago with no Direct Debit, never having paid.
create or replace function public.release_stale_founding() returns void
language sql security definer set search_path = public as $$
  update public.org_plans set founding_place = null, founding_claimed_at = null
  where founding_place is not null and founding_starts is null and status in ('trial', 'cancelled')
    and trial_ends < current_date - 14 and dd_status not in ('requested', 'active')
$$;
revoke all on function public.release_stale_founding() from public, anon, authenticated;

-- Gives the business a place if it's on the founding plan monthly, the offer is open and places are left; hands
-- it back if it has left the plan before paying started. Returns whether it has a place now.
create or replace function public.settle_founding(p_org uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  s public.platform;
  o public.org_plans;
  free_place int;
begin
  select * into s from public.platform where id for update; -- one at a time
  perform public.release_stale_founding();
  select * into o from public.org_plans where org_id = p_org for update;
  if not found then return false; end if;
  if o.founding_place is not null then
    if o.founding_starts is null and (o.plan <> s.founding_plan or o.billing <> 'monthly' or o.status = 'cancelled') then
      update public.org_plans set founding_place = null, founding_claimed_at = null where org_id = p_org;
      return false;
    end if;
    return true;
  end if;
  if not s.founding_open or o.plan <> s.founding_plan or o.billing <> 'monthly' or o.status not in ('trial', 'active', 'past_due') then
    return false;
  end if;
  select min(n) into free_place from generate_series(1, s.founding_places) n
    where not exists (select 1 from public.org_plans x where x.founding_place = n);
  if free_place is null then return false; end if;
  update public.org_plans set founding_place = free_place, founding_claimed_at = now(),
    founding_starts = case when status in ('active', 'past_due') then coalesce(founding_starts, current_date) end
  where org_id = p_org;
  return true;
end $$;
revoke all on function public.settle_founding(uuid) from public, anon, authenticated;

-- How many places are left (for the Plan page and the admin page).
create or replace function public.founding_left() returns int
language sql stable security definer set search_path = public as $$
  select case when s.founding_open then greatest(s.founding_places - (
      select count(*) from public.org_plans o
      where o.founding_place is not null
        and not (o.founding_starts is null and o.status in ('trial', 'cancelled') and o.trial_ends < current_date - 14
                 and o.dd_status not in ('requested', 'active'))), 0)::int
    else 0 end
  from public.platform s where s.id
$$;
revoke all on function public.founding_left() from public, anon;
grant execute on function public.founding_left() to authenticated;

-- Paying starts: the founding months start on the first day paid for.
create or replace function public.founding_paying() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.founding_place is not null and new.founding_starts is null and new.status in ('active', 'past_due') then
    -- Billing starts when the trial ends (the first bill is dated then), or today if it ended long ago and was
    -- restarted.
    new.founding_starts := case when new.trial_ends <= current_date then new.trial_ends else current_date end;
  end if;
  return new;
end $$;
revoke all on function public.founding_paying() from public, anon, authenticated;
drop trigger if exists founding_paying on public.org_plans;
create trigger founding_paying before update of status on public.org_plans
  for each row execute function public.founding_paying();

-- ---------- owners ----------
create or replace function public.choose_plan(p_org uuid, p_plan text, p_billing text, p_extra integer, p_name text, p_email text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  used int;
  lim int;
begin
  if not public.is_owner(p_org) then raise exception 'Only an owner can change the plan' using errcode = '42501'; end if;
  if not exists(select 1 from public.plans where code = p_plan and active) then raise exception 'That plan isn''t available'; end if;
  if p_billing not in ('monthly', 'yearly') then raise exception 'Choose monthly or yearly'; end if;
  if coalesce(p_extra, 0) < 0 or p_extra > 500 then raise exception 'Choose 0 to 500 extra engineers'; end if;
  if btrim(coalesce(p_email, '')) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter the email address invoices go to'; end if;
  select engineers + coalesce(p_extra, 0) into lim from public.plans where code = p_plan;
  select count(*) into used from public.people where org_id = p_org and active and not sub;
  if used > lim then
    raise exception 'You have % engineers, and that plan has room for %. Add extra engineers or remove some first.', used, lim;
  end if;
  if (select assets from public.plans where code = p_plan) < (select count(*) from public.units where org_id = p_org) then
    raise exception 'You have more assets than that plan includes. Choose a bigger plan.';
  end if;
  update public.org_plans set plan = p_plan, billing = p_billing, extra_engineers = coalesce(p_extra, 0),
    billing_name = left(btrim(coalesce(p_name, '')), 200), billing_email = lower(btrim(p_email)), chosen_at = now(),
    status = case when status = 'cancelled' then 'trial' else status end,
    trial_ends = case when status = 'cancelled' then current_date else trial_ends end
  where org_id = p_org;
  perform public.settle_founding(p_org);
end $$;

create or replace function public.cancel_plan(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(p_org) then raise exception 'Only an owner can cancel' using errcode = '42501'; end if;
  update public.org_plans set status = 'cancelled' where org_id = p_org and status <> 'free';
  perform public.settle_founding(p_org);
end $$;

-- The business's own founding place, for the Plan page: its number, when the founding price ends and what it
-- pays now; and how many places are left.
create or replace function public.my_founding(p_org uuid)
returns table (place int, ends date, amount_now numeric, places_left int, open boolean, plan text, monthly numeric,
  months int, places int)
language sql stable security definer set search_path = public as $$
  select o.founding_place, public.founding_ends(o), public.plan_amount(o, greatest(current_date, o.trial_ends)),
    public.founding_left(), s.founding_open, s.founding_plan, s.founding_monthly, s.founding_months, s.founding_places
  from public.platform s
  left join public.org_plans o on o.org_id = p_org
  where s.id and public.is_member(p_org) and not public.is_sub(p_org)
$$;
revoke all on function public.my_founding(uuid) from public, anon;
grant execute on function public.my_founding(uuid) to authenticated;

-- ---------- Air Ledger Ltd ----------
drop function if exists public.platform_businesses();
create function public.platform_businesses()
returns table (org_id uuid, name text, created_at timestamptz, owner_email text, plan text, plan_name text,
  billing text, status text, trial_ends date, extra_engineers int, billing_name text, billing_email text,
  chosen_at timestamptz, dd_status text, dd_ref text, paid_until date, engineers int, subcontractors int,
  assets int, amount numeric, normal_amount numeric, founding_amount numeric, founding_place int, founding_starts date,
  founding_ends date)
language sql stable security definer set search_path = public as $$
  select o.id, o.name, o.created_at,
    (select m.email from public.members m where m.org_id = o.id and m.role = 'owner' order by m.created_at limit 1),
    op.plan, p.name, op.billing, op.status, op.trial_ends, op.extra_engineers, op.billing_name, op.billing_email,
    op.chosen_at, op.dd_status, op.dd_ref, op.paid_until,
    (select count(*)::int from public.people x where x.org_id = o.id and x.active and not x.sub),
    (select count(*)::int from public.people x where x.org_id = o.id and x.active and x.sub),
    (select count(*)::int from public.units u where u.org_id = o.id),
    -- What the next bill comes to (the founding price while it lasts) and what it is without the offer.
    public.plan_amount(op, greatest(current_date, op.trial_ends)),
    case when op.billing = 'yearly' then p.yearly + op.extra_engineers * p.extra_engineer * 12
         else p.monthly + op.extra_engineers * p.extra_engineer end,
    -- The founding price with any extra engineers, for the months it applies (null if it doesn't for this plan).
    case when op.founding_place is not null and op.billing = 'monthly' and op.plan = s.founding_plan
         then s.founding_monthly + op.extra_engineers * p.extra_engineer end,
    op.founding_place, op.founding_starts, public.founding_ends(op)
  from public.orgs o join public.org_plans op on op.org_id = o.id join public.plans p on p.code = op.plan
  cross join public.platform s
  where public.is_platform_admin() and s.id
  order by o.created_at desc
$$;
revoke all on function public.platform_businesses() from public, anon;
grant execute on function public.platform_businesses() to authenticated;

-- Admins can also take a business's founding place away ({"founding": false}) or give one ({"founding": true}),
-- still within the number of places.
create or replace function public.platform_set_plan(p_org uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Only Air Ledger can do this' using errcode = '42501'; end if;
  update public.org_plans set
    plan = coalesce(p->>'plan', plan),
    billing = coalesce(p->>'billing', billing),
    status = coalesce(p->>'status', status),
    trial_ends = coalesce((p->>'trial_ends')::date, trial_ends),
    extra_engineers = coalesce((p->>'extra_engineers')::int, extra_engineers),
    dd_status = coalesce(p->>'dd_status', dd_status),
    dd_ref = coalesce(p->>'dd_ref', dd_ref),
    paid_until = case when p ? 'paid_until' then nullif(p->>'paid_until', '')::date else paid_until end
  where org_id = p_org;
  if not found then raise exception 'Business not found'; end if;
  if p ? 'founding' and not (p->>'founding')::boolean then
    update public.org_plans set founding_place = null, founding_claimed_at = null, founding_starts = null
    where org_id = p_org;
  elsif p ? 'founding' and (p->>'founding')::boolean then
    if not public.settle_founding(p_org) then
      raise exception 'No founding place left, or the business isn''t on the founding plan paid monthly';
    end if;
  else
    perform public.settle_founding(p_org);
  end if;
end $$;
