# Vivaio homepage exploration

A standalone, buildless homepage concept. It leaves the existing `dist/` application untouched.

Preview from the repository root:

```sh
python3 homepage/serve.py
```

Open http://localhost:4173. The preview serves directly from `homepage/` with browser caching disabled, so refreshing loads the latest HTML, CSS, and JavaScript. The floating “Explore the look” control compares four brand boards, plus editorial serif and modern sans typography. Palette/type choices persist in browser storage. Motion honors the system preference and can be disabled. Google Fonts load remotely; local fallback fonts work offline.

The homepage newsletter area offers event updates separately from membership. Its local form now sends valid signups to `POST /api/newsletter`, which immediately saves the email in Supabase as subscribed. Membership applications go through /apply/, are stored locally, and require email confirmation followed by staff approval. Start local Supabase before launching `serve.py`; backend credentials are discovered locally and never sent to the browser. English copy follows the original brief; localization can follow the visual direction review.

## Shared preview

Published with the Sites plugin at https://vivaio-padova-preview.tiny-hill-0010.chatgpt.site (anyone with the link).

The isolated hosting checkout is `../site-preview/`; its `.openai/hosting.json` retains the Site identity. It contains only the homepage files, excluding the main workspace environment, database files, and brand board references. To update the hosted version, copy the three homepage files to `../site-preview/dist/`, then use the Sites source workflow and publish the resulting saved version.

The style explorer now offers four presets matching `assets/brand_boards`: Urban / Arrow, Natura urbana, Germoglio, and Ecosistema. Logos are SVG reconstructions from the supplied boards, rather than production master artwork. Presets change both wordmarks and page details; typography remains independently adjustable. The explorer links to each unmodified source board. Preferences use the `vivaio-board-presets-v1` browser storage key.

Custom colors in Explore the look support native pickers and hex entry for background, text, accent, secondary, and muted text. The accent color and its lock are shared by light and dark modes. Reset restores the shared accent and the current mode’s other colors; brand changes preserve custom colors. Accent text switches between light and dark to suit the selected accent.

Press Space outside interactive controls, or use Shuffle palette, to generate coordinated colors. Locked colors remain exactly unchanged; each unlocked color changes. Accent locking applies to both modes; other locks are separate. Reset palette and locks restores the shared accent and clears the current mode’s other colors and locks. Text candidates favor readable contrast; locked combinations can constrain contrast and trigger an explanatory status message. Run `node homepage/tests/palette.cjs` for generator/lock/keyboard regression checks.

Reload behavior: custom palettes and color locks now last only for the current page session. Reload restores the original brand colors and unlocks all colors, while retaining board, typography, and appearance preferences. Old saved palettes are ignored and removed from the persisted preferences. The accent stays the same across light and dark modes, including picker edits and shuffling; other palette colors remain separate while the page is open.

Natura Urbana is the selected default direction. The hero centers a large leaf wordmark above a compact headline and the “A little more about us” link. Its eyebrow, supporting copy, primary button, and side decorations have been removed. Older explorer preferences migrate once to Natura Urbana; subsequent board, type, and appearance choices still persist.

Navigation links to `/apply/` and `/event/`. The event route has Upcoming/Past tabs and a simple date-rail layout. The application page is a community application modeled on the SPC residency questions, with wording adapted to Vivaio. Event and Apply remain visible on mobile.

Local navigation uses “Events”. Modern sans is the default typography; older typography preferences migrate once, and future explorer selections persist. Board changes preserve the selected font. These changes are local-only until publication is requested.

The application has personal details, referral sources, prior work, exploration plans, availability, collaborators, and optional updates/notes. Required answers, conditional fields, progress, 1,000-character work-answer counters, and reset work in the browser. Submit application validates and saves answers to local Supabase, then sends a confirmation message to the local Mailpit inbox. Email confirmation is required before staff review and acceptance in Studio. Answers and retry IDs are not persisted in browser storage on reload.

Local typography now uses 18px body/form text, 16px desktop navigation, larger responsive headings, and readable supporting labels throughout. The explorer grows to accommodate its larger controls.

Current local palette follows the supplied Vivaio Talks poster: near-black `#050505`, white `#FFFFFF`, and sampled lime `#BBFA3A`. Light mode uses white surfaces and black text; dark mode reverses them. Both modes share the same lime accent and use neutral grays for supporting text, borders, and surfaces. Fonts, layouts, and the existing mode preference are retained.

The three numbered homepage sections are replaced by “What happens at Vivaio”: a sticky topic index beside three scrolling stories (Talent Density, Social Scaffolding, Live Programming). The index follows scrolling and supports direct fragment links. Mobile uses a wrapping topic menu. Original #idea and #grow links remain valid. Photographs are illustrative stock imagery, not photographs of Vivaio events; sources and credits are in images/credits.json. This change is local-only.

Upcoming stories in What happens at Vivaio start subtly faded and blurred, becoming fully clear as they approach the reading position. The current story and keyboard-focused controls remain clear. Reduced-motion preferences and the Gentle motion toggle disable the effect. Without JavaScript all stories remain fully visible.

The former join call-to-action is now “Stay in the loop”: a newsletter email input and Subscribe button, with explicit wording that subscribing is separate from becoming a member. The existing #join anchor is retained. The local newsletter is connected to Supabase through the development server. It shows loading, success, and retryable errors, and repeated signups reuse the existing record. The shared hosted preview has not been updated with this backend.

The local Events page uses Upcoming/Past tabs, a thin date rail, and readable rectangular cards. Dates, times, descriptions, and venues are retained. Upcoming events sort earliest first; past events sort latest first. Tabs support arrow keys, Home/End, and direct event fragment links. There is no nested scrolling or blur. Vivaio Talks uses the supplied event poster, displayed uncropped with a full-resolution preview in a centered dialog. Past events retain their typographic graphics. The next event is Vivaio Talks on 10 December 2026 from 18:00 to 20:00 Padova time, at Metodo Zero, with Fabio d’Alessi (CIO and co-founder of M31 Incubator). Entry is free with registration on [Luma](https://luma.com/2jeo6pls). The event moves to Past once it ends at 20:00 Padova time. No event-registration backend is connected.

## Languages

Italian is served at `/` and English under `/en/` (for example `/event/` and `/en/event/`). The HTML in `homepage/` is the English source. Elements marked `data-i18n="key"` take their Italian content from `homepage/i18n/it.json`; `data-i18n-attr="alt:key"` translates attributes such as `alt`, `content`, `placeholder` and `aria-label`. A marked element must not contain another element with the same tag. Copy that stays the same in both languages, such as the English payoffs, has no marker.

`scripts/site-i18n.mjs` renders the pages: it sets `lang`, keeps internal links in the current language, fills the `data-lang-switch` link in the header and adds `hreflang` alternates. `serve.py` renders on every request, and `scripts/build-netlify.mjs` writes both languages into `netlify-public/`. Client scripts pick their messages from `document.documentElement.lang`. Run `npx vitest run scripts/site-i18n.test.mjs` to check that every marker has a translation and no translation is unused.
