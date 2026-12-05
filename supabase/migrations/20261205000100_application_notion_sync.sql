begin;
-- Tracks which confirmed applications have been copied to the team's Notion database.
-- Kept apart from member_applications so submission idempotency checks stay unchanged.
create table public.application_notion_pages (
  application_id uuid primary key references public.member_applications(id) on delete cascade,
  notion_page_id text not null check (notion_page_id ~ '^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$'),
  synced_at timestamptz not null default now()
);
alter table public.application_notion_pages enable row level security;
revoke all on public.application_notion_pages from public, anon, authenticated;
grant select, insert, update, delete on public.application_notion_pages to service_role;

-- Oldest confirmed applications that are not in Notion yet.
create function public.pending_notion_applications(p_limit integer default 10)
returns setof public.member_applications language sql stable security invoker set search_path = '' as $$
  select a.* from public.member_applications a
  where a.email_verified_at is not null
    and a.status <> 'withdrawn'
    and not exists (select 1 from public.application_notion_pages p where p.application_id = a.id)
  order by a.submitted_at
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;

-- Records the Notion page once. Returns false when the application was already recorded.
create function public.mark_application_notion_synced(p_application_id uuid, p_notion_page_id text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare inserted uuid;
begin
  insert into public.application_notion_pages(application_id, notion_page_id)
  values (p_application_id, lower(p_notion_page_id))
  on conflict (application_id) do nothing
  returning application_id into inserted;
  return inserted is not null;
end;
$$;

revoke all on function public.pending_notion_applications(integer) from public, anon, authenticated;
revoke all on function public.mark_application_notion_synced(uuid, text) from public, anon, authenticated;
grant execute on function public.pending_notion_applications(integer) to service_role;
grant execute on function public.mark_application_notion_synced(uuid, text) to service_role;
commit;
