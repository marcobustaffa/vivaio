const root = document.documentElement;
const styleLab = document.querySelector('.style-lab');
const panel = document.querySelector('#lab-panel');
const toggle = document.querySelector('.lab-toggle');
const motion = document.querySelector('#motion-toggle');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
motion.checked = !reduced.matches;
root.dataset.motion = motion.checked ? 'on' : 'off';
const boards = {
  urban: {
    name: 'Urban / Arrow',
    description: 'Forward motion. Sharp angles. Poster energy.',
    logo: '<svg class="evolution-logo board-logo" viewBox="0 0 435 94" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(12 0) skewX(-14)"><path d="M10 9L45 85L82 9M102 9V85M122 9L158 85L195 9M184 85L223 9L262 85M282 9V85M342 9H368Q393 9 393 34V60Q393 85 368 85H342Q317 85 317 60V34Q317 9 342 9Z"/></g><path d="M392 5H421V32" stroke="var(--signal)"/></g></svg>',
  },
  leaf: {
    name: 'Natura urbana',
    description: 'An open leaf. Organic curves. Room to grow.',
    logo: '<svg class="evolution-logo board-logo" viewBox="0 0 400 94" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9L43 85L81 9"/><path d="M100 9V85"/><path d="M119 9L157 85L195 9"/><path d="M183 85L222 9L261 85"/><path d="M280 9V85"/><path d="M307 85V65Q307 9 363 9H393V29Q393 85 337 85Z" stroke="var(--signal)"/></g></svg>',
  },
  sprout: {
    name: 'Germoglio',
    description: 'A small sprout. Bold ideas. Human beginnings.',
    logo: '<svg class="evolution-logo board-logo" viewBox="0 0 435 94" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9L43 85L81 9M100 9V85M119 9L157 85L195 9M183 85L222 9L261 85M280 9V85"/><circle cx="354" cy="47" r="40"/><path d="M210 69Q209 43 236 44Q236 70 210 69Z" fill="var(--signal)" stroke="none"/></g></svg>',
  },
  diamond: {
    name: 'Ecosistema',
    description: 'A seed inside a diamond. People connected.',
    logo: '<svg class="evolution-logo board-logo" viewBox="0 0 435 94" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9L43 85L81 9M100 9V85M119 9L157 85L195 9M183 85L222 9L261 85M280 9V85M350 5L391 47L350 89L309 47Z"/><path d="M347 68Q345 45 370 43Q369 66 347 68Z" fill="var(--signal)" stroke="none"/></g></svg>',
  },
};
const storageKey = 'vivaio-board-presets-v1';
const selectedDirection = 'natura-urbana';
const typographyVersion = 'modern-sans-v1';
const paletteVersion = 'original-natura-v1';
root.dataset.type = 'modern';
root.dataset.board = 'leaf';
root.dataset.mode = 'light';
const colorKeys = ['paper', 'ink', 'signal', 'leaf', 'muted'];
let customColors = { light: {}, dark: {} };
let colorLocks = { light: {}, dark: {} };
let customAccent;
let accentLocked = false;
const isColorLocked = (key, mode = root.dataset.mode) =>
  key === 'signal' ? accentLocked : !!colorLocks[mode][key];
function setCustomColor(key, value, mode = root.dataset.mode) {
  if (key === 'signal') customAccent = value;
  else customColors[mode][key] = value;
}
const validColor = (value) =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
  if (
    saved &&
    saved.direction === selectedDirection &&
    Object.hasOwn(boards, saved.board)
  )
    root.dataset.board = saved.board;
  if (
    saved &&
    saved.typography === typographyVersion &&
    ['brandboard', 'editorial', 'modern'].includes(saved.type)
  )
    root.dataset.type = saved.type;
  if (
    saved &&
    saved.palette === paletteVersion &&
    ['light', 'dark'].includes(saved.mode)
  )
    root.dataset.mode = saved.mode;
} catch {
  // The default appearance works when local storage is unavailable.
}
function applyColors() {
  for (const key of colorKeys) root.style.removeProperty(`--${key}`);
  for (const [key, value] of Object.entries(customColors[root.dataset.mode]))
    root.style.setProperty(`--${key}`, value);
  if (customAccent) root.style.setProperty('--signal', customAccent);
  const computed = getComputedStyle(root);
  const accent = computed.getPropertyValue('--signal').trim();
  root.style.setProperty(
    '--on-accent',
    contrast(accent, '#050505') > contrast(accent, '#ffffff')
      ? '#050505'
      : '#ffffff',
  );
  for (const key of colorKeys) {
    const value = computed.getPropertyValue(`--${key}`).trim();
    document.querySelector(`[data-color-key="${key}"]`).value = value;
    document.querySelector(`[data-hex-key="${key}"]`).value = value;
  }
}
function sync() {
  const key = Object.hasOwn(boards, root.dataset.board)
    ? root.dataset.board
    : 'leaf';
  root.dataset.board = key;
  root.dataset.theme = 'brandboard';
  applyColors();
  document.querySelectorAll('[data-lock-key]').forEach((button) => {
    const locked = isColorLocked(button.dataset.lockKey);
    const name = document.querySelector(
      `label[for="color-${button.dataset.lockKey}"]`,
    ).textContent;
    button.setAttribute('aria-pressed', String(locked));
    button.setAttribute(
      'aria-label',
      `${locked ? 'Unlock' : 'Lock'} ${name.toLowerCase()}`,
    );
    button.title = `${locked ? 'Unlock' : 'Lock'} ${name.toLowerCase()}`;
    button.querySelector('span').textContent = locked ? '◆' : '◇';
  });
  document.querySelectorAll('.wordmark, .hero-logo').forEach((mark) => {
    mark.innerHTML = boards[key].logo;
  });
  document
    .querySelectorAll('[data-board-choice]')
    .forEach((button) =>
      button.setAttribute(
        'aria-pressed',
        String(button.dataset.boardChoice === key),
      ),
    );
  document.querySelector('#board-description').textContent =
    boards[key].description;
  document.querySelector('#board-reference').href = `brand-boards/${key}.jpeg`;
  document.querySelector('#type-select').value = root.dataset.type || 'modern';
  document
    .querySelectorAll('[data-mode-choice]')
    .forEach((button) =>
      button.setAttribute(
        'aria-pressed',
        String(button.dataset.modeChoice === root.dataset.mode),
      ),
    );
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(
    root,
  )
    .getPropertyValue('--paper')
    .trim();
  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        palette: paletteVersion,
        typography: typographyVersion,
        direction: selectedDirection,
        board: key,
        type: root.dataset.type || 'modern',
        mode: root.dataset.mode,
      }),
    );
  } catch {
    // The default appearance works when local storage is unavailable.
  }
}
sync();
toggle.addEventListener('click', () => {
  panel.hidden = !panel.hidden;
  toggle.setAttribute('aria-expanded', String(!panel.hidden));
  toggle.querySelector('.toggle-sign').textContent = panel.hidden ? '+' : '−';
});
document.querySelectorAll('[data-board-choice]').forEach((button) =>
  button.addEventListener('click', () => {
    root.dataset.board = button.dataset.boardChoice;
    sync();
  }),
);
document.querySelector('#type-select').addEventListener('change', (event) => {
  root.dataset.type = event.target.value;
  sync();
});
document.querySelectorAll('[data-mode-choice]').forEach((button) =>
  button.addEventListener('click', () => {
    root.dataset.mode = button.dataset.modeChoice;
    sync();
  }),
);
function updateColor(key, value) {
  if (!colorKeys.includes(key) || !validColor(value)) return;
  setCustomColor(key, value.toLowerCase());
  sync();
}
document
  .querySelectorAll('[data-color-key]')
  .forEach((input) =>
    input.addEventListener('input', (event) =>
      updateColor(input.dataset.colorKey, event.target.value),
    ),
  );
document.querySelectorAll('[data-hex-key]').forEach((input) =>
  input.addEventListener('change', (event) => {
    if (validColor(event.target.value))
      updateColor(input.dataset.hexKey, event.target.value);
    else sync();
  }),
);
document.querySelectorAll('[data-lock-key]').forEach((button) =>
  button.addEventListener('click', () => {
    const key = button.dataset.lockKey;
    const locked = !isColorLocked(key);
    if (key === 'signal') accentLocked = locked;
    else colorLocks[root.dataset.mode][key] = locked;
    if (locked)
      setCustomColor(
        key,
        getComputedStyle(root).getPropertyValue(`--${key}`).trim(),
      );
    sync();
  }),
);
document.querySelector('#reset-colors').addEventListener('click', () => {
  customColors[root.dataset.mode] = {};
  colorLocks[root.dataset.mode] = {};
  customAccent = undefined;
  accentLocked = false;
  sync();
  document.querySelector('#palette-status').textContent =
    'Default colors restored. Shared accent reset for both modes. All colors unlocked for this mode.';
});
function luminance(hex) {
  const rgb = hex
    .slice(1)
    .match(/.{2}/g)
    .map((value) => parseInt(value, 16) / 255)
    .map((value) =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
    );
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
function contrast(a, b) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}
function hslHex(hue, saturation, lightness) {
  const s = saturation / 100,
    l = lightness / 100;
  const a = s * Math.min(l, 1 - l);
  const channel = (n) => {
    const k = (n + hue / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}
function generatePalette() {
  const mode = root.dataset.mode;
  const unlocked = colorKeys.filter((key) => !isColorLocked(key, mode));
  const status = document.querySelector('#palette-status');
  if (!unlocked.length) {
    status.textContent = 'All colors are locked. Unlock a color to shuffle.';
    return;
  }
  const computed = getComputedStyle(root);
  const current = Object.fromEntries(
    colorKeys.map((key) => [
      key,
      computed.getPropertyValue(`--${key}`).trim().toLowerCase(),
    ]),
  );
  const hue = Math.floor(Math.random() * 360);
  const next = { ...current };
  // Generate the background first, then tune text against the actual (possibly locked) background.
  for (const key of ['paper', 'ink', 'muted', 'signal', 'leaf']) {
    if (!unlocked.includes(key)) continue;
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < 180; i++) {
      const h =
        (hue +
          (key === 'signal' ? 65 : key === 'leaf' ? 25 : 0) +
          Math.floor(Math.random() * 35)) %
        360;
      let l =
        key === 'paper'
          ? mode === 'dark'
            ? 5 + Math.random() * 12
            : 90 + Math.random() * 8
          : key === 'signal'
            ? 35 + Math.random() * 40
            : key === 'leaf'
              ? 35 + Math.random() * 35
              : Math.random() * 100;
      const color = hslHex(
        h,
        key === 'paper'
          ? 8 + Math.random() * 20
          : key === 'ink' || key === 'muted'
            ? 8 + Math.random() * 25
            : 40 + Math.random() * 45,
        l,
      );
      if (color === current[key]) continue;
      let score = 1;
      if (key === 'paper') {
        const fixedText = ['ink', 'muted'].filter((k) =>
          isColorLocked(k, mode),
        );
        score = fixedText.length
          ? Math.min(...fixedText.map((k) => contrast(color, current[k])))
          : 1;
      } else if (key === 'ink' || key === 'muted')
        score = contrast(color, next.paper);
      if (score > bestScore) {
        best = color;
        bestScore = score;
      }
      if (
        (key !== 'ink' && key !== 'muted' && key !== 'paper') ||
        score >= (key === 'muted' ? 4.5 : 7)
      )
        break;
    }
    next[key] = best || hslHex((hue + 180) % 360, 50, 50);
  }
  for (const key of unlocked) setCustomColor(key, next[key], mode);
  sync();
  const readable =
    contrast(next.ink, next.paper) >= 4.5 &&
    contrast(next.muted, next.paper) >= 4.5;
  status.textContent = `${unlocked.length} colors shuffled. ${colorKeys.length - unlocked.length} locked.${readable ? '' : ' Some locked colors limit text contrast.'}`;
}
document
  .querySelector('#generate-palette')
  .addEventListener('click', generatePalette);
document.addEventListener('keydown', (event) => {
  if (styleLab.hidden) return;
  if (event.code !== 'Space' && event.key !== ' ') return;
  if (
    event.repeat ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.shiftKey ||
    event.isComposing ||
    event.defaultPrevented
  )
    return;
  if (
    event.target?.closest?.(
      'input, textarea, select, button, a, summary, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="textbox"], [role="slider"], [role="combobox"]',
    )
  )
    return;
  event.preventDefault();
  generatePalette();
});
motion.addEventListener('change', () => {
  root.dataset.motion = motion.checked ? 'on' : 'off';
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !panel.hidden) {
    toggle.click();
    toggle.focus();
  }
});
if ('IntersectionObserver' in window && !reduced.matches) {
  const observer = new IntersectionObserver(
    (entries) =>
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      }),
    { threshold: 0.08 },
  );
  document
    .querySelectorAll(
      '.section-heading, .intro > div, .offerings article, .roots > div',
    )
    .forEach((element) => {
      element.classList.add('reveal');
      observer.observe(element);
    });
}
