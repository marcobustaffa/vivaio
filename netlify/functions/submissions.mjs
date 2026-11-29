import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

export const config = {
  path: [
    '/api/newsletter',
    '/api/applications',
    '/api/applications/confirm',
    '/api/applications/resend-confirmation',
    '/api/applications/status',
  ],
  rateLimit: {
    action: 'rate_limit',
    aggregateBy: ['ip'],
    windowSize: 60,
    windowLimit: 20,
  },
};

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const invalidLink =
  'This confirmation link is invalid, expired, or already used.';

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function invalid(message = 'Please check the information and try again.') {
  return new RequestError(400, message);
}

function hasFields(payload, ...fields) {
  return (
    payload &&
    typeof payload === 'object' &&
    !Array.isArray(payload) &&
    Object.keys(payload).length === fields.length &&
    fields.every((field) => Object.hasOwn(payload, field))
  );
}

function normalizeEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email)) {
    throw invalid('Enter a valid email address.');
  }
  return email;
}

async function readPayload(request, limit) {
  if (
    request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !==
    'application/json'
  ) {
    throw new RequestError(415, 'Send a JSON request.');
  }
  const tooLarge = new RequestError(413, 'Invalid request size.');
  if (Number(request.headers.get('content-length')) > limit || !request.body)
    throw tooLarge;
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body) {
    size += chunk.byteLength;
    if (size > limit) throw tooLarge;
    chunks.push(chunk);
  }
  try {
    return JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)),
    );
  } catch {
    throw invalid();
  }
}

function database() {
  const url = new URL(process.env.SUPABASE_URL);
  const key = process.env.SUPABASE_SECRET_KEY;
  if (url.protocol !== 'https:' || !key)
    throw new Error('Invalid Supabase configuration');
  const headers = { 'Content-Type': 'application/json', apikey: key };
  if (!key.startsWith('sb_secret_')) headers.Authorization = `Bearer ${key}`;

  async function rpc(name, payload) {
    const response = await fetch(new URL(`/rest/v1/rpc/${name}`, url), {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const { code } = await response.json().catch(() => ({}));
      if (['22023', '23502', '23514', '22P02'].includes(code)) {
        throw invalid('Please check the required answers and try again.');
      }
      throw new Error('Supabase request failed');
    }
    const body = await response.text();
    return body ? JSON.parse(body) : null;
  }

  function receipt(id) {
    const digest = createHmac('sha256', key)
      .update(`vivaio-application-status:v1:${id}`)
      .digest('hex');
    return `${id}.${digest}`;
  }

  return { rpc, receipt };
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function emailSettings() {
  const base = new URL(process.env.APPLICATION_BASE_URL);
  const from = process.env.RESEND_FROM;
  const key = process.env.RESEND_API_KEY;
  if (base.protocol !== 'https:' || !from || !key)
    throw new Error('Invalid email configuration');
  return { base, from, key };
}

async function sendConfirmation(settings, email, token) {
  const link = new URL('/apply/confirm/', settings.base);
  link.hash = `token=${token}`;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.key}`,
    },
    body: JSON.stringify({
      from: settings.from,
      to: [email],
      subject: 'Confirm your Vivaio application email',
      text:
        `Please confirm your email for your Vivaio membership application:\n\n${link}\n\n` +
        'Open this link and press Confirm email. The link expires in 24 hours. ' +
        'Vivaio staff will review your application after confirmation. If you did not apply, ignore this message.',
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('Email delivery request failed');
}

async function issueConfirmation(
  db,
  settings,
  rpcName,
  payload,
  expectedEmail,
) {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const email = await db.rpc(rpcName, { ...payload, p_token_hash: tokenHash });
  if (email === null) return;
  if (expectedEmail && email !== expectedEmail)
    throw new Error('Application email mismatch');
  await sendConfirmation(settings, normalizeEmail(email), token);
  await db.rpc('mark_application_email_sent', { p_token_hash: tokenHash });
}

async function submitApplication(db, payload) {
  if (
    !hasFields(payload, 'submission_id', 'application') ||
    typeof payload.submission_id !== 'string' ||
    !uuid.test(payload.submission_id) ||
    !payload.application ||
    typeof payload.application !== 'object' ||
    Array.isArray(payload.application)
  )
    throw invalid('Invalid application.');

  const id = payload.submission_id.toLowerCase();
  const application = {
    ...payload.application,
    email: normalizeEmail(payload.application.email),
  };
  const settings = emailSettings();
  if (
    (await db.rpc('submit_member_application', {
      p_submission_id: id,
      p_application: application,
    })) !== id
  ) {
    throw new Error('Application was not stored');
  }
  await issueConfirmation(
    db,
    settings,
    'issue_application_email_token',
    { p_application_id: id },
    application.email,
  );
  const confirmed = await db.rpc('application_confirmation_status', {
    p_application_id: id,
  });
  return { receipt: db.receipt(id), email_confirmed: confirmed === true };
}

function confirmationReference(db, payload) {
  if (hasFields(payload, 'receipt') && typeof payload.receipt === 'string') {
    const [id, signature] = payload.receipt.split('.');
    if (
      payload.receipt.length === 101 &&
      uuid.test(id) &&
      /^[0-9a-f]{64}$/.test(signature ?? '') &&
      timingSafeEqual(
        Buffer.from(db.receipt(id.toLowerCase())),
        Buffer.from(payload.receipt),
      )
    ) {
      return { p_application_id: id };
    }
  }
  if (
    hasFields(payload, 'token') &&
    typeof payload.token === 'string' &&
    tokenPattern.test(payload.token)
  ) {
    return { p_token_hash: hashToken(payload.token) };
  }
  throw invalid('Invalid confirmation reference.');
}

function response(payload, status = 200) {
  return Response.json(payload, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export default async function handleSubmissions(request) {
  try {
    if (request.method !== 'POST') throw new RequestError(405, 'Use POST.');
    const url = new URL(request.url);
    const origin = request.headers.get('origin');
    if (
      (origin && origin !== url.origin) ||
      request.headers.get('sec-fetch-site') === 'cross-site'
    ) {
      throw new RequestError(403, 'Please submit from the Vivaio website.');
    }
    const payload = await readPayload(
      request,
      url.pathname === '/api/applications' ? 65_536 : 2_048,
    );
    const db = database();

    switch (url.pathname) {
      case '/api/newsletter': {
        if (!hasFields(payload, 'email')) throw invalid();
        const id = await db.rpc('request_newsletter_subscription', {
          p_email: normalizeEmail(payload.email),
          p_source: 'newsletter_form',
        });
        if (typeof id !== 'string' || !uuid.test(id))
          throw new Error('Subscription was not stored');
        return response({ ok: true });
      }
      case '/api/applications':
        return response({
          ok: true,
          ...(await submitApplication(db, payload)),
        });
      case '/api/applications/status': {
        const confirmed = await db.rpc(
          'application_confirmation_status',
          confirmationReference(db, payload),
        );
        return response({ ok: true, email_confirmed: confirmed === true });
      }
      case '/api/applications/confirm':
      case '/api/applications/resend-confirmation': {
        if (
          !hasFields(payload, 'token') ||
          typeof payload.token !== 'string' ||
          !tokenPattern.test(payload.token)
        ) {
          throw invalid(invalidLink);
        }
        const hash = hashToken(payload.token);
        if (url.pathname === '/api/applications/confirm') {
          if (
            (await db.rpc('confirm_application_email', {
              p_token_hash: hash,
            })) !== true
          )
            throw invalid(invalidLink);
        } else {
          await issueConfirmation(
            db,
            emailSettings(),
            'reissue_application_email_token',
            { p_previous_hash: hash },
          );
        }
        return response({ ok: true });
      }
      default:
        return response({ error: 'Not found.' }, 404);
    }
  } catch (error) {
    if (error instanceof RequestError)
      return response({ error: error.message }, error.status);
    console.error('Vivaio submission service unavailable');
    return response(
      {
        error:
          'This service is temporarily unavailable. Please try again shortly.',
      },
      503,
    );
  }
}
