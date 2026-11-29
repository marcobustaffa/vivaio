begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

create function pg_temp.application() returns jsonb language sql as $$
select '{"full_name":" Test Person ","email":" Applicant@EXAMPLE.COM ","phone":"+39 0123","linkedin":"https://linkedin.com/in/example","location":"padova","referral":["event"],"achievement":"An achievement","work_examples":"Some work","proposal":"An idea","availability":"Part time"}'::jsonb;
$$;

set local role service_role;
select lives_ok($$select public.request_newsletter_subscription(' Reader@EXAMPLE.COM ')$$, 'backend can create a signup');
select is((select status from public.newsletter_subscriptions where email='reader@example.com'), 'subscribed', 'signup is immediately subscribed');
select is((select signup_source from public.newsletter_subscriptions where email='reader@example.com'), 'newsletter_form', 'newsletter source recorded');
select ok((select opted_in_at is not null and subscribed_at is not null from public.newsletter_subscriptions where email='reader@example.com'), 'signup has opt-in and activation timestamps');
select lives_ok($$select public.request_newsletter_subscription('READER@example.com')$$, 'repeated signup succeeds');
select is((select count(*)::integer from public.newsletter_subscriptions where email='reader@example.com'), 1, 'normalized email deduplicates');

select public.request_newsletter_subscription('reader@example.com');
select is((select status from public.newsletter_subscriptions where email='reader@example.com'), 'subscribed', 'duplicate signup preserves active subscription');
update public.newsletter_subscriptions set status='unsubscribed', unsubscribed_at=now() where email='reader@example.com';
select public.request_newsletter_subscription('reader@example.com','member_application');
select ok((select status='subscribed' and subscribed_at is not null and unsubscribed_at is null and signup_source='member_application' from public.newsletter_subscriptions where email='reader@example.com'), 'fresh opt-in immediately resubscribes after unsubscribe');
select throws_ok($$update public.newsletter_subscriptions set status='pending' where email='reader@example.com'$$, '23514', null, 'pending confirmation state is no longer accepted');
select throws_ok($$select public.request_newsletter_subscription('not an email')$$, '23514', null, 'invalid email rejected');
select throws_ok($$select public.request_newsletter_subscription('ok@example.com','unknown')$$, '23514', null, 'unknown signup source rejected');
select throws_ok($$update public.newsletter_subscriptions set subscribed_at=null where email='reader@example.com'$$, '23514', null, 'activation timestamp required');

select lives_ok($$select public.submit_member_application('00000000-0000-4000-8000-000000000001',pg_temp.application())$$, 'backend saves a valid application');
select is((select full_name from public.member_applications where id='00000000-0000-4000-8000-000000000001' limit 1), 'Test Person', 'answers are trimmed');
select is((select email from public.member_applications where id='00000000-0000-4000-8000-000000000001' limit 1), 'applicant@example.com', 'application email normalized');
select is((select status from public.member_applications where id='00000000-0000-4000-8000-000000000001' limit 1), 'submitted', 'default review state is submitted');
select ok((select collaborators is null and additional is null and updates=false from public.member_applications where id='00000000-0000-4000-8000-000000000001' limit 1), 'optional fields default to null and opt-in to false');
select is((select count(*)::integer from public.newsletter_subscriptions where email='applicant@example.com'), 0, 'unchecked application does not subscribe');
select lives_ok($$select public.submit_member_application('00000000-0000-4000-8000-000000000001',pg_temp.application())$$, 'identical retry succeeds');
select is((select count(*)::integer from public.member_applications where id in ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003')), 1, 'retry does not duplicate application');
select throws_ok($$select public.submit_member_application('00000000-0000-4000-8000-000000000001',pg_temp.application() || '{"proposal":"changed"}')$$, '22023', null, 'changed payload cannot reuse submission UUID');
select lives_ok($$select public.submit_member_application('00000000-0000-4000-8000-000000000002',pg_temp.application() || '{"updates":true,"collaborators":"  "}')$$, 'same email can submit another application');
select is((select count(*)::integer from public.member_applications where id in ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003')), 2, 'reapplication retains history');
select ok((select status='subscribed' and signup_source='member_application' from public.newsletter_subscriptions where email='applicant@example.com'), 'opted-in application immediately subscribes');
select is((select collaborators from public.member_applications where id='00000000-0000-4000-8000-000000000002'), null, 'blank optional text becomes null');
update public.newsletter_subscriptions set status='unsubscribed',unsubscribed_at=now() where email='applicant@example.com';
select public.submit_member_application('00000000-0000-4000-8000-000000000002',pg_temp.application() || '{"updates":true,"collaborators":"  "}');
select is((select status from public.newsletter_subscriptions where email='applicant@example.com'), 'unsubscribed', 'retry cannot undo later unsubscribe');
select public.submit_member_application('00000000-0000-4000-8000-000000000003',pg_temp.application());
select is((select status from public.newsletter_subscriptions where email='applicant@example.com'), 'unsubscribed', 'unchecked reapplication leaves subscription untouched');

select throws_ok($$select public.submit_member_application(gen_random_uuid(),pg_temp.application()-'full_name')$$,'23502',null,'required answer enforced');
select throws_ok($$select public.submit_member_application(gen_random_uuid(),pg_temp.application()||'{"proposal":"  "}')$$,'23502',null,'whitespace-only required answer rejected');
select throws_ok($$select public.submit_member_application(gen_random_uuid(),pg_temp.application()||'{"location":"other"}')$$,'23514',null,'other location requires details');
select lives_ok($$select public.submit_member_application(gen_random_uuid(),pg_temp.application()||'{"location":"other","location_other":"Rome, Italy"}')$$,'other location with details accepted');
select throws_ok($$select public.submit_member_application(gen_random_uuid(),pg_temp.application()||'{"location":"unknown"}')$$,'23514',null,'unknown location rejected');
select throws_ok($$select public.submit_member_application(gen_random_uuid(),pg_temp.application()||'{"referral":["other"]}')$$,'23514',null,'other referral requires details');
select lives_ok($$select public.submit_member_application(gen_random_uuid(),pg_temp.application()||'{"referral":["other","social"],"referral_other":"A poster"}')$$,'multiple referrals with details accepted');
select throws_ok($$select public.submit_member_application(gen_random_uuid(),pg_temp.application()||'{"referral":[]}')$$,'23514',null,'at least one referral required');
select throws_ok($$select public.submit_member_application(gen_random_uuid(),pg_temp.application()||'{"referral":["invalid"]}')$$,'23514',null,'unknown referral rejected');
select throws_ok($$select public.submit_member_application(gen_random_uuid(),pg_temp.application()||'{"referral":[null]}')$$,'22023',null,'null referral rejected');
select throws_ok($$select public.submit_member_application(gen_random_uuid(),pg_temp.application()||'{"updates":"true"}')$$,'22023',null,'opt-in must be boolean');
select throws_ok($$select public.submit_member_application(gen_random_uuid(),pg_temp.application()||'{"status":"accepted"}')$$,'22023',null,'submitter cannot set review status');
select throws_ok($$select public.submit_member_application(gen_random_uuid(),pg_temp.application()||jsonb_build_object('achievement',repeat('a',1001)))$$,'23514',null,'achievement length enforced');
select throws_ok($$select public.submit_member_application(gen_random_uuid(),pg_temp.application()||jsonb_build_object('work_examples',repeat('a',1001)))$$,'23514',null,'work length enforced');
select throws_ok($$select public.submit_member_application(gen_random_uuid(),pg_temp.application()||'{"linkedin":"javascript:alert(1)"}')$$,'23514',null,'invalid profile URL rejected');
update public.member_applications set email_verified_at=now() where id in ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003');
select lives_ok($$update public.member_applications set status='in_review' where id in ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003')$$,'review status can change');
select lives_ok($$update public.member_applications set status='accepted' where id in ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003')$$,'accepted status supported');
select lives_ok($$update public.member_applications set status='rejected' where id in ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003')$$,'rejected status supported');
select lives_ok($$update public.member_applications set status='withdrawn' where id in ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003')$$,'withdrawn status supported');
select throws_ok($$update public.member_applications set status='invalid' where id in ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003')$$,'23514',null,'unknown review status rejected');
select lives_ok($$select public.submit_member_application('00000000-0000-4000-8000-000000000001',pg_temp.application())$$, 'retry after review remains idempotent');
select is((select status from public.member_applications where id='00000000-0000-4000-8000-000000000001'),'withdrawn','retry preserves review state');
reset role;

-- Inject a failure after the application insert to prove both writes roll back together.
create function pg_temp.fail_signup() returns trigger language plpgsql as $$begin raise exception 'Injected subscription failure'; end;$$;
create trigger test_failure before insert on public.newsletter_subscriptions for each row execute function pg_temp.fail_signup();
select throws_ok($$select public.submit_member_application('00000000-0000-4000-8000-000000000099',pg_temp.application()||'{"updates":true}')$$,'P0001','Injected subscription failure','newsletter error propagates');
select is((select count(*)::integer from public.member_applications where id='00000000-0000-4000-8000-000000000099'),0,'newsletter failure rolls back application');
drop trigger test_failure on public.newsletter_subscriptions;

select ok((select bool_and(relrowsecurity) from pg_class where oid in ('public.newsletter_subscriptions'::regclass,'public.member_applications'::regclass)), 'both tables enable RLS');
set local role anon;
select throws_ok('select * from public.newsletter_subscriptions','42501',null,'anonymous cannot read subscribers');
select throws_ok('select * from public.member_applications','42501',null,'anonymous cannot read applications');
select throws_ok($$insert into public.newsletter_subscriptions(email,signup_source) values('intruder@example.com','newsletter_form')$$,'42501',null,'anonymous cannot insert');
select throws_ok('update public.member_applications set status=''accepted''','42501',null,'anonymous cannot update');
select throws_ok('delete from public.newsletter_subscriptions','42501',null,'anonymous cannot delete');
select throws_ok($$select public.request_newsletter_subscription('intruder@example.com')$$,'42501',null,'anonymous cannot execute signup function');
select throws_ok($$select public.submit_member_application(gen_random_uuid(),'{}')$$,'42501',null,'anonymous cannot execute application function');
reset role;
set local role authenticated;
select throws_ok('select * from public.member_applications','42501',null,'authenticated visitor cannot read applications');
select throws_ok('select * from public.newsletter_subscriptions','42501',null,'authenticated visitor cannot read subscribers');
select throws_ok('insert into public.member_applications(full_name) values(''Intruder'')','42501',null,'authenticated visitor cannot insert');
select throws_ok('update public.newsletter_subscriptions set status=''unsubscribed''','42501',null,'authenticated visitor cannot update');
select throws_ok('delete from public.member_applications','42501',null,'authenticated visitor cannot delete');
select throws_ok($$select public.request_newsletter_subscription('intruder@example.com')$$,'42501',null,'authenticated visitor cannot execute signup function');
select throws_ok($$select public.submit_member_application(gen_random_uuid(),'{}')$$,'42501',null,'authenticated visitor cannot execute application function');
reset role;
select * from finish();
rollback;
