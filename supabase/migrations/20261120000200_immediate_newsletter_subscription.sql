begin;

-- Subscription activation is immediate; this timestamp does not verify ownership.
alter table public.newsletter_subscriptions rename column confirmed_at to subscribed_at;
alter table public.newsletter_subscriptions drop constraint subscription_timestamps;
alter table public.newsletter_subscriptions drop constraint newsletter_subscriptions_status_check;
alter table public.newsletter_subscriptions alter column status set default 'subscribed';
alter table public.newsletter_subscriptions alter column subscribed_at set default now();

update public.newsletter_subscriptions
set status = 'subscribed', subscribed_at = opted_in_at
where status = 'pending';

alter table public.newsletter_subscriptions
  add constraint newsletter_subscriptions_status_check check (status in ('subscribed', 'unsubscribed')),
  add constraint subscription_timestamps check (
    (status = 'subscribed' and subscribed_at is not null and unsubscribed_at is null) or
    (status = 'unsubscribed' and unsubscribed_at is not null)
  );

create or replace function public.request_newsletter_subscription(p_email text, p_source text default 'newsletter_form')
returns uuid language plpgsql security invoker set search_path = '' as $$
declare subscription_id uuid;
begin
  insert into public.newsletter_subscriptions as existing (email, signup_source)
  values (lower(btrim(p_email)), p_source)
  on conflict (email) do update set
    status = 'subscribed',
    signup_source = case when existing.status = 'unsubscribed' then excluded.signup_source else existing.signup_source end,
    opted_in_at = case when existing.status = 'unsubscribed' then excluded.opted_in_at else existing.opted_in_at end,
    subscribed_at = case when existing.status = 'unsubscribed' then excluded.subscribed_at else existing.subscribed_at end,
    unsubscribed_at = null
  returning id into subscription_id;
  return subscription_id;
end;
$$;

comment on column public.newsletter_subscriptions.subscribed_at is
  'Time the subscription became active, not email ownership verification.';
commit;
