import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createClients,
  pageBlocks,
  pageProperties,
  richText,
  syncApplications,
} from './notion-applications.mjs';

const application = {
  id: '20000000-0000-4000-8000-000000000001',
  full_name: 'Ada Lovelace',
  email: 'ada@example.com',
  phone: '+39 0123',
  linkedin: 'https://linkedin.com/in/ada',
  location: 'other',
  location_other: 'Milano',
  referral: ['event', 'other'],
  referral_other: 'A podcast',
  referral_context: 'Vivaio Talks',
  achievement: 'The analytical engine notes: https://example.com/notes.',
  work_examples: 'First example\n\nSecond example',
  proposal: 'x'.repeat(4500),
  availability: 'Yes',
  collaborators: null,
  updates: true,
  additional: '',
  submitted_at: '2026-12-05T09:30:00.123456+00:00',
};

const env = {
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_SECRET_KEY: 'sb_secret_test',
  NOTION_TOKEN: 'ntn_test',
  NOTION_DATA_SOURCE_ID: 'collection://42d1140a-76f9-81e5-a47c-000bdb4906b7',
};

const text = (blocks) =>
  blocks.map((b) => b[b.type].rich_text?.map((r) => r.text.content).join(''));

afterEach(() => vi.restoreAllMocks());

describe('Notion page formatting', () => {
  it('maps answers to database properties', () => {
    const properties = pageProperties(application);
    expect(properties.Nome.title[0].text.content).toBe('Ada Lovelace');
    expect(properties.Stato.select.name).toBe('Nuova');
    expect(properties['Ricevuta il'].date.start).toBe(
      '2026-12-05T09:30:00.123Z',
    );
    expect(properties.Base.rich_text[0].text.content).toBe('Milano');
    expect(properties['Come ci ha conosciuto'].multi_select).toEqual([
      { name: 'Evento' },
      { name: 'Altro' },
    ]);
    expect(properties.Newsletter.checkbox).toBe(true);
    expect(properties['Application ID'].rich_text[0].text.content).toBe(
      application.id,
    );
  });

  it('links URLs without swallowing trailing punctuation', () => {
    const items = richText('See https://example.com/a. Thanks');
    expect(items.map((item) => item.text.content)).toEqual([
      'See ',
      'https://example.com/a',
      '. Thanks',
    ]);
    expect(items[1].text.link.url).toBe('https://example.com/a');
  });

  it('splits long answers into Notion-sized text objects', () => {
    const items = richText('y'.repeat(4500));
    expect(items.map((item) => item.text.content.length)).toEqual([
      2000, 2000, 500,
    ]);
  });

  it('puts every answer in a single block', () => {
    const blocks = pageBlocks(application);
    expect(blocks).toHaveLength(1);
    const [body] = text(blocks);
    expect(body).toContain(
      'Come ci ha conosciuto\nEvento, Altro: A podcast\nVivaio Talks\n\n',
    );
    expect(body).toContain('First example\n\nSecond example');
    expect(body).toContain(application.proposal);
    expect(body).toContain(
      'Who are you currently collaborating with?\nNessuna risposta',
    );
    expect(body.match(/Nessuna risposta/g)).toHaveLength(2);
  });

  it('splits the body only beyond 100 text objects, losing nothing', () => {
    const links = Array.from(
      { length: 80 },
      (_, index) => `https://example.com/${index}`,
    ).join(' ');
    const blocks = pageBlocks({ ...application, work_examples: links });
    expect(blocks.length).toBeGreaterThan(1);
    for (const { paragraph } of blocks)
      expect(paragraph.rich_text.length).toBeLessThanOrEqual(100);
    expect(text(blocks).join('')).toContain(links);
  });
});

function fakeServices({ pending = [application], existing = null, fail } = {}) {
  const calls = [];
  const fetchImpl = vi.fn(async (url, init) => {
    const path = String(url);
    const body = JSON.parse(init.body);
    calls.push({ path, method: init.method, body, headers: init.headers });
    if (fail?.(path))
      return new Response('{"code":"rate_limited"}', { status: 429 });
    if (path.endsWith('/rpc/pending_notion_applications'))
      return Response.json(pending);
    if (path.endsWith('/rpc/mark_application_notion_synced'))
      return Response.json(true);
    if (path.includes('/data_sources/'))
      return Response.json({ results: existing ? [{ id: existing }] : [] });
    if (path.endsWith('/pages')) return Response.json({ id: 'new-page-id' });
    return Response.json({});
  });
  return { calls, clients: createClients(env, fetchImpl) };
}

describe('syncApplications', () => {
  it('creates a page and records it in Supabase', async () => {
    const { calls, clients } = fakeServices();
    const summary = await syncApplications(clients);
    expect(summary).toEqual({ pending: 1, created: 1, linked: 0, failed: 0 });
    const create = calls.find((call) => call.path.endsWith('/v1/pages'));
    expect(create.headers['Notion-Version']).toBe('2025-09-03');
    expect(create.body.parent).toEqual({
      type: 'data_source_id',
      data_source_id: '42d1140a-76f9-81e5-a47c-000bdb4906b7',
    });
    expect(create.body.children).toEqual(pageBlocks(application));
    expect(calls.at(-1).body).toEqual({
      p_application_id: application.id,
      p_notion_page_id: 'new-page-id',
    });
  });

  it('links an existing page instead of creating a duplicate', async () => {
    const { calls, clients } = fakeServices({ existing: 'existing-page' });
    const summary = await syncApplications(clients);
    expect(summary.linked).toBe(1);
    expect(calls.some((call) => call.path.endsWith('/v1/pages'))).toBe(false);
    expect(calls.at(-1).body.p_notion_page_id).toBe('existing-page');
  });

  it('stops the batch on rate limits and logs no answers', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { calls, clients } = fakeServices({
      pending: [application, { ...application, id: 'second' }],
      fail: (path) => path.includes('/data_sources/'),
    });
    const summary = await syncApplications(clients);
    expect(summary.failed).toBe(1);
    expect(calls.some((call) => call.path.includes('mark_application'))).toBe(
      false,
    );
    expect(error.mock.calls.join(' ')).not.toContain('ada@example.com');
  });

  it('refuses to run without Notion settings', () => {
    expect(() => createClients({ ...env, NOTION_TOKEN: '' })).toThrow(
      'Notion sync is not configured',
    );
  });
});
