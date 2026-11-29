begin;

create table public.newsletter_subscriptions (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(btrim(email)) and email ~ '^[^[:space:]@]+@[^[:space:]@]+$'),
  status text not null default 'pending' check (status in ('pending', 'subscribed', 'unsubscribed')),
  signup_source text not null check (signup_source in ('newsletter_form', 'member_application')),
  opted_in_at timestamptz not null default now(),
  confirmed_at timestamptz,
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subscription_timestamps check (
    (status = 'pending' and confirmed_at is null and unsubscribed_at is null) or
    (status = 'subscribed' and confirmed_at is not null and unsubscribed_at is null) or
    (status = 'unsubscribed' and unsubscribed_at is not null)
  )
);

create table public.member_applications (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (btrim(full_name) <> ''),
  email text not null check (email = lower(btrim(email)) and email ~ '^[^[:space:]@]+@[^[:space:]@]+$'),
  phone text not null check (btrim(phone) <> ''),
  linkedin text not null check (linkedin ~* '^https?://[^[:space:]/]+[^[:space:]]*$'),
  location text not null check (location in ('padova', 'other')),
  location_other text,
  referral text[] not null check (cardinality(referral) > 0 and array_position(referral, null) is null and referral <@ array['member','team','friend','social','blog','event','other']::text[]),
  referral_other text,
  referral_context text,
  achievement text not null check (btrim(achievement) <> '' and char_length(achievement) <= 1000),
  work_examples text not null check (btrim(work_examples) <> '' and char_length(work_examples) <= 1000),
  proposal text not null check (btrim(proposal) <> ''),
  availability text not null check (btrim(availability) <> ''),
  collaborators text,
  updates boolean not null default false,
  additional text,
  status text not null default 'submitted' check (status in ('submitted','in_review','accepted','rejected','withdrawn')),
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint other_location_required check (location <> 'other' or coalesce(btrim(location_other), '') <> ''),
  constraint other_referral_required check (not ('other' = any(referral)) or coalesce(btrim(referral_other), '') <> '')
);
create index member_applications_email_idx on public.member_applications(email);
create index member_applications_review_idx on public.member_applications(status, submitted_at desc);

-- Enforce canonical email addresses even for administrative SQL writes.
create function public.normalize_submission_record() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.email := lower(btrim(new.email));
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end;
$$;
create trigger newsletter_normalize before insert or update on public.newsletter_subscriptions
for each row execute function public.normalize_submission_record();
create trigger application_normalize before insert or update on public.member_applications
for each row execute function public.normalize_submission_record();

create function public.request_newsletter_subscription(p_email text, p_source text default 'newsletter_form')
returns uuid language plpgsql security invoker set search_path = '' as $$
declare subscription_id uuid;
begin
  insert into public.newsletter_subscriptions as existing (email, signup_source)
  values (lower(btrim(p_email)), p_source)
  on conflict (email) do update set
    status = case when existing.status = 'unsubscribed' then 'pending' else existing.status end,
    signup_source = case when existing.status = 'unsubscribed' then excluded.signup_source else existing.signup_source end,
    opted_in_at = case when existing.status = 'unsubscribed' then excluded.opted_in_at else existing.opted_in_at end,
    confirmed_at = case when existing.status = 'unsubscribed' then null else existing.confirmed_at end,
    unsubscribed_at = case when existing.status = 'unsubscribed' then null else existing.unsubscribed_at end
  returning id into subscription_id;
  return subscription_id;
end;
$$;

create function public.submit_member_application(p_submission_id uuid, p_application jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  candidate public.member_applications;
  existing public.member_applications;
  normalized jsonb;
  inserted_id uuid;
  field record;
begin
  if p_submission_id is null or p_application is null or jsonb_typeof(p_application) <> 'object' then
    raise exception 'A submission UUID and application object are required' using errcode = '22023';
  end if;
  -- Reject server-managed fields and malformed types rather than silently discarding them.
  normalized := p_application;
  for field in select key, value from jsonb_each(p_application) loop
    if field.key = 'referral' then
      if jsonb_typeof(field.value) <> 'array' then
        raise exception 'Referral must be an array' using errcode = '22023';
      end if;
      if exists(select 1 from jsonb_array_elements(field.value) e where jsonb_typeof(e) <> 'string') then
        raise exception 'Referral values must be strings' using errcode = '22023';
      end if;
    elsif field.key = 'updates' then
      if jsonb_typeof(field.value) <> 'boolean' then
        raise exception 'Updates must be a boolean' using errcode = '22023';
      end if;
    elsif field.key = any(array['full_name','email','phone','linkedin','location','location_other','referral_other','referral_context','achievement','work_examples','proposal','availability','collaborators','additional']) then
      if jsonb_typeof(field.value) not in ('string','null') then
        raise exception 'Application text fields must be strings' using errcode = '22023';
      end if;
      normalized := jsonb_set(normalized, array[field.key], coalesce(to_jsonb(nullif(btrim(field.value #>> '{}'), '')), 'null'::jsonb));
    else
      raise exception 'Unknown application field: %', field.key using errcode = '22023';
    end if;
  end loop;
  normalized := normalized || jsonb_build_object('id', p_submission_id, 'email', lower(normalized->>'email'), 'updates', coalesce(normalized->'updates', 'false'::jsonb));
  candidate := jsonb_populate_record(null::public.member_applications, normalized);
  insert into public.member_applications (
    id, full_name, email, phone, linkedin, location, location_other, referral, referral_other, referral_context,
    achievement, work_examples, proposal, availability, collaborators, updates, additional
  ) values (
    candidate.id, candidate.full_name, candidate.email, candidate.phone, candidate.linkedin, candidate.location,
    candidate.location_other, candidate.referral, candidate.referral_other, candidate.referral_context,
    candidate.achievement, candidate.work_examples, candidate.proposal, candidate.availability,
    candidate.collaborators, candidate.updates, candidate.additional
  ) on conflict (id) do nothing returning id into inserted_id;
  if inserted_id is null then
    select * into existing from public.member_applications where id = p_submission_id for update;
    if (to_jsonb(existing) - array['status','submitted_at','updated_at']) is distinct from
       (to_jsonb(candidate) - array['status','submitted_at','updated_at']) then
      raise exception 'Submission UUID already used with different answers' using errcode = '22023';
    end if;
    return existing.id;
  end if;
  if candidate.updates then
    perform public.request_newsletter_subscription(candidate.email, 'member_application');
  end if;
  return inserted_id;
end;
$$;

alter table public.newsletter_subscriptions enable row level security;
alter table public.member_applications enable row level security;
revoke all on public.newsletter_subscriptions, public.member_applications from public, anon, authenticated;
grant select, insert, update, delete on public.newsletter_subscriptions, public.member_applications to service_role;
revoke all on function public.normalize_submission_record() from public, anon, authenticated;
revoke all on function public.request_newsletter_subscription(text,text) from public, anon, authenticated;
revoke all on function public.submit_member_application(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.normalize_submission_record() to service_role;
grant execute on function public.request_newsletter_subscription(text,text) to service_role;
grant execute on function public.submit_member_application(uuid,jsonb) to service_role;
commit;
