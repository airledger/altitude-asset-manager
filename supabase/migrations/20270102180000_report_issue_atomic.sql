-- Service reports (Codex review, 2 Jan 2027, "nice to have"): if making a report failed part way, a PDF was left
-- behind that nobody could delete (reports are write-once). Now the file record and the report are saved together
-- in one step (issue_report), and whoever uploaded a report PDF can remove it while nothing points at it, so the
-- app tidies up after a failed attempt.

create or replace function public.issue_report(p_job uuid, p_ref text, p_rev int, p_hash text, p_path text,
  p_size bigint) returns public.service_reports
language plpgsql set search_path = public as $$
declare
  v_org uuid;
  v_file uuid;
  v_report public.service_reports;
begin
  select org_id into v_org from public.jobs where id = p_job;
  if v_org is null then raise exception 'Job not found' using errcode = 'P0002'; end if;
  if split_part(p_path, '/', 1) <> v_org::text or split_part(p_path, '/', 2) <> 'reports' then
    raise exception 'A report is stored in its business''s reports folder' using errcode = '22023';
  end if;
  insert into public.files (org_id, bucket, path, kind, content_type, size_bytes)
    values (v_org, 'photos', p_path, 'report_pdf', 'application/pdf', p_size) returning id into v_file;
  insert into public.service_reports (org_id, job_id, ref, rev, hash, pdf_file_id)
    values (v_org, p_job, p_ref, p_rev, p_hash, v_file) returning * into v_report;
  return v_report;
end $$;
revoke all on function public.issue_report(uuid, text, int, text, text, bigint) from public, anon;
grant execute on function public.issue_report(uuid, text, int, text, text, bigint) to authenticated;

drop policy if exists "uploader removes an unissued report" on storage.objects;
create policy "uploader removes an unissued report" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[2] = 'reports'
    and owner_id = (select auth.uid())::text
    and not exists (select 1 from public.files f where f.bucket = 'photos' and f.path = objects.name));
