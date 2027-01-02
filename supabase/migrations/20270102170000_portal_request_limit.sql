-- Customer portal (Codex review, 2 Jan 2027, "worth doing soon"): a customer could send any number of visit
-- requests, and each one emails the business. Now a customer can have at most 3 requests waiting for an answer,
-- and send at most 5 a day. The business's own team isn't limited.

create or replace function public.limit_portal_requests() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.members where org_id = new.org_id and user_id = auth.uid()) then return new; end if;
  if (select count(*) from public.service_requests where client_id = new.client_id and status = 'requested') >= 3 then
    raise exception 'You already have 3 requests waiting for an answer. The business will be in touch; you can withdraw one to send another.'
      using errcode = 'P0001';
  end if;
  if (select count(*) from public.service_requests where client_id = new.client_id and created_at > now() - interval '1 day') >= 5 then
    raise exception 'That''s the most requests for today. Please try again tomorrow, or contact the business directly.'
      using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.limit_portal_requests() from public, anon, authenticated;
drop trigger if exists limit_portal_requests on public.service_requests;
create trigger limit_portal_requests before insert on public.service_requests
  for each row execute function public.limit_portal_requests();
