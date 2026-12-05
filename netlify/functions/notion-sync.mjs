import { createClients, syncApplications } from '../notion-applications.mjs';

// Netlify runs scheduled functions only on the published production deploy.
export const config = { schedule: '*/5 * * * *' };

export default async function notionSync() {
  let clients;
  try {
    clients = createClients(process.env);
  } catch (error) {
    console.error(`Notion sync skipped: ${error.message}`);
    return new Response(null, { status: 204 });
  }
  try {
    const summary = await syncApplications(clients);
    if (summary.pending) console.log('Notion sync', JSON.stringify(summary));
  } catch (error) {
    console.error(`Notion sync failed: ${error.message}`);
  }
  return new Response(null, { status: 204 });
}
