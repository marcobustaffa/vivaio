// Scheduled functions accept no web requests; Netlify only runs them on schedule.
export const config = { schedule: '*/5 * * * *' };

// DRAFT copy pending owner approval. Do not add dates or promises without approval.
const outcomeEmails = {
  accepted: {
    subject: 'Your Vivaio membership application',
    text:
      'Thank you for applying to Vivaio. We are happy to welcome you as a member.\n\n' +
      'The Vivaio team will be in touch with next steps.',
  },
  rejected: {
    subject: 'Your Vivaio membership application',
    text:
      'Thank you for applying to Vivaio and for the time you put into your application.\n\n' +
      'We are unable to offer you a place at this time.',
  },
};

function settings() {
  const url = new URL(process.env.SUPABASE_URL);
  const key = process.env.SUPABASE_SECRET_KEY;
  const from = process.env.RESEND_FROM;
  const resendKey = process.env.RESEND_API_KEY;
  if (url.protocol !== 'https:' || !key || !from || !resendKey)
    throw new Error('Invalid notification configuration');
  const headers = { 'Content-Type': 'application/json', apikey: key };
  if (!key.startsWith('sb_secret_')) headers.Authorization = `Bearer ${key}`;
  return { url, headers, from, resendKey };
}

async function rpc(env, name, payload) {
  const response = await fetch(new URL(`/rest/v1/rpc/${name}`, env.url), {
    method: 'POST',
    headers: env.headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('Supabase request failed');
  return response.json();
}

function formatTime(value) {
  return new Date(value).toLocaleString('en-GB', {
    timeZone: 'Europe/Rome',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function message(row, staffEmail) {
  if (row.kind === 'staff') {
    const location = row.location === 'other' ? row.location_other : 'Padova';
    return {
      to: staffEmail,
      subject: 'New confirmed Vivaio application',
      text:
        'A membership application has a confirmed email.\n\n' +
        `Name: ${row.full_name}\nEmail: ${row.email}\nLocation: ${location}\n` +
        `Submitted: ${formatTime(row.submitted_at)} (Rome)\n` +
        `Email confirmed: ${formatTime(row.email_verified_at)} (Rome)\n\n` +
        'Review it in the Supabase dashboard (member_applications table).',
    };
  }
  const outcome = outcomeEmails[row.status];
  if (!outcome) throw new Error('Unexpected application status');
  return { to: row.email, ...outcome };
}

async function send(env, row, staffEmail) {
  const { to, subject, text } = message(row, staffEmail);
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.resendKey}`,
      // Resend ignores a repeat within 24 hours, so overlapping runs send once.
      'Idempotency-Key': `vivaio-application-${row.kind}/${row.application_id}`,
    },
    body: JSON.stringify({ from: env.from, to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('Email delivery request failed');
}

export default async function sendApplicationNotifications() {
  const started = Date.now();
  let env, rows;
  try {
    env = settings();
    rows = await rpc(env, 'pending_application_notifications', {
      p_limit: 5,
    });
  } catch {
    console.error('Vivaio application notifications unavailable');
    return;
  }
  const staffEmail = process.env.STAFF_NOTIFICATION_EMAIL;
  if (!staffEmail && rows.some((row) => row.kind === 'staff'))
    console.warn('Vivaio staff notifications skipped: no staff address');
  for (const row of rows) {
    // Stay well inside the 30-second limit; unsent rows remain queued.
    if (Date.now() - started > 20_000) break;
    if (row.kind === 'staff' && !staffEmail) continue;
    try {
      await send(env, row, staffEmail);
      await rpc(env, 'mark_application_notified', {
        p_application_id: row.application_id,
        p_kind: row.kind,
      });
    } catch {
      console.error(`Vivaio ${row.kind} notification failed`);
    }
  }
}
