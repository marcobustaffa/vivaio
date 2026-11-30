import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sendApplicationNotifications, {
  config,
} from '../functions/application-notifications.mjs';

const staffRow = {
  kind: 'staff',
  application_id: '00000000-0000-4000-8000-000000000001',
  full_name: 'Example Applicant',
  email: 'applicant@example.com',
  location: 'other',
  location_other: 'Rome',
  status: 'submitted',
  submitted_at: '2026-11-30T10:00:00+00:00',
  email_verified_at: '2026-11-30T10:05:00+00:00',
};
const outcomeRow = (status) => ({
  ...staffRow,
  kind: 'outcome',
  application_id: '00000000-0000-4000-8000-000000000002',
  status,
});

function mockServices(rows, { resendOk = true } = {}) {
  const calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options) => {
      const call = {
        url: String(url),
        headers: options.headers,
        body: JSON.parse(options.body),
      };
      calls.push(call);
      if (call.url.endsWith('/rpc/pending_application_notifications'))
        return Response.json(rows);
      if (call.url.endsWith('/rpc/mark_application_notified'))
        return Response.json(true);
      return resendOk
        ? Response.json({ id: 'email-id' })
        : Response.json({ name: 'application_error' }, { status: 500 });
    }),
  );
  const sent = () =>
    calls.filter((c) => c.url.startsWith('https://api.resend.com/'));
  const marked = () =>
    calls
      .filter((c) => c.url.endsWith('/rpc/mark_application_notified'))
      .map((c) => c.body);
  return { calls, sent, marked };
}

describe('application notifications', () => {
  beforeEach(() => {
    vi.stubEnv('SUPABASE_URL', 'https://project.supabase.co');
    vi.stubEnv('SUPABASE_SECRET_KEY', 'sb_secret_test-only');
    vi.stubEnv('RESEND_API_KEY', 're_test-only');
    vi.stubEnv('RESEND_FROM', 'Vivaio <hello@example.com>');
    vi.stubEnv('STAFF_NOTIFICATION_EMAIL', 'staff@example.com');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('runs on a schedule without a public path', () => {
    expect(config).toEqual({ schedule: '*/5 * * * *' });
  });

  it('emails staff a summary and marks it after Resend accepts', async () => {
    const services = mockServices([staffRow]);
    await sendApplicationNotifications();
    const [mail] = services.sent();
    expect(mail.body.to).toEqual(['staff@example.com']);
    expect(mail.body.from).toBe('Vivaio <hello@example.com>');
    expect(mail.body.text).toContain('Example Applicant');
    expect(mail.body.text).toContain('applicant@example.com');
    expect(mail.body.text).toContain('Location: Rome');
    expect(mail.body.text).toContain('Supabase dashboard');
    expect(mail.headers['Idempotency-Key']).toBe(
      `vivaio-application-staff/${staffRow.application_id}`,
    );
    expect(services.marked()).toEqual([
      { p_application_id: staffRow.application_id, p_kind: 'staff' },
    ]);
    expect(services.calls.at(-1).url).toContain('mark_application_notified');
  });

  it('emails each applicant the matching outcome', async () => {
    const services = mockServices([
      outcomeRow('accepted'),
      { ...outcomeRow('rejected'), email: 'other@example.com' },
    ]);
    await sendApplicationNotifications();
    const [accepted, rejected] = services.sent().map((c) => c.body);
    expect(accepted.to).toEqual(['applicant@example.com']);
    expect(accepted.text).toContain('happy to welcome you');
    expect(rejected.to).toEqual(['other@example.com']);
    expect(rejected.text).toContain('unable to offer you a place');
    expect(services.marked()).toHaveLength(2);
    expect(services.marked()[0].p_kind).toBe('outcome');
  });

  it('does not mark notifications when Resend fails', async () => {
    const services = mockServices([staffRow, outcomeRow('rejected')], {
      resendOk: false,
    });
    await sendApplicationNotifications();
    expect(services.sent()).toHaveLength(2);
    expect(services.marked()).toEqual([]);
    expect(String(console.error.mock.calls)).not.toContain('@');
  });

  it('skips and keeps staff notifications queued without a staff address', async () => {
    vi.stubEnv('STAFF_NOTIFICATION_EMAIL', '');
    const services = mockServices([staffRow, outcomeRow('accepted')]);
    await sendApplicationNotifications();
    expect(services.sent().map((c) => c.body.to)).toEqual([
      ['applicant@example.com'],
    ]);
    expect(services.marked()).toEqual([
      { p_application_id: outcomeRow().application_id, p_kind: 'outcome' },
    ]);
  });

  it('fails closed without sending when configuration is incomplete', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    const services = mockServices([staffRow]);
    await sendApplicationNotifications();
    expect(services.calls).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(
      'Vivaio application notifications unavailable',
    );
  });
});
