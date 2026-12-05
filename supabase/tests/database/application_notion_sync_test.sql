begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

create function pg_temp.app(p_email text) returns jsonb language sql as $$
select jsonb_build_object('full_name','Notion Person','email',p_email,'phone','+39 0123','linkedin','https://linkedin.com/in/example','location','padova','referral',jsonb_build_array('event'),'achievement','An achievement','work_examples','Some work','proposal','An idea','availability','Yes');
$$;

set local role service_role;
select public.submit_member_application('20000000-0000-4000-8000-000000000001', pg_temp.app('first@example.com'));
select public.submit_member_application('20000000-0000-4000-8000-000000000002', pg_temp.app('second@example.com'));
select public.submit_member_application('20000000-0000-4000-8000-000000000003', pg_temp.app('unconfirmed@example.com'));
select public.submit_member_application('20000000-0000-4000-8000-000000000004', pg_temp.app('withdrawn@example.com'));
update public.member_applications set submitted_at = now() - interval '2 hours', email_verified_at = now() where id = '20000000-0000-4000-8000-000000000001';
update public.member_applications set submitted_at = now() - interval '1 hour', email_verified_at = now() where id = '20000000-0000-4000-8000-000000000002';
update public.member_applications set email_verified_at = now(), status = 'withdrawn' where id = '20000000-0000-4000-8000-000000000004';

select is(
  (select array_agg(id order by submitted_at) from public.pending_notion_applications(10) where id::text like '20000000-%'),
  array['20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002']::uuid[],
  'only confirmed, active applications are pending, oldest first'
);
select is((select count(*)::integer from public.pending_notion_applications(1)), 1, 'limit is respected');
select is(public.mark_application_notion_synced('20000000-0000-4000-8000-000000000001', '42D1140A-76F9-8185-BC5E-FF9882AD3891'), true, 'first sync is recorded');
select is((select notion_page_id from public.application_notion_pages where application_id = '20000000-0000-4000-8000-000000000001'), '42d1140a-76f9-8185-bc5e-ff9882ad3891', 'page id is normalized');
select is(public.mark_application_notion_synced('20000000-0000-4000-8000-000000000001', '42d1140a76f98185bc5eff9882ad3892'), false, 'second sync is ignored');
select ok(not exists(select 1 from public.pending_notion_applications(50) where id = '20000000-0000-4000-8000-000000000001'), 'synced application is no longer pending');
select throws_ok($$select public.mark_application_notion_synced('20000000-0000-4000-8000-000000000002', 'not-a-page')$$, '23514', null, 'malformed page id rejected');
select lives_ok($$select public.submit_member_application('20000000-0000-4000-8000-000000000001', pg_temp.app('first@example.com'))$$, 'resubmitting a synced application stays idempotent');
reset role;

select ok((select relrowsecurity from pg_class where oid = 'public.application_notion_pages'::regclass), 'sync table has RLS');
set local role anon;
select throws_ok('select * from public.application_notion_pages', '42501', null, 'anonymous cannot read sync state');
select throws_ok('select * from public.pending_notion_applications(10)', '42501', null, 'anonymous cannot list pending applications');
select throws_ok($$select public.mark_application_notion_synced(gen_random_uuid(), '42d1140a76f98185bc5eff9882ad3891')$$, '42501', null, 'anonymous cannot mark syncs');
reset role;
set local role authenticated;
select throws_ok('select * from public.pending_notion_applications(10)', '42501', null, 'ordinary users cannot list pending applications');
reset role;
select * from finish();
rollback;
