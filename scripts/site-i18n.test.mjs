import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  loadDictionary,
  pages,
  renderPage,
  renderSourcePage,
} from './site-i18n.mjs';

const dictionary = loadDictionary('it');
const sources = Object.keys(pages).map((page) =>
  readFileSync(new URL(`../homepage/${page}`, import.meta.url), 'utf8'),
);

describe('site translations', () => {
  it('has an Italian entry for every marked text and no unused entries', () => {
    const used = new Set();
    for (const html of sources) {
      for (const [, key] of html.matchAll(/\sdata-i18n="([^"]+)"/g))
        used.add(key);
      for (const [, spec] of html.matchAll(/\sdata-i18n-attr="([^"]+)"/g))
        for (const pair of spec.split(';')) used.add(pair.split(':')[1]);
    }
    expect([...used].filter((key) => !(key in dictionary))).toEqual([]);
    expect(Object.keys(dictionary).filter((key) => !used.has(key))).toEqual([]);
  });

  it('renders every page in both languages without leftover markers', () => {
    for (const page of Object.keys(pages)) {
      for (const lang of ['it', 'en']) {
        const html = renderSourcePage(page, lang);
        expect(html).toMatch(new RegExp(`<html[^>]*\\slang="${lang}"`));
        expect(html).not.toMatch(/data-i18n|data-lang-switch/);
        expect(html).toContain(`hreflang="x-default"`);
      }
    }
  });

  it('keeps links in the current language and switches to the other one', () => {
    const source =
      '<html lang="en"><head>\n  </head><nav><a class="nav-lang" data-lang-switch></a>' +
      '<a href="/event/" data-i18n="events">Events</a><a href="/images/x.jpg">x</a>' +
      '<a href="/#join">Join</a></nav></html>';
    const italian = renderPage(source, {
      lang: 'it',
      route: '/',
      dictionary: { events: 'Eventi' },
    });
    expect(italian).toContain('<a href="/event/">Eventi</a>');
    expect(italian).toContain('href="/en/" hreflang="en" lang="en"');
    const english = renderPage(source, { lang: 'en', route: '/' });
    expect(english).toContain('<a href="/en/event/">Events</a>');
    expect(english).toContain('<a href="/images/x.jpg">');
    expect(english).toContain('<a href="/en/#join">');
    expect(english).toContain('href="/" hreflang="it" lang="it"');
  });

  it('translates attributes and rejects missing or ambiguous entries', () => {
    const tag = '<img data-i18n-attr="alt:photo" alt="A photo" />';
    expect(
      renderPage(tag, {
        lang: 'it',
        route: '/',
        dictionary: { photo: 'Foto' },
      }),
    ).toBe('<img alt="Foto" />');
    expect(() =>
      renderPage(tag, { lang: 'it', route: '/', dictionary: {} }),
    ).toThrow('Missing translation for "photo"');
    expect(() =>
      renderPage('<p data-i18n="x">a <p>b</p></p>', {
        lang: 'it',
        route: '/',
        dictionary: { x: 'y' },
      }),
    ).toThrow('nested <p>');
  });
});
