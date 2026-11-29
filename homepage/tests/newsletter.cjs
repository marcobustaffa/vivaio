const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function setup(fetch) {
  const email = { value: ' reader@example.com ', addEventListener() {} };
  const status = { hidden: true };
  const button = { textContent: 'Subscribe' };
  const form = {
    querySelector() {
      return button;
    },
    reportValidity() {
      return true;
    },
    addEventListener(type, fn) {
      this[type] = fn;
    },
    setAttribute(name, value) {
      this[name] = value;
    },
    removeAttribute(name) {
      delete this[name];
    },
  };
  const elements = {
    '#newsletter-form': form,
    '#newsletter-email': email,
    '#newsletter-status': status,
  };
  vm.runInNewContext(fs.readFileSync('homepage/newsletter.js', 'utf8'), {
    document: { querySelector: (s) => elements[s] },
    fetch,
    AbortController,
    setTimeout,
    clearTimeout,
    Error,
    SyntaxError,
  });
  return {
    form,
    email,
    status,
    button,
    submit: () => form.submit({ preventDefault() {} }),
  };
}
(async () => {
  let resolveRequest,
    calls = 0;
  const ui = setup((path, options) => {
    calls++;
    assert.equal(path, '/api/newsletter');
    assert.equal(JSON.parse(options.body).email, 'reader@example.com');
    return new Promise((resolve) => {
      resolveRequest = resolve;
    });
  });
  const pending = ui.submit();
  assert.equal(ui.button.disabled, true);
  assert.equal(ui.email.readOnly, true);
  assert(!ui.status.textContent.includes('You’re subscribed'));
  await ui.submit();
  assert.equal(calls, 1, 'repeated submit during save is ignored');
  resolveRequest({ ok: true, json: async () => ({ ok: true }) });
  await pending;
  assert(ui.status.textContent.includes('You’re subscribed'));
  assert.equal(ui.email.value, '');
  assert.equal(ui.button.disabled, false);
  assert.equal(ui.email.readOnly, false);
  for (const code of [400, 429, 503]) {
    const failed = setup(async () => ({
      ok: false,
      status: code,
      json: async () => ({ error: 'server error' }),
    }));
    await failed.submit();
    assert.equal(failed.email.value, 'reader@example.com');
    assert(!failed.status.textContent.includes('You’re subscribed'));
    assert.equal(failed.button.disabled, false);
  }
  for (const error of [
    new TypeError('Failed to fetch'),
    new SyntaxError('Invalid JSON'),
    Object.assign(new Error(), { name: 'AbortError' }),
  ]) {
    const failed = setup(async () => {
      throw error;
    });
    await failed.submit();
    assert.equal(failed.email.value, 'reader@example.com');
    assert(failed.status.textContent.length > 10);
    assert.equal(failed.button.disabled, false);
  }
  console.log(
    'Passed: newsletter loading, success, errors, retry and duplicate-submit guard.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
