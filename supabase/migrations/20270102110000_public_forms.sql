-- The website's two forms, "Book a demo" and the waiting list (Codex review, 2 Jan 2027, must-fix 1).
--
-- The demo form was set up on the live database by hand (setup/demo-requests.sql), so no migration had it, and
-- the signed-out clean-up (20261222120000) would have blocked request_demo the moment the new app's database
-- rules reached live. It now lives here, with the waiting list, and both are on the signed-out list.
--
-- Both now say what happened, so the website only says "thanks" when something was saved:
--   {"status": "saved"}      saved
--   {"status": "duplicate"}  demo: a request from this email in the last 24 hours already exists; it's updated
--                            with the newer details rather than dropped
--   {"status": "updated"}    waiting list: the email was already on it; the details are replaced with the new ones
--   {"status": "limited"}    too many from this email or this connection, or the site is being flooded
--   {"status": "rejected"}   the hidden honeypot field (p_website) was filled in, or links/markup in the name or
--                            business, which people don't type but spam does
-- Spam is now stopped here as well as in the browser. Each attempt notes a one-way hash of the connection's
-- address (never the address itself) for a day, to count attempts.

create extension if not exists pg_net;

-- ---------- attempts, for the limits ----------
create table if not exists public.form_attempts (
  id bigint generated always as identity primary key,
  form text not null check (form in ('demo', 'waitlist')),
  ip_hash text not null default '',
  at timestamptz not null default now()
);
create index if not exists form_attempts_at on public.form_attempts (at);
create index if not exists form_attempts_ip on public.form_attempts (ip_hash, at);
alter table public.form_attempts enable row level security;
revoke all on public.form_attempts from anon, authenticated;

-- Notes an attempt and says whether it's over the limits: 10 an hour from one connection, 200 an hour in all.
create or replace function public.form_attempt(p_form text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  h json := nullif(current_setting('request.headers', true), '')::json;
  ip text := btrim(split_part(coalesce(h ->> 'cf-connecting-ip', h ->> 'x-forwarded-for', h ->> 'x-real-ip', ''), ',', 1));
  v_hash text := case when ip = '' then '' else encode(sha256(convert_to('airledger-forms:' || ip, 'UTF8')), 'hex') end;
begin
  delete from public.form_attempts where at < now() - interval '1 day';
  insert into public.form_attempts (form, ip_hash) values (p_form, v_hash);
  return (v_hash <> '' and (select count(*) from public.form_attempts a
            where a.ip_hash = v_hash and a.at > now() - interval '1 hour') > 10)
    or (select count(*) from public.form_attempts where at > now() - interval '1 hour') > 200;
end $$;
revoke all on function public.form_attempt(text) from public, anon, authenticated;

-- Names and businesses are plain words: a link or markup there is spam.
create or replace function public.form_junk(variadic p text[]) returns boolean
language sql immutable set search_path = '' as $$
  select exists (select 1 from unnest(p) x where x ~* '(https?://|www\.|<[a-z/!]|\[url)')
$$;
revoke all on function public.form_junk(text[]) from public, anon, authenticated;

-- ---------- Book a demo ----------
create table if not exists public.demo_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (length(name) between 1 and 120),
  business text not null check (length(business) between 1 and 160),
  email text not null check (email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$' and length(email) <= 254),
  phone text check (length(phone) <= 40),
  engineers text check (length(engineers) <= 20),
  best_time text check (length(best_time) <= 40),
  notes text check (length(notes) <= 1000),
  source text check (length(source) <= 500)
);
alter table public.demo_requests add column if not exists updated_at timestamptz;
alter table public.demo_requests enable row level security;
revoke all on public.demo_requests from anon, authenticated;
create index if not exists demo_requests_email on public.demo_requests (lower(email), created_at);

-- The old one returned nothing.
drop function if exists public.request_demo(text, text, text, text, text, text, text, text);

create or replace function public.request_demo(
  p_name text, p_business text, p_email text,
  p_phone text default null, p_engineers text default null, p_best_time text default null,
  p_notes text default null, p_source text default null, p_website text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  earlier uuid;
begin
  if public.form_attempt('demo') then return '{"status": "limited"}'; end if;
  if btrim(coalesce(p_website, '')) <> '' or public.form_junk(p_name, p_business, p_phone) then
    return '{"status": "rejected"}';
  end if;
  if btrim(coalesce(p_name, '')) = '' or btrim(coalesce(p_business, '')) = ''
     or v_email !~* '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'Please add your name, business and a valid email.' using errcode = '22023';
  end if;
  -- A second request from the same email within a day: keep one request, with the newest details.
  select id into earlier from public.demo_requests
    where lower(email) = v_email and created_at > now() - interval '1 day'
    order by created_at desc limit 1;
  if earlier is not null then
    update public.demo_requests set
      name = left(btrim(p_name), 120), business = left(btrim(p_business), 160),
      phone = coalesce(nullif(left(btrim(p_phone), 40), ''), phone),
      engineers = coalesce(nullif(left(btrim(p_engineers), 20), ''), engineers),
      best_time = coalesce(nullif(left(btrim(p_best_time), 40), ''), best_time),
      notes = coalesce(nullif(left(btrim(p_notes), 1000), ''), notes),
      updated_at = now()
    where id = earlier;
    return '{"status": "duplicate"}';
  end if;
  insert into public.demo_requests (name, business, email, phone, engineers, best_time, notes, source)
  values (left(btrim(p_name), 120), left(btrim(p_business), 160), v_email,
          nullif(left(btrim(p_phone), 40), ''), nullif(left(btrim(p_engineers), 20), ''),
          nullif(left(btrim(p_best_time), 40), ''), nullif(left(btrim(p_notes), 1000), ''),
          nullif(left(btrim(p_source), 500), ''));
  return '{"status": "saved"}';
end $$;
revoke all on function public.request_demo(text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.request_demo(text, text, text, text, text, text, text, text, text) to anon, authenticated;

-- Each new or updated request is emailed to hello@ (plain text, so nothing a visitor types can change how the
-- email looks). Does nothing until the Resend key is in Vault (select vault.create_secret('re_…', 'resend_api_key')).
create or replace function public.demo_request_email()
returns trigger
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if k is null then return new; end if;
  perform net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
    body := jsonb_build_object(
      'from', 'Air Ledger <noreply@airledger.co.uk>',
      'to', jsonb_build_array('hello@airledger.co.uk'),
      'reply_to', new.email,
      'subject', case when tg_op = 'UPDATE' then 'Demo request (updated): ' else 'Demo request: ' end || new.business,
      'text', 'Name: ' || new.name || E'\nBusiness: ' || new.business || E'\nEmail: ' || new.email ||
              E'\nPhone: ' || coalesce(new.phone, '-') || E'\nEngineers: ' || coalesce(new.engineers, '-') ||
              E'\nBest time: ' || coalesce(new.best_time, '-') || E'\nWould like to see: ' || coalesce(new.notes, '-') ||
              E'\nCame from: ' || coalesce(new.source, '-')
    )
  );
  return new;
exception when others then
  return new; -- never lose a request because the email failed
end $$;
revoke all on function public.demo_request_email() from public, anon, authenticated;

drop trigger if exists demo_request_email on public.demo_requests;
create trigger demo_request_email after insert or update on public.demo_requests
  for each row execute function public.demo_request_email();

-- ---------- the waiting list ----------
-- Signing up again with corrected details used to be dropped quietly; now the details are replaced.
drop function if exists public.join_waitlist(text, text, text, text, text, text);

create or replace function public.join_waitlist(
  p_name text, p_business text, p_email text,
  p_engineers text default null, p_current_system text default null, p_source text default null,
  p_website text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  was_there boolean;
begin
  if public.form_attempt('waitlist') then return '{"status": "limited"}'; end if;
  if btrim(coalesce(p_website, '')) <> '' or public.form_junk(p_name, p_business) then
    return '{"status": "rejected"}';
  end if;
  if btrim(coalesce(p_name, '')) = '' or btrim(coalesce(p_business, '')) = ''
     or v_email !~* '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'Please add your name, business and a valid email.' using errcode = '22023';
  end if;
  was_there := exists (select 1 from public.waitlist where lower(email) = v_email);
  insert into public.waitlist (name, business, email, engineers, current_system, source)
  values (left(btrim(p_name), 120), left(btrim(p_business), 160), v_email,
          nullif(left(btrim(p_engineers), 10), ''), nullif(left(btrim(p_current_system), 200), ''),
          nullif(left(btrim(p_source), 500), ''))
  on conflict (lower(email)) do update set
    name = excluded.name, business = excluded.business,
    engineers = coalesce(excluded.engineers, waitlist.engineers),
    current_system = coalesce(excluded.current_system, waitlist.current_system);
  return jsonb_build_object('status', case when was_there then 'updated' else 'saved' end);
end $$;
revoke all on function public.join_waitlist(text, text, text, text, text, text, text) from public;
grant execute on function public.join_waitlist(text, text, text, text, text, text, text) to anon, authenticated;
