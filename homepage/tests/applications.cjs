const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  vm = require('node:vm');
function setup(fetch) {
  const nodes = {};
  const node = (id) =>
    (nodes[id] ??= {
      value: '',
      checked: false,
      hidden: true,
      disabled: false,
      textContent: '',
      focus() {},
      addEventListener(type, fn) {
        this[type] = fn;
      },
    });
  const referral = { checked: true, setCustomValidity() {} };
  const form = node('application-form');
  form.elements = { location: { value: 'padova' } };
  form.data = {
    email: 'reader@example.com',
    full_name: 'Example',
    referral: ['event', 'social'],
    updates: 'on',
    proposal: 'Idea',
  };
  form.querySelectorAll = (s) => (s === '[name="referral"]' ? [referral] : []);
  form.reportValidity = () => true;
  form.classList = { add() {}, remove() {} };
  form.setAttribute = (k, v) => {
    form[k] = v;
  };
  form.removeAttribute = (k) => {
    delete form[k];
  };
  class FormData {
    constructor(form) {
      this.data = form.data;
    }
    *[Symbol.iterator]() {
      for (const [k, v] of Object.entries(this.data))
        for (const value of Array.isArray(v) ? v : [v]) yield [k, value];
    }
    getAll(k) {
      const v = this.data[k];
      return Array.isArray(v) ? v : v ? [v] : [];
    }
    has(k) {
      return Object.hasOwn(this.data, k);
    }
  }
  let ids = 0;
  const events = {},
    timers = [];
  const context = {
    window: {
      addEventListener(k, fn) {
        events[k] = fn;
      },
    },
    document: {
      hidden: false,
      addEventListener(k, fn) {
        events[k] = fn;
      },
      querySelector: (s) => node(s.slice(1)),
      getElementById: node,
    },
    FormData,
    crypto: {
      randomUUID() {
        return `id-${++ids}`;
      },
    },
    fetch,
    AbortController,
    setTimeout,
    clearTimeout,
    setInterval(fn) {
      timers.push(fn);
      return timers.length;
    },
    clearInterval() {},
    Error,
    SyntaxError,
  };
  vm.runInNewContext(
    fs.readFileSync('homepage/apply/application.js', 'utf8'),
    context,
  );
  return {
    form,
    node,
    events,
    timers,
    submit: () => node('check-application').click(),
    resend: () => node('resend-confirmation').click(),
  };
}
(async () => {
  let resolve,
    calls = [];
  const ui = setup((url, options) => {
    calls.push(JSON.parse(options.body));
    return new Promise((r) => {
      resolve = r;
    });
  });
  const first = ui.submit();
  await ui.submit();
  assert.equal(calls.length, 1);
  assert.equal(ui.node('check-application').disabled, true);
  assert.deepEqual(calls[0].application.referral, ['event', 'social']);
  assert.equal(calls[0].application.updates, true);
  resolve({
    ok: true,
    json: async () => ({
      ok: true,
      receipt: 'receipt',
      email_confirmed: false,
    }),
  });
  await first;
  assert(
    ui.node('application-status').textContent.includes('confirm your email'),
  );
  assert.equal(ui.node('resend-confirmation').hidden, false);
  const again = ui.resend();
  resolve({
    ok: true,
    json: async () => ({
      ok: true,
      receipt: 'receipt',
      email_confirmed: false,
    }),
  });
  await again;
  assert.equal(calls[1].submission_id, calls[0].submission_id);
  ui.form.data.proposal = 'Different idea';
  const changed = ui.submit();
  resolve({
    ok: true,
    json: async () => ({
      ok: true,
      receipt: 'receipt',
      email_confirmed: false,
    }),
  });
  await changed;
  assert.notEqual(calls[2].submission_id, calls[0].submission_id);
  let retried = [];
  const failed = setup(async (url, options) => {
    retried.push(JSON.parse(options.body));
    return { ok: false, status: 503, json: async () => ({}) };
  });
  await failed.submit();
  await failed.submit();
  assert.equal(retried[0].submission_id, retried[1].submission_id);
  assert.equal(failed.form.data.proposal, 'Idea');
  assert.equal(failed.node('check-application').disabled, false);
  let isConfirmed = false;
  const live = setup(async (url) => ({
    ok: true,
    json: async () =>
      url.endsWith('/status')
        ? { ok: true, email_confirmed: isConfirmed }
        : { ok: true, receipt: 'receipt', email_confirmed: isConfirmed },
  }));
  await live.submit();
  assert.equal(live.node('resend-confirmation').hidden, false);
  isConfirmed = true;
  await live.events.focus();
  assert.equal(
    live.node('resend-confirmation').hidden,
    true,
    'returning to the form hides resend after confirmation',
  );
  assert(
    live.node('application-status').textContent.includes('Email confirmed'),
  );
  await live.resend();
  assert.equal(
    live.node('resend-confirmation').hidden,
    true,
    'submitting an already-confirmed application never shows resend',
  );
  console.log(
    'Passed: application retries and confirmation status hide resend without clearing answers.',
  );

  let confirmRequests = 0;
  const controls = {
    '#confirm-email': {
      addEventListener(k, fn) {
        this[k] = fn;
      },
    },
    '#resend-link': {
      hidden: false,
      addEventListener(k, fn) {
        this[k] = fn;
      },
    },
    '#confirmation-status': {},
  };
  const ctx = {
    URLSearchParams,
    location: { hash: '#token=' + 'a'.repeat(43), pathname: '/apply/confirm/' },
    history: { replaceState() {} },
    window: { addEventListener() {} },
    document: { hidden: false, querySelector: (s) => controls[s] },
    fetch: async (url) => {
      if (url.endsWith('/confirm')) confirmRequests++;
      return {
        ok: true,
        json: async () =>
          url.endsWith('/status')
            ? { ok: true, email_confirmed: false }
            : { ok: true },
      };
    },
    AbortController,
    setTimeout,
    clearTimeout,
    setInterval() {
      return 1;
    },
    clearInterval() {},
  };
  vm.runInNewContext(
    fs.readFileSync('homepage/apply/confirm/confirm.js', 'utf8'),
    ctx,
  );
  assert.equal(confirmRequests, 0, 'page load does not verify');
  await controls['#confirm-email'].click();
  assert.equal(confirmRequests, 1);
  assert(
    controls['#confirmation-status'].textContent.includes(
      'awaiting staff review',
    ),
  );
  assert.equal(controls['#confirm-email'].hidden, true);
  assert.equal(
    controls['#resend-link'].hidden,
    true,
    'successful confirmation hides an existing resend button',
  );
  await controls['#resend-link'].click();
  assert.equal(confirmRequests, 1);
  // Opening a previously used link checks status without trying to verify again.
  ctx.fetch = async () => ({
    ok: true,
    json: async () => ({ ok: true, email_confirmed: true }),
  });
  controls['#resend-link'].hidden = false;
  vm.runInNewContext(
    fs.readFileSync('homepage/apply/confirm/confirm.js', 'utf8'),
    { ...ctx },
  );
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(
    controls['#resend-link'].hidden,
    true,
    'previously confirmed links hide resend on load',
  );
  console.log(
    'Passed: confirmation requires an explicit click and never claims staff approval.',
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
