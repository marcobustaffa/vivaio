const token = new URLSearchParams(location.hash.slice(1)).get('token');
history.replaceState(null, '', location.pathname);
const button = document.querySelector('#confirm-email');
const resend = document.querySelector('#resend-link');
const confirmationStatus = document.querySelector('#confirmation-status');
let confirmed = false;
let checking = false;
let timer = null;
const channel =
  typeof BroadcastChannel === 'function'
    ? new BroadcastChannel('vivaio-application-confirmation')
    : null;
function showConfirmed(notify = false) {
  confirmed = true;
  button.hidden = true;
  resend.hidden = true;
  clearInterval(timer);
  confirmationStatus.textContent =
    'Email confirmed. Your application is awaiting staff review. This confirmation does not grant membership.';
  if (notify) channel?.postMessage('confirmed');
}
async function refreshConfirmation() {
  if (!token || checking || confirmed) return confirmed;
  checking = true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch('/api/applications/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
      signal: controller.signal,
    });
    const result = await response.json();
    if (response.ok && result.email_confirmed === true) showConfirmed();
  } catch {
    /* A failed status check must not imply confirmation. */
  } finally {
    checking = false;
    clearTimeout(timeout);
  }
  return confirmed;
}
if (!token) {
  button.disabled = true;
  confirmationStatus.textContent =
    'Open the confirmation link in your application email to continue.';
} else {
  refreshConfirmation();
  timer = setInterval(() => {
    if (!document.hidden) refreshConfirmation();
  }, 15000);
}
window.addEventListener('focus', refreshConfirmation);
window.addEventListener('pagehide', () => {
  clearInterval(timer);
  channel?.close();
});
button.addEventListener('click', async () => {
  if (confirmed) return;
  button.disabled = true;
  confirmationStatus.textContent = 'Confirming your email…';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch('/api/applications/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
      signal: controller.signal,
    });
    const result = await response.json();
    if (!response.ok || result.ok !== true) {
      if (response.status === 400) {
        if (await refreshConfirmation()) return;
        confirmationStatus.textContent =
          'This link is invalid, expired, or already used. If you haven’t confirmed yet, request a new confirmation link below.';
        resend.hidden = false;
        return;
      }
      throw new Error();
    }
    showConfirmed(true);
  } catch {
    if (!confirmed) {
      confirmationStatus.textContent =
        'We couldn’t confirm right now. Please try again.';
      button.disabled = false;
    }
  } finally {
    clearTimeout(timeout);
  }
});
resend.addEventListener('click', async () => {
  if (confirmed) return;
  resend.disabled = true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    if (await refreshConfirmation()) return;
    const response = await fetch('/api/applications/resend-confirmation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
      signal: controller.signal,
    });
    const result = await response.json();
    if (!response.ok || result.ok !== true) throw new Error();
    if (await refreshConfirmation()) return;
    confirmationStatus.textContent =
      'If your application still needs confirmation, a new link will be in your inbox. Please wait a minute between resend requests.';
  } catch {
    if (!confirmed)
      confirmationStatus.textContent =
        'We couldn’t request a new link. Please try again shortly.';
  } finally {
    clearTimeout(timeout);
    resend.disabled = false;
  }
});
