begin;
alter table public.member_applications add column email_verified_at timestamptz;
alter table public.member_applications add column reviewed_at timestamptz;
alter table public.member_applications add constraint review_requires_verified_email
  check (status not in ('in_review','accepted') or email_verified_at is not null);

create function public.guard_application_review() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if lower(btrim(new.email)) is distinct from old.email then
    new.email_verified_at := null;
  end if;
  if new.status is distinct from old.status and new.status in ('in_review','accepted','rejected') then
    new.reviewed_at := now();
  end if;
  return new;
end;
$$;
create trigger application_review_guard before update on public.member_applications
for each row execute function public.guard_application_review();

create table public.application_email_tokens (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  application_id uuid not null references public.member_applications(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  sent_at timestamptz,
  consumed_at timestamptz,
  check (expires_at > created_at)
);
create index application_email_tokens_application_idx on public.application_email_tokens(application_id);
alter table public.application_email_tokens enable row level security;
revoke all on public.application_email_tokens from public, anon, authenticated;
grant select, insert, update, delete on public.application_email_tokens to service_role;

-- Serialize issuance/verification on the application row. Never return answers publicly.
create function public.issue_application_email_token(p_application_id uuid, p_token_hash text)
returns text language plpgsql security invoker set search_path = '' as $$
declare app public.member_applications;
begin
  select * into app from public.member_applications where id=p_application_id for update;
  if not found then raise exception 'Application not found' using errcode='22023'; end if;
  if app.email_verified_at is not null or app.status in ('rejected','withdrawn') then return null; end if;
  if exists(select 1 from public.application_email_tokens where application_id=app.id and email=app.email and sent_at > now()-interval '1 minute' and expires_at > now() and consumed_at is null) then
    return null;
  end if;
  insert into public.application_email_tokens(token_hash,application_id,email) values(p_token_hash,app.id,app.email);
  return app.email;
end;
$$;

create function public.confirm_application_email(p_token_hash text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare app_id uuid; app public.member_applications; token public.application_email_tokens;
begin
  select application_id into app_id from public.application_email_tokens where token_hash=p_token_hash;
  if not found then return false; end if;
  select * into app from public.member_applications where id=app_id for update;
  select * into token from public.application_email_tokens where token_hash=p_token_hash for update;
  if app.email_verified_at is not null or app.status in ('rejected','withdrawn') or token.consumed_at is not null or token.expires_at <= now() or token.email <> app.email then
    return false;
  end if;
  update public.member_applications set email_verified_at=now() where id=app_id;
  update public.application_email_tokens set consumed_at=now() where application_id=app_id and consumed_at is null;
  return true;
end;
$$;

revoke all on function public.guard_application_review() from public,anon,authenticated;
revoke all on function public.issue_application_email_token(uuid,text) from public,anon,authenticated;
revoke all on function public.confirm_application_email(text) from public,anon,authenticated;
grant execute on function public.guard_application_review() to service_role;
grant execute on function public.issue_application_email_token(uuid,text) to service_role;
grant execute on function public.confirm_application_email(text) to service_role;

create or replace function public.submit_member_application(p_submission_id uuid, p_application jsonb)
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
    if (to_jsonb(existing) - array['status','submitted_at','updated_at','email_verified_at','reviewed_at']) is distinct from
       (to_jsonb(candidate) - array['status','submitted_at','updated_at','email_verified_at','reviewed_at']) then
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

create function public.mark_application_email_sent(p_token_hash text) returns void
language sql security invoker set search_path = '' as $$
  update public.application_email_tokens set sent_at=now() where token_hash=p_token_hash;
$$;
revoke all on function public.mark_application_email_sent(text) from public,anon,authenticated;
grant execute on function public.mark_application_email_sent(text) to service_role;
commit;
