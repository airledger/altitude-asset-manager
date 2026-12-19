-- Review B15: a deleted (soft-deleted) client or install kept its spreadsheet reference (legacy_id). import_rows
-- looks references up among live rows only, so re-importing that row inserted a new one with the same reference
-- and hit unique (org_id, legacy_id), failing the whole batch. A row now gives up its reference when deleted.

create or replace function public.release_legacy_id() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then new.legacy_id := null; end if;
  return new;
end $$;
revoke all on function public.release_legacy_id() from public, anon, authenticated;

create trigger release_legacy_id before update of deleted_at on public.clients
  for each row execute function public.release_legacy_id();
create trigger release_legacy_id before update of deleted_at on public.systems
  for each row execute function public.release_legacy_id();

-- Rows already deleted give theirs up now.
update public.clients set legacy_id = null where deleted_at is not null and legacy_id is not null;
update public.systems set legacy_id = null where deleted_at is not null and legacy_id is not null;
