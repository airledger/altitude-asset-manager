-- The free trial goes from 14 days to 30 for every new business (Lewis, 2 Jan 2027). Trials already running keep
-- their end date; only the settings row still on the old 14 is moved, so a length Air Ledger chose by hand stays.
alter table public.platform alter column trial_days set default 30;
update public.platform set trial_days = 30 where trial_days = 14;
alter table public.org_plans alter column trial_ends set default (current_date + 30);

create or replace function public.start_trial() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.org_plans (org_id, trial_ends)
    values (new.id, current_date + coalesce((select trial_days from public.platform), 30))
    on conflict do nothing;
  return new;
end $$;
