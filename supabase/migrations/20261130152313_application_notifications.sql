begin;
alter table public.member_applications add column staff_notified_at timestamptz;
alter table public.member_applications add column outcome_notified_at timestamptz;
comment on column public.member_applications.staff_notified_at is
  'Time staff were emailed about the confirmed application; migration time for earlier confirmations.';
comment on column public.member_applications.outcome_notified_at is
  'Time the single accepted/rejected email was accepted for delivery; migration time for earlier decisions.';

-- Never email about applications confirmed or decided before notifications existed.
update public.member_applications set staff_notified_at = now() where email_verified_at is not null;
update public.member_applications set outcome_notified_at = now() where status in ('accepted','rejected');

-- Outcomes wait 10 minutes after the latest decision so dashboard mistakes can be undone.
-- Outcomes go only to verified addresses; an unverified rejection is never emailed.
create function public.pending_application_notifications(p_limit integer default 10)
returns table (
  kind text, application_id uuid, full_name text, email text, location text, location_other text,
  status text, submitted_at timestamptz, email_verified_at timestamptz
) language sql stable security invoker set search_path = '' as $$
  (select 'staff', a.id, a.full_name, a.email, a.location, a.location_other, a.status, a.submitted_at, a.email_verified_at
   from public.member_applications a
   where a.email_verified_at is not null and a.staff_notified_at is null
   order by a.email_verified_at limit p_limit)
  union all
  (select 'outcome', a.id, a.full_name, a.email, a.location, a.location_other, a.status, a.submitted_at, a.email_verified_at
   from public.member_applications a
   where a.status in ('accepted','rejected') and a.email_verified_at is not null and a.outcome_notified_at is null
     and a.reviewed_at <= now() - interval '10 minutes'
   order by a.reviewed_at limit p_limit);
$$;

create function public.mark_application_notified(p_application_id uuid, p_kind text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if p_kind = 'staff' then
    update public.member_applications set staff_notified_at = now()
    where id = p_application_id and staff_notified_at is null;
  elsif p_kind = 'outcome' then
    update public.member_applications set outcome_notified_at = now()
    where id = p_application_id and outcome_notified_at is null;
  else
    raise exception 'Unknown notification kind' using errcode = '22023';
  end if;
  return found;
end;
$$;

revoke all on function public.pending_application_notifications(integer) from public,anon,authenticated;
revoke all on function public.mark_application_notified(uuid,text) from public,anon,authenticated;
grant execute on function public.pending_application_notifications(integer) to service_role;
grant execute on function public.mark_application_notified(uuid,text) to service_role;

-- Notification timestamps are server-managed, so identical retries must ignore them.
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
    if (to_jsonb(existing) - array['status','submitted_at','updated_at','email_verified_at','reviewed_at','staff_notified_at','outcome_notified_at']) is distinct from
       (to_jsonb(candidate) - array['status','submitted_at','updated_at','email_verified_at','reviewed_at','staff_notified_at','outcome_notified_at']) then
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
commit;
