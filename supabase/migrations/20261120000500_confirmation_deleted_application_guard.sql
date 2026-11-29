begin;
create or replace function public.confirm_application_email(p_token_hash text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare app_id uuid; app public.member_applications; token public.application_email_tokens;
begin
  select application_id into app_id from public.application_email_tokens where token_hash=p_token_hash;
  if not found then return false; end if;
  select * into app from public.member_applications where id=app_id for update;
  if not found then return false; end if;
  select * into token from public.application_email_tokens where token_hash=p_token_hash for update;
  if not found then return false; end if;
  if app.email_verified_at is not null or app.status in ('rejected','withdrawn') or token.consumed_at is not null or token.expires_at <= now() or token.email <> app.email then
    return false;
  end if;
  update public.member_applications set email_verified_at=now() where id=app_id;
  update public.application_email_tokens set consumed_at=now() where application_id=app_id and consumed_at is null;
  return true;
end;
$$;

commit;
