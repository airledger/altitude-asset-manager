-- Subcontractors (Codex review, 2 Jan 2027, "worth doing soon"): a subcontractor could change anything on a job
-- sent to them, including cancelling it, moving it to another day or handing it to someone else. Now they can
-- reply to it (sub_reply), complete it (complete_job, which also sets the day it was done and who did it) and
-- add their notes, photos and readings; everything else on the job is the business's. Texts are checked in the
-- send-sms function (only "on my way", only for their own job, only to that job's customer).

create or replace function public.guard_sub_job_move() returns trigger
language plpgsql set search_path = public as $$
begin
  if not public.is_sub(new.org_id) then return new; end if;
  if new.system_id is distinct from old.system_id or new.contract_id is distinct from old.contract_id then
    raise exception 'Only the business can move a job to another install' using errcode = '42501';
  end if;
  if new.engineer_id is distinct from old.engineer_id or new.deleted_at is distinct from old.deleted_at
     or new.time is distinct from old.time
     or new.notes is distinct from old.notes or new.customer_response is distinct from old.customer_response
     or (new.status is distinct from old.status and new.status <> 'completed') then
    raise exception 'Only the business can change, move or cancel this job. Send them a reply instead.'
      using errcode = '42501';
  end if;
  -- The day, the engineer's name and the kind of visit change only as the job is completed (complete_job records
  -- what was actually done, and when).
  if new.status <> 'completed' and (new.date is distinct from old.date or new.engineer is distinct from old.engineer
     or new.type is distinct from old.type) then
    raise exception 'Only the business can move this job to another day' using errcode = '42501';
  end if;
  return new;
end $$;
