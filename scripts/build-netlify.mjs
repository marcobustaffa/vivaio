import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';

const source = new URL('../homepage/', import.meta.url);
const output = new URL('../netlify-public/', import.meta.url);
const publicPaths = [
  'index.html',
  'style.css',
  'home.css',
  'community-pages.css',
  'reveal.js',
  'community.js',
  'script.js',
  'happenings.js',
  'newsletter.js',
  'page.js',
  'apply',
  'event',
  'images',
  'brand-boards',
];

rmSync(output, { recursive: true, force: true });
mkdirSync(output);
for (const path of publicPaths) {
  cpSync(new URL(path, source), new URL(path, output), { recursive: true });
}

if (process.argv.includes('--pause-submissions')) {
  const pausedPages = {
    'index.html': {
      'newsletter-copy': '<p>Newsletter sign-ups will open soon.</p>',
      'newsletter-form': '',
      'newsletter-script': '',
    },
    'apply/index.html': {
      'application-copy':
        '<p>Membership applications will open soon.</p>\n' +
        '<p class="application-preview">In the meantime, <a href="/event/">explore our upcoming events</a>.</p>',
      'application-form': '',
      'application-script': '',
    },
    'apply/confirm/index.html': {
      'confirmation-controls':
        '<p>Membership applications will open soon.</p><p><a href="/apply/">Back to applications</a></p>',
      'confirmation-script': '',
    },
  };
  for (const [path, sections] of Object.entries(pausedPages)) {
    const page = new URL(path, output);
    let html = readFileSync(page, 'utf8');
    for (const [section, replacement] of Object.entries(sections)) {
      const block = new RegExp(
        `<!-- ${section}:start -->[\\s\\S]*?<!-- ${section}:end -->`,
      );
      if (!block.test(html)) throw new Error(`Missing ${section} in ${path}`);
      html = html.replace(block, () => replacement);
    }
    writeFileSync(page, html);
  }
}
