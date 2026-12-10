const confirmItalian = document.documentElement?.lang === 'it';
const confirmText = (en, it) => (confirmItalian ? it : en);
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
  confirmationStatus.textContent = confirmText(
    'Email confirmed. Your application is awaiting staff review. This confirmation does not grant membership.',
    'Email confermata. La tua candidatura è in attesa di valutazione da parte del team. La conferma non equivale all’adesione.',
  );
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
  confirmationStatus.textContent = confirmText(
    'Open the confirmation link in your application email to continue.',
    'Per continuare, apri il link di conferma nell’email della candidatura.',
  );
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
  confirmationStatus.textContent = confirmText(
    'Confirming your email…',
    'Stiamo confermando la tua email…',
  );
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
        confirmationStatus.textContent = confirmText(
          'This link is invalid, expired, or already used. If you haven’t confirmed yet, request a new confirmation link below.',
          'Questo link non è valido, è scaduto o è già stato usato. Se non hai ancora confermato, richiedi qui sotto un nuovo link di conferma.',
        );
        resend.hidden = false;
        return;
      }
      throw new Error();
    }
    showConfirmed(true);
  } catch {
    if (!confirmed) {
      confirmationStatus.textContent = confirmText(
        'We couldn’t confirm right now. Please try again.',
        'Non siamo riusciti a confermare. Riprova.',
      );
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
    confirmationStatus.textContent = confirmText(
      'If your application still needs confirmation, a new link will be in your inbox. Please wait a minute between resend requests.',
      'Se la candidatura deve ancora essere confermata, troverai un nuovo link nella posta. Attendi un minuto tra una richiesta e l’altra.',
    );
  } catch {
    if (!confirmed)
      confirmationStatus.textContent = confirmText(
        'We couldn’t request a new link. Please try again shortly.',
        'Non siamo riusciti a richiedere un nuovo link. Riprova tra poco.',
      );
  } finally {
    clearTimeout(timeout);
    resend.disabled = false;
  }
});
