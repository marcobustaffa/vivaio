// Renders the homepage pages in every language. The HTML in homepage/ is the
// English source; elements marked with data-i18n take their Italian content
// from homepage/i18n/it.json. Italian is served at /, English under /en/.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const defaultLanguage = 'it';
export const languages = ['it', 'en'];
export const pages = {
  'index.html': '/',
  'event/index.html': '/event/',
  'apply/index.html': '/apply/',
  'apply/confirm/index.html': '/apply/confirm/',
};

const siteDirectory = new URL('../homepage/', import.meta.url);
const routes = new Set(Object.values(pages));
const switchLabels = {
  it: { text: 'IT', label: 'IT, versione italiana' },
  en: { text: 'EN', label: 'EN, English version' },
};

export function loadDictionary(lang) {
  if (lang === 'en') return null;
  return JSON.parse(
    readFileSync(new URL(`i18n/${lang}.json`, siteDirectory), 'utf8'),
  );
}

export function localizePath(path, lang) {
  return lang === defaultLanguage ? path : `/${lang}${path}`;
}

function translation(dictionary, key) {
  if (!Object.hasOwn(dictionary, key))
    throw new Error(`Missing translation for "${key}"`);
  return dictionary[key];
}

function escapeAttribute(value) {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
}

function translateElements(html, dictionary) {
  // Content ends at the first matching closing tag, so translated elements
  // must not contain an element with the same tag name.
  return html.replace(
    /<([a-z][a-z0-9]*)\b([^>]*?)\sdata-i18n="([^"]+)"([^>]*)>([\s\S]*?)<\/\1\s*>/g,
    (match, tag, before, key, after, content) => {
      if (new RegExp(`<${tag}[\\s>]`).test(content))
        throw new Error(`data-i18n="${key}" contains a nested <${tag}>`);
      return `<${tag}${before}${after}>${translation(dictionary, key)}</${tag}>`;
    },
  );
}

function translateAttributes(html, dictionary) {
  return html.replace(
    /<[a-z][^>]*\sdata-i18n-attr="([^"]+)"[^>]*>/g,
    (tag, spec) => {
      let result = tag;
      for (const pair of spec.split(';')) {
        const [name, key] = pair.split(':').map((part) => part.trim());
        const attribute = new RegExp(`(\\s${name}=")[^"]*(")`);
        if (!attribute.test(result))
          throw new Error(`Missing ${name} attribute for "${key}"`);
        result = result.replace(
          attribute,
          (_, start, end) =>
            `${start}${escapeAttribute(translation(dictionary, key))}${end}`,
        );
      }
      return result;
    },
  );
}

export function renderPage(html, { lang, route, dictionary, origin = '' }) {
  if (!languages.includes(lang)) throw new Error(`Unknown language "${lang}"`);
  let output = html;
  if (dictionary) {
    output = translateElements(output, dictionary);
    output = translateAttributes(output, dictionary);
  }
  output = output.replace(/\sdata-i18n(?:-attr)?="[^"]*"/g, '');
  output = output.replace(/(<html\b[^>]*\slang=")[^"]*"/, `$1${lang}"`);

  // Internal page links stay in the current language.
  output = output.replace(
    /(<a\b[^>]*\shref=")(\/[^"#?]*)([^"]*")/g,
    (match, start, path, rest) =>
      routes.has(path) ? `${start}${localizePath(path, lang)}${rest}` : match,
  );

  const other = lang === 'it' ? 'en' : 'it';
  output = output.replace(
    /<a([^>]*)\sdata-lang-switch([^>]*)>\s*<\/a\s*>/g,
    (_, before, after) =>
      `<a${before} href="${localizePath(route, other)}" hreflang="${other}" lang="${other}" aria-label="${switchLabels[other].label}"${after}>${switchLabels[other].text}</a>`,
  );

  const alternates = [
    ...languages.map(
      (code) =>
        `<link rel="alternate" hreflang="${code}" href="${origin}${localizePath(route, code)}" />`,
    ),
    `<link rel="alternate" hreflang="x-default" href="${origin}${route}" />`,
  ];
  return output.replace(
    /\n(\s*)<\/head>/,
    (_, indent) => `\n    ${alternates.join('\n    ')}\n${indent}</head>`,
  );
}

export function renderSourcePage(page, lang, origin = '') {
  if (!Object.hasOwn(pages, page)) throw new Error(`Unknown page "${page}"`);
  const html = readFileSync(new URL(page, siteDirectory), 'utf8');
  return renderPage(html, {
    lang,
    route: pages[page],
    dictionary: loadDictionary(lang),
    origin,
  });
}

// Writes every page in every language below the output directory URL.
export function renderSite(output, origin = '') {
  for (const lang of languages) {
    for (const page of Object.keys(pages)) {
      const target = new URL(
        `${localizePath('/', lang).slice(1)}${page}`,
        output,
      );
      mkdirSync(new URL('.', target), { recursive: true });
      writeFileSync(target, renderSourcePage(page, lang, origin));
    }
  }
}

// `node scripts/site-i18n.mjs <lang> <page>` prints one rendered page.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [lang, page] = process.argv.slice(2);
  process.stdout.write(renderSourcePage(page, lang));
}
