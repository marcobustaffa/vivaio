const applicationItalian = document.documentElement?.lang === 'it';
const applicationText = (en, it) => (applicationItalian ? it : en);

const form = document.querySelector('#application-form');
const referralOptions = [...form.querySelectorAll('[name="referral"]')];
const requiredQuestions = [...form.querySelectorAll('[data-required]')];
const progress = document.querySelector('#application-progress');
const applicationStatus = document.querySelector('#application-status');
const checkButton = document.querySelector('#check-application');

function toggleFollowup(containerId, inputId, visible) {
  document.getElementById(containerId).hidden = !visible;
  const input = document.getElementById(inputId);
  input.disabled = !visible;
  input.required = visible;
}

function updateForm() {
  toggleFollowup(
    'location-detail',
    'location-other',
    form.elements.location.value === 'other',
  );
  toggleFollowup(
    'referral-detail',
    'referral-other',
    document.querySelector('#referral-other-choice').checked,
  );
  const hasReferral = referralOptions.some((input) => input.checked);
  referralOptions[0].setCustomValidity(
    hasReferral
      ? ''
      : applicationText(
          'Choose at least one way you found Vivaio.',
          'Scegli almeno un modo in cui hai conosciuto Vivaio.',
        ),
  );

  for (const counter of form.querySelectorAll('[data-count-for]')) {
    const input = document.getElementById(counter.dataset.countFor);
    // Italian groups thousands with a dot, matching the rendered page.
    counter.textContent = applicationText(
      `${input.value.length.toLocaleString('en')} / 1,000`,
      `${input.value.length.toLocaleString('de')} / 1.000`,
    );
  }

  const complete = requiredQuestions.filter((question) => {
    if (question.classList.contains('application-referrals') && !hasReferral)
      return false;
    return [...question.querySelectorAll('input, textarea, select')]
      .filter(
        (input) =>
          !input.disabled && (input.required || input.validity.customError),
      )
      .every((input) => input.validity.valid && input.value.trim());
  }).length;
  progress.max = requiredQuestions.length;
  progress.value = complete;
  progress.textContent = applicationText(
    `${complete} of ${requiredQuestions.length}`,
    `${complete} su ${requiredQuestions.length}`,
  );
  document.querySelector('#progress-text').textContent = applicationText(
    `${complete} of ${requiredQuestions.length} complete`,
    `${complete} su ${requiredQuestions.length} completate`,
  );
}

let submitting = false;
let attempt = null;
let lastSaved = null;
const resendButton = document.querySelector('#resend-confirmation');

let confirmationReceipt = null;
let confirmationTimer = null;
let checkingConfirmation = false;
function showConfirmed() {
  resendButton.hidden = true;
  clearInterval(confirmationTimer);
  confirmationTimer = null;
  applicationStatus.hidden = false;
  applicationStatus.textContent = applicationText(
    'Email confirmed. Your application is awaiting staff review. This confirmation does not grant membership.',
    'Email confermata. La tua candidatura è in attesa di valutazione da parte del team. La conferma non equivale all’adesione.',
  );
}
async function refreshConfirmation() {
  if (!confirmationReceipt || submitting || checkingConfirmation) return;
  const receipt = confirmationReceipt;
  checkingConfirmation = true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch('/api/applications/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ receipt }),
      signal: controller.signal,
    });
    const result = await response.json();
    if (
      response.ok &&
      result.email_confirmed === true &&
      receipt === confirmationReceipt &&
      !submitting
    )
      showConfirmed();
  } catch {
    /* Preserve current controls on transient status failures. */
  } finally {
    clearTimeout(timeout);
    checkingConfirmation = false;
  }
}
window.addEventListener('focus', refreshConfirmation);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshConfirmation();
});
const confirmationChannel =
  typeof BroadcastChannel === 'function'
    ? new BroadcastChannel('vivaio-application-confirmation')
    : null;
if (confirmationChannel)
  confirmationChannel.addEventListener('message', refreshConfirmation);
window.addEventListener('pagehide', () => {
  clearInterval(confirmationTimer);
  confirmationChannel?.close();
});

async function checkApplication() {
  if (submitting) return;
  updateForm();
  form.classList.add('was-checked');
  if (!form.reportValidity()) {
    applicationStatus.hidden = false;
    applicationStatus.textContent = applicationText(
      'Please complete the required fields and check the highlighted answers.',
      'Completa i campi obbligatori e controlla le risposte evidenziate.',
    );
    return;
  }
  // Native required checks accept whitespace; written answers should contain content.
  const emptyAnswer = [...form.querySelectorAll('[required]')].find(
    (input) => !input.disabled && !input.value.trim(),
  );
  if (emptyAnswer) {
    emptyAnswer.focus();
    applicationStatus.hidden = false;
    applicationStatus.textContent = applicationText(
      'Please add an answer rather than leaving only spaces.',
      'Scrivi una risposta invece di lasciare solo spazi.',
    );
    return;
  }
  applicationStatus.hidden = false;
  const data = new FormData(form);
  const application = Object.fromEntries(data);
  application.referral = data.getAll('referral');
  application.updates = data.has('updates');
  const fingerprint = JSON.stringify(application);
  if (!attempt || attempt.fingerprint !== fingerprint) {
    attempt = {
      fingerprint,
      payload: { submission_id: crypto.randomUUID(), application },
    };
  }
  await saveApplication(attempt.payload);
}

async function saveApplication(payload) {
  if (submitting) return;
  submitting = true;
  const controls = [
    ...form.querySelectorAll('input, textarea, select, button[type=reset]'),
  ].map((control) => [control, control.disabled]);
  controls.forEach(([control]) => {
    control.disabled = true;
  });
  checkButton.disabled = true;
  resendButton.disabled = true;
  form.setAttribute('aria-busy', 'true');
  applicationStatus.hidden = false;
  applicationStatus.textContent = applicationText(
    'Saving your application and sending the confirmation email…',
    'Stiamo salvando la candidatura e inviando l’email di conferma…',
  );
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetch('/api/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const result = await response.json();
    if (!response.ok || result.ok !== true) {
      const message =
        response.status === 400
          ? applicationText(
              'Please check your answers and try again.',
              'Controlla le risposte e riprova.',
            )
          : response.status === 413
            ? applicationText(
                'Your application is too long. Please shorten the written answers.',
                'La candidatura è troppo lunga. Accorcia le risposte scritte.',
              )
            : response.status === 429
              ? applicationText(
                  'Too many attempts. Please try again in a minute.',
                  'Troppi tentativi. Riprova tra un minuto.',
                )
              : applicationText(
                  'Your application may have been saved, but the confirmation email could not be sent. Please retry with the same answers.',
                  'La candidatura potrebbe essere stata salvata, ma non siamo riusciti a inviare l’email di conferma. Riprova con le stesse risposte.',
                );
      throw new Error(message);
    }
    lastSaved = payload;
    confirmationReceipt = result.receipt;
    clearInterval(confirmationTimer);
    if (result.email_confirmed === true) {
      showConfirmed();
      return;
    }
    confirmationTimer = setInterval(() => {
      if (!document.hidden) refreshConfirmation();
    }, 15000);
    resendButton.hidden = false;
    applicationStatus.textContent = applicationText(
      'Application saved. Check your inbox and confirm your email. Vivaio staff will review your application after confirmation; submitting does not grant membership. You can resend the email here if needed.',
      'Candidatura salvata. Controlla la posta e conferma la tua email: il team di Vivaio valuterà la candidatura dopo la conferma. L’invio non equivale all’adesione. Se serve, puoi inviare di nuovo l’email da qui.',
    );
  } catch (error) {
    applicationStatus.textContent =
      error.name === 'AbortError' || error.name === 'TypeError'
        ? applicationText(
            'We couldn’t complete the request. Your answers are still here; please retry.',
            'Non siamo riusciti a completare la richiesta. Le tue risposte sono ancora qui: riprova.',
          )
        : error instanceof SyntaxError
          ? applicationText(
              'The service is unavailable. Your answers are still here; please retry.',
              'Il servizio non è disponibile. Le tue risposte sono ancora qui: riprova.',
            )
          : error.message;
  } finally {
    clearTimeout(timeout);
    submitting = false;
    controls.forEach(([control, disabled]) => {
      control.disabled = disabled;
    });
    updateForm();
    checkButton.disabled = false;
    resendButton.disabled = false;
    form.removeAttribute('aria-busy');
    applicationStatus.focus();
  }
}
resendButton.addEventListener(
  'click',
  () => lastSaved && saveApplication(lastSaved),
);

form.addEventListener('submit', (event) => {
  event.preventDefault();
  checkApplication();
});
checkButton.addEventListener('click', checkApplication);
form.addEventListener('input', () => {
  if (!submitting) applicationStatus.hidden = true;
  updateForm();
});
form.addEventListener('change', updateForm);
form.addEventListener('reset', (event) => {
  if (submitting) {
    event.preventDefault();
    return;
  }
  attempt = null;
  lastSaved = null;
  confirmationReceipt = null;
  clearInterval(confirmationTimer);
  confirmationTimer = null;
  resendButton.hidden = true;
  // The reset event fires before browser form controls have reset their values.
  setTimeout(() => {
    form.classList.remove('was-checked');
    applicationStatus.hidden = true;
    updateForm();
  }, 0);
});
updateForm();
