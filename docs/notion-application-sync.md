# Notion application sync

Confirmed member applications are copied to the **Candidature** database on the
page _Vivaio — Applications_, in the **Membership** teamspace of the **Vivaio**
Notion workspace. Supabase stays the source of truth.

## How it works

- `netlify/functions/notion-sync.mjs` is a Netlify scheduled function. It runs
  every 5 minutes on the published production deploy.
- Each run asks Supabase for up to 10 applications with a confirmed email that
  are not in Notion yet (`pending_notion_applications`). Withdrawn applications
  are skipped.
- For each one it creates a Notion page: database properties for the contact
  details, source and newsletter choice, and a page body with every form answer.
  The body is a single text block, because Notion's free plan limits the total
  number of blocks and deleting them does not free any.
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
   an internal integration (API connection, not OAuth) for the Vivaio workspace with the _Read content_ and
   _Insert content_ capabilities. Copy its secret.
2. **Connect the page.** On _Vivaio — Applications_, open `•••` → _Connections_
   and add the integration. Share the page with the team.
3. **Database migration.** Apply
   `supabase/migrations/20261205000100_application_notion_sync.sql` to the hosted
   Supabase project.
4. **Netlify environment variables** (Functions scope):
   - `NOTION_TOKEN`: the integration secret.
   - `NOTION_DATA_SOURCE_ID`: the ID of the Candidature data source. In Notion,
     open the database title → `•••` → _Manage data sources_ → `•••` → _Copy data
     source ID_. A `collection://` prefix is accepted.
   - `SUPABASE_URL` and `SUPABASE_SECRET_KEY` are already used by the
     submissions function.
5. **Deploy.** After the production deploy, existing confirmed applications
   appear within a few runs. Check _Netlify → Logs → Functions → notion-sync_ for
   errors.

The sync writes to these properties, which must keep their names and types:
`Nome` (title), `Stato` (select with a `Nuova` option), `Ricevuta il` (date),
`Email` (email), `Telefono` (phone), `LinkedIn` (URL), `Base` (text),
`Full-time entro 3 mesi` (text), `Come ci ha conosciuto` (multi-select),
`Newsletter` (checkbox) and `Application ID` (text). If you rename one, rename it
in `netlify/notion-applications.mjs` too. Adding new properties or views in Notion needs no code change.
