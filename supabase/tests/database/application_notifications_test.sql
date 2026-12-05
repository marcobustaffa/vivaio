begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();
create function pg_temp.app(p_email text) returns jsonb language sql as $$
select jsonb_build_object('full_name','Example Applicant','email',p_email,'phone','+390000','linkedin','https://linkedin.com/in/example','location','padova','referral',array['event'],'achievement','Example','work_examples','Example','proposal','Example','availability','Example');
$$;
create function pg_temp.pending(p_kind text) returns setof uuid language sql as $$
select application_id from public.pending_application_notifications(100) where kind=p_kind and application_id::text like '20000000-%';
$$;
set local role service_role;
select public.submit_member_application('20000000-0000-4000-8000-000000000001',pg_temp.app('unconfirmed@example.com'));
select public.submit_member_application('20000000-0000-4000-8000-000000000002',pg_temp.app('confirmed@example.com'));
select public.submit_member_application('20000000-0000-4000-8000-000000000003',pg_temp.app('accepted@example.com'));
select public.submit_member_application('20000000-0000-4000-8000-000000000004',pg_temp.app('rejected@example.com'));
select public.submit_member_application('20000000-0000-4000-8000-000000000005',pg_temp.app('unverified-rejected@example.com'));
update public.member_applications set email_verified_at=now() where id in ('20000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000004');
update public.member_applications set status='accepted' where id='20000000-0000-4000-8000-000000000003';
update public.member_applications set status='rejected' where id in ('20000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000005');
update public.member_applications set reviewed_at=now()-interval '11 minutes' where id in ('20000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000005');

select set_eq($$select pg_temp.pending('staff')$$,array['20000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000004']::uuid[],'staff queue holds exactly the confirmed applications');
select set_eq($$select pg_temp.pending('outcome')$$,array['20000000-0000-4000-8000-000000000004']::uuid[],'outcome queue holds verified decisions older than 10 minutes');
select is((select email from public.pending_application_notifications(100) where kind='outcome' and application_id='20000000-0000-4000-8000-000000000004'),'rejected@example.com','outcome row carries the applicant email');
select is((select status from public.pending_application_notifications(100) where kind='outcome' and application_id='20000000-0000-4000-8000-000000000004'),'rejected','outcome row carries the decision');

update public.member_applications set reviewed_at=now()-interval '9 minutes' where id='20000000-0000-4000-8000-000000000003';
select is((select count(*)::integer from pg_temp.pending('outcome') p where p='20000000-0000-4000-8000-000000000003'),0,'decision inside the undo window is not sent');
update public.member_applications set reviewed_at=now()-interval '10 minutes' where id='20000000-0000-4000-8000-000000000003';
select is((select count(*)::integer from pg_temp.pending('outcome') p where p='20000000-0000-4000-8000-000000000003'),1,'decision becomes due after 10 minutes');
update public.member_applications set status='in_review' where id='20000000-0000-4000-8000-000000000003';
update public.member_applications set reviewed_at=now()-interval '1 hour' where id='20000000-0000-4000-8000-000000000003';
select is((select count(*)::integer from pg_temp.pending('outcome') p where p='20000000-0000-4000-8000-000000000003'),0,'undone decision is not sent');
update public.member_applications set status='accepted' where id='20000000-0000-4000-8000-000000000003';
select is((select count(*)::integer from pg_temp.pending('outcome') p where p='20000000-0000-4000-8000-000000000003'),0,'a new decision restarts the undo window');

select is(public.mark_application_notified('20000000-0000-4000-8000-000000000002','staff'),true,'staff notification can be marked sent');
select is(public.mark_application_notified('20000000-0000-4000-8000-000000000002','staff'),false,'marking twice changes nothing');
select ok((select staff_notified_at is not null and outcome_notified_at is null from public.member_applications where id='20000000-0000-4000-8000-000000000002'),'marking records only the requested notification');
select is((select count(*)::integer from pg_temp.pending('staff') p where p='20000000-0000-4000-8000-000000000002'),0,'notified staff row leaves the queue');
select lives_ok($$select public.submit_member_application('20000000-0000-4000-8000-000000000002',pg_temp.app('confirmed@example.com'))$$,'identical retry still succeeds after notification');

select is(public.mark_application_notified('20000000-0000-4000-8000-000000000004','outcome'),true,'outcome notification can be marked sent');
select ok((select status='rejected' and reviewed_at=now()-interval '11 minutes' from public.member_applications where id='20000000-0000-4000-8000-000000000004'),'marking keeps status and decision time');
update public.member_applications set status='accepted' where id='20000000-0000-4000-8000-000000000004';
update public.member_applications set reviewed_at=now()-interval '1 hour' where id='20000000-0000-4000-8000-000000000004';
select is((select count(*)::integer from pg_temp.pending('outcome') p where p='20000000-0000-4000-8000-000000000004'),0,'only one outcome email is ever sent');
select throws_ok($$select public.mark_application_notified('20000000-0000-4000-8000-000000000004','other')$$,'22023',null,'unknown notification kind rejected');
reset role;

set local role anon;
select throws_ok($$select * from public.pending_application_notifications()$$,'42501',null,'anonymous cannot list pending notifications');
select throws_ok($$select public.mark_application_notified(gen_random_uuid(),'staff')$$,'42501',null,'anonymous cannot mark notifications');
reset role;
set local role authenticated;
select throws_ok($$select * from public.pending_application_notifications()$$,'42501',null,'ordinary users cannot list pending notifications');
select throws_ok($$select public.mark_application_notified(gen_random_uuid(),'staff')$$,'42501',null,'ordinary users cannot mark notifications');
reset role;
select * from finish();
rollback;
