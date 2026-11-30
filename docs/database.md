# Vivaio local database

The database runs in local Supabase (PostgreSQL 17) through Docker. SQL files in
`supabase/migrations/` are the schema source of truth. The schema is also deployed to the Vivaio production project. The local newsletter form now writes to this database through the local
web server. Membership applications are also connected locally and require email
verification followed by staff approval.

## Start and maintain it

Requirements: Docker running, Node.js with npm, and Python 3 for the rebuild test.

```sh
npm ci
npm run db:start
npm run db:migrate
npm run db:test
npm run db:test:rebuild
```

- Studio: http://127.0.0.1:55423
- Local API: http://127.0.0.1:55421
- Local Postgres: port 55422
- `npm run db:stop` stops the stack while preserving local data.
- `npm run db:status` displays connection information and local keys. Treat the
  secret/service-role keys as backend credentials; do not copy them into HTML,
  browser JavaScript, or a `VITE_` environment variable.

The package manifest pins Supabase CLI 3.1.0. These commands target the local
stack by default; do not append `--remote` for local development. Migration up
applies only pending migrations, without resetting existing data. A previously
applied migration must not be edited: create a subsequent migration instead.

Normal startup does not seed records. The pgTAP suite uses synthetic data and
rolls back its transaction. The rebuild test creates a uniquely named disposable
database inside `supabase_db_vivaio`, reproduces the extension schema, applies
all migrations, runs all tests, and drops only that disposable database.
It never resets the development database.

## Tables

### `public.newsletter_subscriptions`

| Column                     | Meaning                                                 |
| -------------------------- | ------------------------------------------------------- |
| `id`                       | Generated UUID                                          |
| `email`                    | Trimmed lowercase email, unique                         |
| `status`                   | `subscribed` (default) or `unsubscribed`                |
| `signup_source`            | `newsletter_form` or `member_application`               |
| `opted_in_at`              | Initial opt-in, or latest re-opt-in after unsubscribing |
| `subscribed_at`            | Activation timestamp; not ownership verification        |
| `unsubscribed_at`          | Required for unsubscribed records                       |
| `created_at`, `updated_at` | Server timestamps                                       |

A valid signup is immediately registered as `subscribed`; no confirmation email or
later confirmation step is required. Only `subscribed` records should eventually
receive newsletter mail. Email delivery and public unsubscribe endpoints are
future work. Backend/admin updates can set `unsubscribed` with `unsubscribed_at`.

Repeated signup requests reuse the existing UUID and retain the original opt-in
source/time and activation timestamp. A fresh request for an unsubscribed address
immediately resubscribes it, records the new opt-in source/time and activation
time, and clears the unsubscribe timestamp. The follow-up migration also activates
previously pending records using their recorded opt-in timestamp; existing
unsubscribed records remain unsubscribed. Dots and `+suffix` in email addresses are
preserved; they are not treated as equivalent addresses.

### `public.member_applications`

Answers use the current HTML form's names, so the future backend can map them
directly. `referral` is an array (future JavaScript must use
`FormData.getAll('referral')`), and `updates` is a JSON boolean, not a string.

Required: `full_name`, `email`, `phone`, `linkedin`, `location`, `referral`,
`achievement`, `work_examples`, `proposal`, and `availability`.

Optional: `location_other`, `referral_other`, `referral_context`, `collaborators`,
`updates` (defaults to false), and `additional`. Other-location/referral answers
become mandatory when their corresponding choice is `other`.

`location` accepts `padova` or `other`. Referral choices are `member`, `team`,
`friend`, `social`, `blog`, `event`, and `other`. The two work answers allow up to
1,000 characters each. Phone numbers remain text; profile URLs must use HTTP(S).
Application functions trim text and convert empty optional answers to NULL.

`id` is the submission UUID. `submitted_at` and `updated_at` are server timestamps.
`status` defaults to `submitted` and accepts `in_review`, `accepted`, `rejected`,
or `withdrawn`. `email_verified_at` records email confirmation independently.
The database rejects `in_review` or `accepted` for an unverified email.
`reviewed_at` records the latest change to in-review/accepted/rejected.
`staff_notified_at` and `outcome_notified_at` record when the notification emails
below were accepted by Resend (see "Application notifications").
Change review status through Studio/administrative SQL; confirmation never approves
membership. Accepted applications represent approved members for this version. Each
application is independent; there is no email uniqueness constraint or mandatory
newsletter foreign key. Email and status/date indexes support review queries.

## Backend interfaces

Both functions are SECURITY INVOKER. Only the backend `service_role` and database
administrators can use them. Tables have RLS enabled and no browser policies;
`PUBLIC`, `anon`, and `authenticated` have no table privileges or function execute
privileges. The local newsletter endpoint validates requests and invokes the signup function
with backend credentials. The Netlify production endpoints and the local application endpoint
must apply equivalent validation and abuse controls. Do not expose a service key to
work around these restrictions.

```sql
select public.request_newsletter_subscription(
  p_email => 'reader@example.com',
  p_source => 'newsletter_form' -- default
);

select public.submit_member_application(
  p_submission_id => '00000000-0000-4000-8000-000000000001',
  p_application => '{
    "full_name": "Example Person",
    "email": "applicant@example.com",
    "phone": "+39 0000000000",
    "linkedin": "https://linkedin.com/in/example",
    "location": "padova",
    "referral": ["event"],
    "achievement": "Example achievement",
    "work_examples": "Example work",
    "proposal": "Example exploration",
    "availability": "Example availability",
    "updates": true
  }'::jsonb
);
```

Both return a UUID. The application function accepts only form fields, never
review status or timestamps or verification fields. Invalid JSON field types and unknown fields fail
with SQLSTATE `22023`; database constraints reject missing/invalid answers.

Generate a fresh submission UUID for a new application and retain it across
retries. Reusing it with identical normalized answers returns the original UUID
without changing review status or repeating subscription effects. Different
answers using that UUID fail with SQLSTATE `22023`. A new UUID always represents
a separate application, even for an existing email.

When `updates` is true, the function requests a newsletter subscription in the
same transaction. Both writes succeed together or both roll back. False leaves
any existing subscription untouched. Retrying an already stored opted-in
application never reactivates a subscription that was subsequently unsubscribed.
Use the standalone signup function for an explicit fresh opt-in.

## Local newsletter endpoint

Start local Supabase, then run `npm start` (or `python3 homepage/serve.py`).
The server discovers **local** connection details with `supabase status` once at
startup. Its service-role credential stays in server memory. If Supabase was not
running at startup, restart the website after bringing it up. Existing `VITE_`
variables and `.env.local` are not used by this backend.

For explicit backend configuration, set both process environment variables
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` before starting the server.
Partial configuration fails closed instead of falling back to another database.
Never put the service-role key in a browser variable or static asset. The server
does not read dotenv files; these must be process environment variables.

`POST /api/newsletter` accepts JSON `{ "email": "reader@example.com" }` and
returns `200 { "ok": true }` only after the RPC returns a persisted subscription
UUID. It fixes the source to `newsletter_form` and exposes neither the key nor
the subscriber UUID. Existing subscribers receive the same success response.
Emails are trimmed, lowercased, and validated (maximum 254 characters).

Failure responses contain an `error` message: `400` invalid input, `403` foreign
browser origin, `413` invalid/oversized body, `415` unsupported content type,
`429` too many attempts (with Retry-After), or `503` unavailable backend/database.
The endpoint accepts JSON bodies of at most 2 KiB, checks browser origins, and
limits this loopback development server to 20 signup attempts per minute.
It logs routes/statuses, not email addresses, credentials, or upstream error bodies.
This in-memory development limit is not a distributed production rate limiter.

The page prevents simultaneous submissions, shows progress, and clears the input
only after success. Errors leave the email available for retry. No confirmation
email is sent. The application form uses the separate verified-application flow below.

`npm run test:newsletter` tests the backend/HTTP boundary and browser script.
`npm run test:newsletter:integration` requires the running website and Supabase;
it verifies real insertion, source, immediate subscription, and deduplication,
then deletes only its uniquely generated synthetic email.

## Membership applications and staff approval

The local form at http://localhost:4173/apply/ submits to `POST /api/applications`:
`{ "submission_id": "UUID", "application": { ...formFields } }`.
The body limit is 64 KiB. The existing origin checks and local 20-attempt/minute
limit also apply to application and confirmation endpoints. A successful save
returns `{ "ok": true }` after the application is saved and a confirmation message
is accepted by local Mailpit, or a resend is skipped because the application is
already verified or was emailed within the last minute.

Emails are captured locally at http://127.0.0.1:55424. **They are not delivered to
real inboxes.** The local backend calls Mailpit's send API on that port; no SMTP
credentials are needed. Open a captured message and follow its link, then press
**Confirm email**. `APPLICATION_BASE_URL` may override the default local callback
base `http://localhost:4173`. Both database and confirmation URLs must be local
for this version; configuring a hosted database fails closed until a production
email provider and hosted backend are implemented.

Confirmation links contain a random 256-bit token in the URL fragment. Only its
SHA-256 hash is stored in the service-only, RLS-protected
`application_email_tokens` table. Tokens expire after 24 hours and work once.
The confirmation page removes the fragment from browser history and only sends
the token in a JSON POST after an explicit click; GET requests never verify an
email. Confirmation sets `email_verified_at`, consumes all remaining application
tokens, and leaves `status` as `submitted`. A token cannot verify a changed email,
a withdrawn/rejected application, or a deleted application.

`POST /api/applications/confirm` accepts `{ "token": "..." }`; invalid, expired,
or used links return 400. `POST /api/applications/resend-confirmation` accepts the
same contract and can request a replacement for an expired link without exposing
application details. A replacement goes only to the original, unchanged email.
The application form also offers **Resend confirmation email** after saving.
Resending is suppressed for 60 seconds after successful mail capture. Invalid or
already-verified references receive a generic success; no address is disclosed.

A submission UUID is reused across retries and resends with identical answers.
Changing answers creates a new submission UUID. Answers stay in the page on
failure; the form is temporarily disabled during a request to avoid accidental
edits. Page reload does not persist application answers or the submission UUID.
If mail capture fails after storage, the application remains saved and unverified;
retrying the same payload sends the mail without creating another application.
Mail acceptance means captured/queued, not delivered to an external recipient.

Staff workflow in http://127.0.0.1:55423:

1. Open `member_applications` and filter for nonempty `email_verified_at` and
   `status = submitted`.
2. Inspect the answers and set status to `in_review` if desired.
3. Set status to `accepted` to approve, or `rejected` to decline. The database
   records `reviewed_at`; email confirmation alone never grants membership.

The resend button disappears as soon as the page learns the email is confirmed.
The form refreshes its state on focus/visibility changes, every 15 seconds while
visible, and after a confirmation signal from another tab. Confirmation pages
also check previously used links and hide both confirmation and resend controls
when the email is already verified. Temporary status failures preserve the
current UI; they never mark an email confirmed.

`POST /api/applications/status` accepts either a signed submission `receipt`
returned after saving the matching application, or the secret email `token`.
It returns only `{ "ok": true, "email_confirmed": true/false }`. A UUID or email
alone cannot query status. Receipts use a scoped HMAC with the server credential;
no new browser-visible database access is granted. Status requests have a
separate local limit of 120/minute so polling does not consume submission limits.

There is no public approve/reject endpoint and no applicant login. Studio/database
administrators are the staff operators. In production, staff and applicants are
emailed as described in "Application notifications" below. The newsletter remains immediately subscribed on signup, including
an application's explicit updates opt-in; this is separate from membership
verification and approval.

Run `npm run test:applications` for backend, HTTP, form, and confirmation-page
checks. `npm run test:applications:integration` exercises a real local submission,
captured confirmation mail, expiry/resend, verification and staff approval; it
removes only its generated application/tokens and captured messages. Database
tests also cover expiry, single-use tokens, resend cooldown, role restrictions,
review gating and clean rebuilds.

## Application notifications

The scheduled Netlify Function `netlify/functions/application-notifications.mjs`
runs every 5 minutes on the published production deploy. Scheduled functions do
not accept web requests. Each run reads both queues through the service-only
`pending_application_notifications(p_limit)` function (up to `p_limit` rows per
queue, 5 per run), sends each email through Resend, and only after Resend accepts
it calls `mark_application_notified(p_application_id, p_kind)` with `staff` or
`outcome`. A failed send stays queued and is retried on the next run. Resend
`Idempotency-Key` headers (kept by Resend for 24 hours) stop overlapping runs, or
a send whose marking failed, from emailing twice.

- **Staff**: one email to `STAFF_NOTIFICATION_EMAIL` when an application's email
  becomes confirmed. It contains the name, email, location, and submission and
  confirmation times, never the free-text answers. Without that variable, staff
  rows are skipped and stay queued.
- **Outcome**: one email to the applicant once `status` is `accepted` or
  `rejected` and `reviewed_at` is at least 10 minutes old. Changing the status
  within those 10 minutes undoes the decision; a new decision restarts the
  window. Only verified addresses are emailed, so a rejection of an unconfirmed
  application is never sent. Each application gets at most one outcome email:
  later status changes send nothing, so follow up manually when
  `reviewed_at` is later than `outcome_notified_at`.

The migration `20261130152313_application_notifications` marks every application
already confirmed, accepted, or rejected at migration time as notified, so it
never emails historical rows. It also lets identical submission retries ignore
the new timestamps. The rebuild test checks this backfill with pre-existing rows.

Locally there is no scheduler: the Python preview server and Mailpit flow are
unchanged and send no notification emails. The function only works against an
HTTPS Supabase API, so it fails closed against the local stack. `npm test` covers
it with mocked Supabase and Resend requests, and the database tests cover the
queues, undo window, marking, and privileges.

## Later hosted deployment

Create a hosted Supabase project using PostgreSQL 17, then link this checkout and
review/apply the same migrations:

```sh
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase migration list --remote
npx supabase db push --remote --dry-run
npx supabase db push --remote
```

These are instructions for later, not part of local setup. For a nonempty hosted
project, reconcile its existing migration history before pushing. Schema
migrations do not upload local rows, test fixtures, or credentials. Configure
hosted backend secrets separately. The currently hosted Site is static: the
Python development endpoint is not published with it. A hosted backend/route
for the same newsletter contract and production abuse controls must be deployed
before enabling hosted collection. External email delivery and hosted application endpoints are separate future work.
