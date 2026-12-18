-- Swaps customer details in beta for safe dummies, so the test app can never email or text a real customer and
-- testers don't see who they are, where they live or how to get in: contact names, emails, phone numbers,
-- addresses, access notes, job and contact notes, and customer signatures. Postcodes keep only their first half,
-- so the map and travel still roughly work. Business details (the company's own email, phone, address) and user
-- logins are kept (Lewis, 18 Dec 2026).
-- 07700 900xxx is Ofcom's range reserved for drama, and .invalid can never receive email.

update public.docs set data = data
  || jsonb_build_object('email', case when coalesce(data->>'email', '') = '' then '' else 'client-' || id || '@example.invalid' end)
  || jsonb_build_object('phone', case when coalesce(data->>'phone', '') = '' then '' else '07700 900' || lpad((abs(hashtext(id)) % 1000)::text, 3, '0') end)
where col = 'clients';

-- Replaces a text field that's present and not empty.
create function pg_temp.swap(d jsonb, k text, v text) returns jsonb language sql immutable as $$
  select case when coalesce(d ->> k, '') = '' then d else d || jsonb_build_object(k, v) end $$;
create function pg_temp.district(pc text) returns text language sql immutable as $$
  select coalesce(split_part(trim(coalesce(pc, '')), ' ', 1), '') $$;

update public.docs set data = pg_temp.swap(pg_temp.swap(pg_temp.swap(data,
    'contactName', 'Test Contact'),
    'billingAddress', '1 Test Street'),
    'postcode', pg_temp.district(data ->> 'postcode'))
where col = 'clients';

update public.docs set data = pg_temp.swap(pg_temp.swap(pg_temp.swap(data,
    'siteAddress', '1 Test Street'),
    'sitePostcode', pg_temp.district(data ->> 'sitePostcode')),
    'accessNotes', 'Access notes removed in beta')
  || case when jsonb_typeof(data -> 'contactLog') = 'array' then jsonb_build_object('contactLog',
       (select coalesce(jsonb_agg(case when jsonb_typeof(e) = 'object' then e || '{"note": ""}'::jsonb else e end), '[]'::jsonb)
        from jsonb_array_elements(data -> 'contactLog') e))
     else '{}'::jsonb end
where col = 'systems';

update public.docs set data = pg_temp.swap(data, 'notes', 'Notes removed in beta')
where col = 'jobs';

update public.docs set data = jsonb_set(data, '{signoff}', (data -> 'signoff')
    || jsonb_build_object('customerName', case when coalesce(data #>> '{signoff,customerName}', '') = '' then '' else 'Test Customer' end)
    || jsonb_build_object('customerSig', '')
    || jsonb_build_object('absentNote', case when coalesce(data #>> '{signoff,absentNote}', '') = '' then '' else 'Removed in beta' end))
where col = 'jobs' and jsonb_typeof(data -> 'signoff') = 'object';

update public.docs set data = jsonb_set(data, '{signoff,clientEmail}', to_jsonb('client-' || id || '@example.invalid'))
where col = 'jobs' and coalesce(data #>> '{signoff,clientEmail}', '') <> '';

-- Beta has no email function, but make sure nothing tries to send automatically.
update public.docs set data = data || '{"autoEmailReports": false}'::jsonb
where col = 'config' and id = 'settings';
