// Copies confirmed member applications into the team's Notion database.
// Supabase stays the source of truth: Notion only receives new pages and
// nothing the team edits in Notion is ever overwritten.

export const NOTION_VERSION = '2025-09-03';
const NOTION_API = 'https://api.notion.com/v1';
const TEXT_LIMIT = 2000;
const BLOCK_BATCH = 100;

const referralLabels = {
  member: 'Membro Vivaio',
  team: 'Team Vivaio',
  friend: 'Amico esterno',
  social: 'Social',
  blog: 'Blog',
  event: 'Evento',
  other: 'Altro',
};

// Questions as the applicant read them on the form.
const sections = [
  {
    heading: 'Il suo lavoro',
    questions: [
      [
        'achievement',
        'Which achievement, project, or product are you proudest of?',
      ],
      ['work_examples', 'Show us 2–3 examples of your best work'],
    ],
  },
  {
    heading: 'Cosa vuole esplorare',
    questions: [
      ['proposal', 'What would you like to explore at Vivaio?'],
      [
        'availability',
        'Could you participate full-time within the next three months?',
      ],
      ['collaborators', 'Who are you currently collaborating with?'],
    ],
  },
  {
    heading: 'Altro',
    questions: [['additional', 'Is there anything else you’d like to share?']],
  },
];

function clip(value, limit = TEXT_LIMIT) {
  const text = String(value ?? '').trim();
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function chunks(text, size = TEXT_LIMIT) {
  const parts = [];
  for (let start = 0; start < text.length; start += size) {
    parts.push(text.slice(start, start + size));
  }
  return parts;
}

// Turns plain text into Notion rich text, linking http(s) URLs and
// respecting Notion's 2,000 character limit per text object.
export function richText(value) {
  const text = String(value ?? '');
  const items = [];
  const push = (content, url) => {
    for (const part of chunks(content)) {
      items.push({
        type: 'text',
        text:
          url && url.length <= TEXT_LIMIT
            ? { content: part, link: { url } }
            : { content: part },
      });
    }
  };
  let last = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]]/g)) {
    if (match.index > last) push(text.slice(last, match.index));
    push(match[0], match[0]);
    last = match.index + match[0].length;
  }
  if (last < text.length) push(text.slice(last));
  return items;
}

const block = (type, value) => ({
  object: 'block',
  type,
  [type]: { rich_text: richText(value) },
});

const noAnswer = {
  object: 'block',
  type: 'paragraph',
  paragraph: {
    rich_text: [
      {
        type: 'text',
        text: { content: 'Nessuna risposta' },
        annotations: { italic: true, color: 'gray' },
      },
    ],
  },
};

function answerBlocks(value) {
  const paragraphs = String(value ?? '')
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  return paragraphs.length
    ? paragraphs.map((paragraph) => block('paragraph', paragraph))
    : [noAnswer];
}

function location(application) {
  return application.location === 'padova'
    ? 'Padova'
    : clip(application.location_other) || 'Altro';
}

export function pageProperties(application) {
  const referral = Array.isArray(application.referral)
    ? application.referral
    : [];
  return {
    Nome: { title: [{ text: { content: clip(application.full_name, 200) } }] },
    Stato: { select: { name: 'Nuova' } },
    'Ricevuta il': {
      date: { start: new Date(application.submitted_at).toISOString() },
    },
    Email: { email: application.email },
    Telefono: { phone_number: clip(application.phone, 100) },
    LinkedIn: { url: clip(application.linkedin) || null },
    Base: { rich_text: richText(location(application)) },
    'Full-time entro 3 mesi': {
      rich_text: richText(clip(application.availability)),
    },
    'Come ci ha conosciuto': {
      multi_select: [...new Set(referral.map((key) => referralLabels[key]))]
        .filter(Boolean)
        .map((name) => ({ name })),
    },
    Newsletter: { checkbox: application.updates === true },
    'Application ID': { rich_text: richText(application.id) },
  };
}

export function pageBlocks(application) {
  const referral = (application.referral ?? [])
    .map((key) =>
      key === 'other' && application.referral_other?.trim()
        ? `Altro: ${application.referral_other.trim()}`
        : referralLabels[key],
    )
    .filter(Boolean);
  const blocks = [
    block('heading_2', 'Contatti'),
    block('bulleted_list_item', `Email: ${application.email}`),
    block('bulleted_list_item', `Telefono: ${application.phone}`),
    block('bulleted_list_item', `LinkedIn: ${application.linkedin}`),
    block('bulleted_list_item', `Base: ${location(application)}`),
    block('heading_2', 'Come ci ha conosciuto'),
    ...referral.map((label) => block('bulleted_list_item', label)),
  ];
  if (application.referral_context?.trim()) {
    blocks.push(block('quote', application.referral_context.trim()));
  }
  for (const section of sections) {
    blocks.push(block('heading_2', section.heading));
    for (const [field, question] of section.questions) {
      blocks.push(
        block('heading_3', question),
        ...answerBlocks(application[field]),
      );
    }
  }
  blocks.push(
    { object: 'block', type: 'divider', divider: {} },
    block(
      'paragraph',
      application.updates
        ? 'Ha chiesto di ricevere aggiornamenti su eventi e novità di Vivaio.'
        : 'Non ha chiesto di ricevere aggiornamenti.',
    ),
  );
  return blocks;
}

class NotionError extends Error {
  constructor(status, code) {
    super(`Notion request failed (${status}${code ? ` ${code}` : ''})`);
    this.status = status;
  }
}

export function createClients(env, fetchImpl = fetch) {
  const url = new URL(env.SUPABASE_URL);
  const key = env.SUPABASE_SECRET_KEY;
  const local = ['127.0.0.1', 'localhost'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !local) || !key)
    throw new Error('Invalid Supabase configuration');
  if (!env.NOTION_TOKEN || !env.NOTION_DATA_SOURCE_ID)
    throw new Error('Notion sync is not configured');
  const dataSourceId = env.NOTION_DATA_SOURCE_ID.replace(
    /^collection:\/\//,
    '',
  );
  const dbHeaders = { 'Content-Type': 'application/json', apikey: key };
  if (!key.startsWith('sb_secret_')) dbHeaders.Authorization = `Bearer ${key}`;

  async function rpc(name, payload) {
    const response = await fetchImpl(new URL(`/rest/v1/rpc/${name}`, url), {
      method: 'POST',
      headers: dbHeaders,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Supabase ${name} failed`);
    const body = await response.text();
    return body ? JSON.parse(body) : null;
  }

  async function notion(path, method, body) {
    const response = await fetchImpl(`${NOTION_API}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.NOTION_TOKEN}`,
        'Notion-Version': NOTION_VERSION,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      const { code } = await response.json().catch(() => ({}));
      throw new NotionError(response.status, code);
    }
    return response.json();
  }

  return { rpc, notion, dataSourceId };
}

async function findPage({ notion, dataSourceId }, id) {
  const result = await notion(`/data_sources/${dataSourceId}/query`, 'POST', {
    filter: { property: 'Application ID', rich_text: { equals: id } },
    page_size: 1,
  });
  return result.results?.[0]?.id ?? null;
}

async function createPage({ notion, dataSourceId }, application) {
  const blocks = pageBlocks(application);
  const page = await notion('/pages', 'POST', {
    parent: { type: 'data_source_id', data_source_id: dataSourceId },
    icon: { type: 'emoji', emoji: '🌱' },
    properties: pageProperties(application),
    children: blocks.slice(0, BLOCK_BATCH),
  });
  for (let start = BLOCK_BATCH; start < blocks.length; start += BLOCK_BATCH) {
    await notion(`/blocks/${page.id}/children`, 'PATCH', {
      children: blocks.slice(start, start + BLOCK_BATCH),
    });
  }
  return page.id;
}

// Syncs one batch. A failed application is retried on the next run; a page
// that already exists in Notion (for example after a crash) is only recorded.
export async function syncApplications(clients, { limit = 10 } = {}) {
  const pending = await clients.rpc('pending_notion_applications', {
    p_limit: limit,
  });
  const summary = { pending: pending.length, created: 0, linked: 0, failed: 0 };
  for (const application of pending) {
    try {
      let pageId = await findPage(clients, application.id);
      if (pageId) summary.linked += 1;
      else {
        pageId = await createPage(clients, application);
        summary.created += 1;
      }
      await clients.rpc('mark_application_notion_synced', {
        p_application_id: application.id,
        p_notion_page_id: pageId,
      });
    } catch (error) {
      summary.failed += 1;
      // Log only the identifier: application answers stay out of logs.
      console.error(
        `Notion sync failed for application ${application.id}: ${error.message}`,
      );
      // Configuration or rate-limit problems affect every application.
      if (
        error instanceof NotionError &&
        [401, 403, 404, 429].includes(error.status)
      )
        break;
    }
  }
  return summary;
}
