# Notion application sync

Confirmed member applications are copied to the **Candidature** database on the
Notion page _Vivaio — Applications_. Supabase stays the source of truth.

## How it works

- `netlify/functions/notion-sync.mjs` is a Netlify scheduled function. It runs
  every 5 minutes on the published production deploy.
- Each run asks Supabase for up to 10 applications with a confirmed email that
  are not in Notion yet (`pending_notion_applications`). Withdrawn applications
  are skipped.
- For each one it creates a Notion page: database properties for the contact
  details, source and newsletter choice, and a page body with every form answer.
  New pages start with **Stato = Nuova**.
- The Notion page ID is stored in `application_notion_pages`. Before creating a
  page, the sync looks up the `Application ID` property, so a crashed or repeated
  run never creates duplicates.
- Pages are only created, never updated. The team can edit status and notes in
  Notion freely.
- Failed applications are retried on the next run. Logs contain application IDs
  only, never answers.

## Setup

1. **Notion integration.** At <https://www.notion.so/profile/integrations>, create
   an internal integration for the Vivaio workspace with the _Read content_ and
   _Insert content_ capabilities. Copy its secret.
2. **Connect the page.** On _Vivaio — Applications_, open `•••` → _Connections_
   and add the integration. Share the page with the team.
3. **Database migration.** Apply
   `supabase/migrations/20261205000100_application_notion_sync.sql` to the hosted
   Supabase project.
4. **Netlify environment variables** (Functions scope):
   - `NOTION_TOKEN`: the integration secret.
   - `NOTION_DATA_SOURCE_ID`: `42d1140a-76f9-81e5-a47c-000bdb4906b7`.
   - `SUPABASE_URL` and `SUPABASE_SECRET_KEY` are already used by the
     submissions function.
5. **Deploy.** After the production deploy, existing confirmed applications
   appear within a few runs. Check _Netlify → Logs → Functions → notion-sync_ for
   errors.

If you rename a Notion property, rename it in `netlify/notion-applications.mjs`
too. Adding new properties or views in Notion needs no code change.
