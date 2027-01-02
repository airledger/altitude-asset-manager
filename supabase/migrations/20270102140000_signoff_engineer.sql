-- The engineer on a signed F-gas report (Codex review, 2 Jan 2027, must-fix 4).
--
-- The sign-off used to fill in whoever was signed in, and the F-gas certificate number from whoever last used
-- that phone (even someone from another business). Now the sign-off records WHICH person in the team did the
-- job (engineer_person_id: the job's engineer unless the form says otherwise), and the database writes that
-- person's own name and certificate number onto it, whatever the phone sent. A certificate typed on the form is
-- only used when that person has none on file yet (and the app then saves it to their details).
-- signed_by records who was signed in when it was signed.

alter table public.job_signoffs add column if not exists engineer_person_id uuid;
alter table public.job_signoffs add column if not exists signed_by uuid references auth.users on delete set null;
alter table public.job_signoffs drop constraint if exists job_signoffs_engineer_person_fk;
alter table public.job_signoffs add constraint job_signoffs_engineer_person_fk foreign key (engineer_person_id, org_id)
  references public.people (id, org_id) on delete set null (engineer_person_id);
create index if not exists job_signoffs_engineer_person on public.job_signoffs (engineer_person_id, org_id);

create or replace function public.stamp_signoff()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  who public.people;
begin
  new.signed_at := now();
  new.signed_by := auth.uid();
  new.engineer_person_id := coalesce(new.engineer_person_id,
    (select engineer_id from public.jobs where id = new.job_id and org_id = new.org_id));
  if new.engineer_person_id is not null then
    select * into who from public.people where id = new.engineer_person_id and org_id = new.org_id;
    if not found then raise exception 'That engineer isn''t in this business' using errcode = '23503'; end if;
    new.engineer_name := who.name;
    new.engineer_cert := coalesce(nullif(btrim(who.fgas_cert), ''), btrim(coalesce(new.engineer_cert, '')));
  end if;
  return new;
end $$;
revoke all on function public.stamp_signoff() from public, anon, authenticated;
