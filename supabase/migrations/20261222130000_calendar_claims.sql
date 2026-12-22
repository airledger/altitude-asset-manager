-- Connecting a calendar just as the Schedule refreshed could say "updated just now" with nothing read. The refresh
-- marked the new calendar as read when it started; the person's own check then saw it as fresh and finished early,
-- so neither its busy times nor a wrong address showed (found by the end-to-end test after the function findings).
-- Starting and finishing are now noted separately: claimed_at when a read starts, synced_at when it's done.

alter table public.diary_links add column claimed_at timestamptz;

-- Now takes the claim it was read under: a read that finishes after the address changed, or after a later read
-- started, is dropped instead of saving the old calendar's times.
drop function public.replace_busy_blocks(uuid, jsonb);
create function public.replace_busy_blocks(p_link uuid, p_claim timestamptz, p_blocks jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v public.diary_links;
begin
  -- Gone if they disconnected while their calendar was being read: then there's nothing to save.
  select * into v from public.diary_links where id = p_link and claimed_at = p_claim for update;
  if not found then return; end if;
  delete from public.busy_blocks where org_id = v.org_id and user_id = v.user_id;
  insert into public.busy_blocks (org_id, user_id, starts_at, ends_at, all_day, title)
    select v.org_id, v.user_id, b.starts_at, b.ends_at, b.all_day, case when v.show_titles then b.title else 'Busy' end
    from jsonb_to_recordset(p_blocks) as b(starts_at timestamptz, ends_at timestamptz, all_day boolean, title text);
  -- Never before the claim, whatever the two servers' clocks say.
  update public.diary_links set error = '', synced_at = greatest(now(), p_claim) where id = p_link;
end $$;
revoke all on function public.replace_busy_blocks(uuid, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.replace_busy_blocks(uuid, timestamptz, jsonb) to service_role;

create or replace function public.diary_link_changed() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.url <> old.url or new.show_titles <> old.show_titles then
    new.synced_at := null;
    new.claimed_at := null;
    new.error := '';
  end if;
  return new;
end $$;
