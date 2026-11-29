const fs = require('node:fs'),
  vm = require('node:vm'),
  assert = require('node:assert/strict');
let stored = null;
const elements = {},
  properties = {},
  handlers = {};
const keys = ['paper', 'ink', 'signal', 'leaf', 'muted'];
function element(selector) {
  return (elements[selector] ??= {
    dataset: {},
    textContent: selector.startsWith('label') ? 'Color' : '',
    hidden: true,
    setAttribute(k, v) {
      this[k] = v;
    },
    addEventListener(k, v) {
      this[k] = v;
    },
    querySelector() {
      return element(selector + ' span');
    },
  });
}
const collections = {};
for (const [selector, field, values] of [
  ['[data-color-key]', 'colorKey', keys],
  ['[data-hex-key]', 'hexKey', keys],
  ['[data-lock-key]', 'lockKey', keys],
  ['[data-mode-choice]', 'modeChoice', ['light', 'dark']],
  [
    '[data-board-choice]',
    'boardChoice',
    ['urban', 'leaf', 'sprout', 'diamond'],
  ],
])
  collections[selector] = values.map((k) =>
    Object.assign(element(selector + k), { dataset: { [field]: k } }),
  );
for (const key of keys) {
  elements[`[data-color-key="${key}"]`] =
    collections['[data-color-key]'][keys.indexOf(key)];
  elements[`[data-hex-key="${key}"]`] =
    collections['[data-hex-key]'][keys.indexOf(key)];
}
const root = {
  dataset: { board: 'urban', type: 'brandboard' },
  style: {
    setProperty(k, v) {
      properties[k] = v;
    },
    removeProperty(k) {
      delete properties[k];
    },
  },
};
const context = {
  console,
  document: {
    documentElement: root,
    querySelector: element,
    querySelectorAll(s) {
      return collections[s] || [];
    },
    addEventListener(k, v) {
      (handlers[k] ??= []).push(v);
    },
  },
  window: {
    matchMedia() {
      return { matches: false };
    },
  },
  localStorage: {
    getItem() {
      return stored;
    },
    setItem(k, v) {
      stored = v;
    },
  },
  getComputedStyle() {
    return {
      getPropertyValue(k) {
        return (
          properties[k] ||
          {
            '--paper': root.dataset.mode === 'dark' ? '#050505' : '#ffffff',
            '--ink': root.dataset.mode === 'dark' ? '#ffffff' : '#050505',
            '--signal': '#bbfa3a',
            '--leaf': '#bbfa3a',
            '--muted': root.dataset.mode === 'dark' ? '#b5b5b5' : '#606060',
          }[k]
        );
      },
    };
  },
};
element('.style-lab').hidden = false;
vm.createContext(context);
vm.runInContext(fs.readFileSync('homepage/script.js', 'utf8'), context);
assert.equal(root.dataset.type, 'modern');
const value = (k) => context.getComputedStyle().getPropertyValue('--' + k);
const shuffle = () => element('#generate-palette').click();
for (const mode of collections['[data-mode-choice]']) {
  mode.click();
  for (let i = 0; i < 100; i++) {
    const previous = keys.map(value);
    shuffle();
    keys.forEach((k, j) => assert.notEqual(value(k), previous[j]));
    assert(
      vm.runInContext(
        "contrast(getComputedStyle(root).getPropertyValue('--ink'),getComputedStyle(root).getPropertyValue('--paper')) >= 4.5",
        context,
      ),
    );
  }
}
for (const lock of collections['[data-lock-key]']) {
  lock.click();
  const fixed = value(lock.dataset.lockKey);
  for (let i = 0; i < 10; i++) {
    shuffle();
    assert.equal(value(lock.dataset.lockKey), fixed);
  }
}
const allLocked = keys.map(value);
shuffle();
assert.deepEqual(keys.map(value), allLocked);
assert.match(element('#palette-status').textContent, /All colors are locked/);
assert.equal(
  vm.runInContext(
    'Object.values(colorLocks.dark).filter(Boolean).length',
    context,
  ),
  4,
);
let prevented = false;
const event = {
  code: 'Space',
  target: {
    closest() {
      return null;
    },
  },
  preventDefault() {
    prevented = true;
  },
};
handlers.keydown.forEach((f) => f(event));
assert(prevented);
for (const override of [
  {
    target: {
      closest() {
        return {};
      },
    },
  },
  { repeat: true },
  { ctrlKey: true },
  { isComposing: true },
]) {
  prevented = false;
  handlers.keydown.forEach((f) => f({ ...event, ...override }));
  assert(!prevented);
}
element('.style-lab').hidden = true;
prevented = false;
handlers.keydown.forEach((f) => f(event));
assert(!prevented);
const previousLocks = vm.runInContext(
  'JSON.stringify(colorLocks.dark)',
  context,
);
collections['[data-mode-choice]'][0].click();
assert.equal(
  vm.runInContext('JSON.stringify(colorLocks.dark)', context),
  previousLocks,
);
element('#reset-colors').click();
assert.equal(
  vm.runInContext('JSON.stringify(colorLocks.light)', context),
  '{}',
);
assert.equal(
  vm.runInContext('JSON.stringify(colorLocks.dark)', context),
  previousLocks,
);
// Simulate stale saved palettes from the previous release and reload the application.
stored = JSON.stringify({
  board: 'urban',
  type: 'brandboard',
  mode: 'dark',
  colors: { dark: { paper: '#ff0000', signal: '#00ff00' } },
  locks: { dark: { paper: true } },
});
vm.runInContext(
  fs.readFileSync('homepage/script.js', 'utf8'),
  vm.createContext({ ...context }),
);
assert.equal(root.dataset.board, 'leaf');
assert.equal(root.dataset.type, 'modern');
assert.equal(root.dataset.mode, 'light');
assert.equal(value('paper'), '#ffffff');
assert.equal(value('ink'), '#050505');
assert.equal(value('muted'), '#606060');
assert.equal(value('signal'), '#bbfa3a');
assert.equal(element('[data-lock-key]paper')['aria-pressed'], 'false');
assert.equal(JSON.parse(stored).colors, undefined);
// Choices made after adopting Natura Urbana still persist.
collections['[data-board-choice]'][0].click();
vm.runInContext(
  fs.readFileSync('homepage/script.js', 'utf8'),
  vm.createContext({ ...context }),
);
assert.equal(root.dataset.board, 'urban');
assert.equal(JSON.parse(stored).direction, 'natura-urbana');
assert.equal(JSON.parse(stored).palette, 'original-natura-v1');
collections['[data-mode-choice]'][1].click();
vm.runInContext(
  fs.readFileSync('homepage/script.js', 'utf8'),
  vm.createContext({ ...context }),
);
assert.equal(root.dataset.mode, 'dark');
assert.equal(value('paper'), '#050505');
assert.equal(value('signal'), '#bbfa3a');
console.log(
  'Passed: 200 palettes, contrast, every unlocked color changes, each lock, all-locked state, per-mode session state and original palette on reload, reset, Space and editable/modifier/repeat guards.',
);

// Accent edits, shuffling, locks and reset stay consistent across modes.
const modes = collections['[data-mode-choice]'];
modes[0].click();
element('#reset-colors').click();
const accentInput = element('[data-color-key="signal"]');
accentInput.input({ target: { value: '#ef7b45' } });
assert.equal(value('signal'), '#ef7b45');
modes[1].click();
assert.equal(value('signal'), '#ef7b45');
const accentHex = element('[data-hex-key="signal"]');
accentHex.change({ target: { value: '#BBFA3A' } });
modes[0].click();
assert.equal(value('signal'), '#bbfa3a');
shuffle();
const shuffledAccent = value('signal');
modes[1].click();
assert.equal(value('signal'), shuffledAccent);
const accentLock = element('[data-lock-key]signal');
accentLock.click();
modes[0].click();
assert.equal(accentLock['aria-pressed'], 'true');
shuffle();
assert.equal(value('signal'), shuffledAccent);
element('#reset-colors').click();
assert.equal(value('signal'), '#bbfa3a');
modes[1].click();
assert.equal(value('signal'), '#bbfa3a');
assert.equal(accentLock['aria-pressed'], 'false');
console.log(
  'Passed: shared accent picker/hex edits, shuffle, lock, reset and mode switching.',
);
