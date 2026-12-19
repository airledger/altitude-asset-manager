-- Review B20: the database runs in UTC, so between midnight and 1am in summer current_date is still yesterday
-- in the UK. A job completed then, or a card payment taken then, was dated the day before. uk_today() is the
-- UK calendar day; complete_job and record_card_payment (otherwise unchanged) use it, as does a cylinder's
-- received date by default.

create or replace function public.uk_today() returns date
language sql stable set search_path = public as $$ select (now() at time zone 'Europe/London')::date $$;
grant execute on function public.uk_today() to anon, authenticated, service_role;

create or replace function public.complete_job(p_job uuid, p jsonb) returns void
language plpgsql set search_path = public as $$
declare
  j public.jobs;
  was_done boolean;
  install boolean;
  rec_kind text;
  note text := btrim(coalesce(p->>'completion_notes', ''));
  photos uuid[] := coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(p->'photo_file_ids') x), '{}');
  rec uuid;
begin
  select * into j from public.jobs where id = p_job and deleted_at is null for update;
  if not found then raise exception 'Job not found' using errcode = 'P0002'; end if;
  if j.status = 'cancelled' then raise exception 'This job is cancelled. Re-open it first.'; end if;
  was_done := j.status = 'completed';

  update public.jobs set
    status = 'completed',
    completed_at = coalesce(completed_at, now()),
    date = coalesce((p->>'date')::date, date, public.uk_today()),
    engineer = coalesce(p->>'engineer', engineer),
    type = coalesce(p->>'type', type),
    duration_hrs = case when p ? 'duration_hrs' then (p->>'duration_hrs')::numeric else duration_hrs end,
    completion_notes = note,
    billing = case when was_done then billing else 'pending' end
  where id = p_job
  returning * into j;
  install := j.type in ('Installation', 'Commissioning');

  delete from public.job_unit_checks where job_id = p_job;
  insert into public.job_unit_checks (job_id, unit_id, org_id, checks, off_coil, on_coil, amps, pressure, notes)
    select p_job, (c->>'unit_id')::uuid, j.org_id,
      coalesce((select array_agg(x) from jsonb_array_elements_text(c->'checks') x), '{}'),
      (c->>'off_coil')::numeric, (c->>'on_coil')::numeric, (c->>'amps')::numeric, (c->>'pressure')::numeric,
      coalesce(c->>'notes', '')
    from jsonb_array_elements(coalesce(p->'unit_checks', '[]')) c;

  delete from public.job_leak_checks where job_id = p_job;
  if jsonb_typeof(p->'leak_check') = 'object' then
    insert into public.job_leak_checks (job_id, org_id, performed, method, result, added_kg, recovered_kg, notes,
        added_cylinder, recovered_cylinder)
      values (p_job, j.org_id, coalesce((p->'leak_check'->>'performed')::boolean, false),
        coalesce(p->'leak_check'->>'method', ''), nullif(p->'leak_check'->>'result', ''),
        (p->'leak_check'->>'added_kg')::numeric, (p->'leak_check'->>'recovered_kg')::numeric,
        coalesce(p->'leak_check'->>'notes', ''),
        nullif(p->'leak_check'->>'added_cylinder', '')::uuid, nullif(p->'leak_check'->>'recovered_cylinder', '')::uuid);
  end if;

  delete from public.job_commissioning where job_id = p_job;
  if jsonb_typeof(p->'commissioning') = 'object' then
    insert into public.job_commissioning (job_id, org_id, pressure_bar, pressure_mins, pressure_held,
        vacuum_microns, decay_held, pipe_m, added_kg, customer_name, handover, added_cylinder)
      values (p_job, j.org_id, (p->'commissioning'->>'pressure_bar')::numeric,
        (p->'commissioning'->>'pressure_mins')::numeric, (p->'commissioning'->>'pressure_held')::boolean,
        (p->'commissioning'->>'vacuum_microns')::numeric, (p->'commissioning'->>'decay_held')::boolean,
        (p->'commissioning'->>'pipe_m')::numeric, (p->'commissioning'->>'added_kg')::numeric,
        coalesce(p->'commissioning'->>'customer_name', ''),
        coalesce((p->'commissioning'->>'handover')::boolean, false),
        nullif(p->'commissioning'->>'added_cylinder', '')::uuid);
    -- An install sets the system's install date, extra charge and who commissioned it.
    update public.systems set
      install_date = j.date,
      added_charge_kg = coalesce((p->'commissioning'->>'added_kg')::numeric, added_charge_kg),
      commissioned_by = coalesce(nullif(j.engineer, ''), commissioned_by)
    where id = j.system_id;
  end if;

  delete from public.job_parts where job_id = p_job and list = 'used';
  insert into public.job_parts (org_id, job_id, list, material_id, name, sku, supplier, qty, raw_qty, extra, position)
    select j.org_id, p_job, 'used', nullif(x->>'material_id', '')::uuid, x->>'name', coalesce(x->>'sku', ''),
      coalesce(x->>'supplier', ''), (x->>'qty')::numeric, (x->>'raw_qty')::numeric,
      coalesce((x->>'extra')::boolean, false), (n - 1)::int
    from jsonb_array_elements(coalesce(p->'parts_used', '[]')) with ordinality as t(x, n)
    where coalesce((x->>'qty')::numeric, 0) > 0;

  -- The engineer's report and photos go on the install's history as a site record for this job.
  rec_kind := case when install then 'Install / commissioning report' else 'Service report' end;
  select id into rec from public.site_records where job_id = p_job and kind in
    ('Service report', 'Install / commissioning report') order by created_at limit 1;
  if note = '' and cardinality(photos) = 0 then
    delete from public.site_records where id = rec;
  elsif rec is null then
    insert into public.site_records (org_id, system_id, job_id, kind, date, author, text, photo_file_ids)
      values (j.org_id, j.system_id, p_job, rec_kind, j.date, j.engineer, note, photos);
  else
    update public.site_records set kind = rec_kind, date = j.date, author = j.engineer, text = note,
      photo_file_ids = photos where id = rec;
  end if;
end $$;

create or replace function public.record_card_payment(p_invoice uuid, p_session text, p_amount numeric,
  p_currency text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  select org_id into v_org from public.invoices where id = p_invoice for update;
  if not found then raise exception 'Invoice not found'; end if;
  insert into public.card_payments (org_id, invoice_id, stripe_session, amount, currency)
    values (v_org, p_invoice, p_session, p_amount, lower(p_currency))
    on conflict (stripe_session) do nothing;
  if not found then return false; end if;
  update public.invoices set
    amount_paid = amount_paid + p_amount,
    paid_at = case when amount_paid + p_amount >= public.invoice_gross(id) then public.uk_today() else paid_at end
  where id = p_invoice;
  return true;
end $$;

alter table public.cylinders alter column received_on set default public.uk_today();
