import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { languages, localizePath, renderSite } from './site-i18n.mjs';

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
// Replace the copied English source pages with Italian at / and English at /en/.
renderSite(output, process.env.URL ?? '');

if (process.argv.includes('--pause-submissions')) {
  const copy = {
    it: {
      newsletter: '<p>Le iscrizioni alla newsletter apriranno presto.</p>',
      application:
        '<p>Le candidature apriranno presto.</p>\n' +
        '<p class="application-preview">Nel frattempo, <a href="/event/">scopri i prossimi eventi</a>.</p>',
      confirmation:
        '<p>Le candidature apriranno presto.</p><p><a href="/apply/">Torna alle candidature</a></p>',
    },
    en: {
      newsletter: '<p>Newsletter sign-ups will open soon.</p>',
      application:
        '<p>Membership applications will open soon.</p>\n' +
        '<p class="application-preview">In the meantime, <a href="/en/event/">explore our upcoming events</a>.</p>',
      confirmation:
        '<p>Membership applications will open soon.</p><p><a href="/en/apply/">Back to applications</a></p>',
    },
  };
  const pausedPages = {};
  for (const lang of languages) {
    const prefix = localizePath('/', lang).slice(1);
    pausedPages[`${prefix}index.html`] = {
      'newsletter-copy': copy[lang].newsletter,
      'newsletter-form': '',
      'newsletter-script': '',
    };
    pausedPages[`${prefix}apply/index.html`] = {
      'application-copy': copy[lang].application,
      'application-form': '',
      'application-script': '',
    };
    pausedPages[`${prefix}apply/confirm/index.html`] = {
      'confirmation-controls': copy[lang].confirmation,
      'confirmation-script': '',
    };
  }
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
