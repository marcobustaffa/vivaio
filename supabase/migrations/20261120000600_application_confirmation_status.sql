begin;
-- Service-only status lookup. The HTTP layer requires a signed receipt or email token.
create function public.application_confirmation_status(p_application_id uuid default null, p_token_hash text default null)
returns boolean language sql security invoker set search_path = '' as $$
  select exists (
    select 1 from public.member_applications a
    where a.email_verified_at is not null and (
      (p_application_id is not null and p_token_hash is null and a.id=p_application_id) or
      (p_application_id is null and p_token_hash is not null and exists (
        select 1 from public.application_email_tokens t
        where t.application_id=a.id and t.token_hash=p_token_hash and t.email=a.email
      ))
    )
  );
$$;
revoke all on function public.application_confirmation_status(uuid,text) from public,anon,authenticated;
grant execute on function public.application_confirmation_status(uuid,text) to service_role;
commit;
