begin;
create function public.reissue_application_email_token(p_previous_hash text, p_token_hash text)
returns text language plpgsql security invoker set search_path = '' as $$
declare previous public.application_email_tokens; app public.member_applications;
begin
  select * into previous from public.application_email_tokens where token_hash=p_previous_hash;
  if not found then return null; end if;
  select * into app from public.member_applications where id=previous.application_id for update;
  if app.email <> previous.email then return null; end if;
  return public.issue_application_email_token(app.id,p_token_hash);
end;
$$;
revoke all on function public.reissue_application_email_token(text,text) from public,anon,authenticated;
grant execute on function public.reissue_application_email_token(text,text) to service_role;
commit;
