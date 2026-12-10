const newsletterItalian = document.documentElement?.lang === 'it';
const newsletterText = (en, it) => (newsletterItalian ? it : en);

const newsletterForm = document.querySelector('#newsletter-form');

if (newsletterForm) {
  const newsletterEmail = document.querySelector('#newsletter-email');
  const newsletterStatus = document.querySelector('#newsletter-status');
  const subscribeButton = newsletterForm.querySelector('button[type="submit"]');
  let submitting = false;

  newsletterForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitting) return;
    newsletterEmail.value = newsletterEmail.value.trim();
    if (!newsletterForm.reportValidity()) return;

    submitting = true;
    subscribeButton.disabled = true;
    newsletterEmail.readOnly = true;
    newsletterForm.setAttribute('aria-busy', 'true');
    subscribeButton.textContent = newsletterText(
      'Subscribing…',
      'Iscrizione in corso…',
    );
    newsletterStatus.textContent = newsletterText(
      'Saving your subscription…',
      'Stiamo salvando la tua iscrizione…',
    );
    newsletterStatus.hidden = false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newsletterEmail.value }),
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok || result.ok !== true) {
        const messages = {
          400: newsletterText(
            'Please enter a valid email address.',
            'Inserisci un indirizzo email valido.',
          ),
          429: newsletterText(
            'Too many attempts. Please try again in a minute.',
            'Troppi tentativi. Riprova tra un minuto.',
          ),
        };
        throw new Error(
          messages[response.status] ||
            newsletterText(
              'Signup is temporarily unavailable. Please try again shortly.',
              'L’iscrizione non è disponibile al momento. Riprova tra poco.',
            ),
        );
      }
      newsletterStatus.textContent = newsletterText(
        'You’re subscribed! We’ll keep you posted on Vivaio events.',
        'Iscrizione completata! Ti terremo aggiornato sugli eventi di Vivaio.',
      );
      newsletterEmail.value = '';
    } catch (error) {
      newsletterStatus.textContent =
        error.name === 'AbortError'
          ? newsletterText(
              'The request timed out. Please try again.',
              'La richiesta ha impiegato troppo tempo. Riprova.',
            )
          : error.name === 'TypeError'
            ? newsletterText(
                'We couldn’t connect. Please check your connection and try again.',
                'Non riusciamo a collegarci. Controlla la connessione e riprova.',
              )
            : error instanceof SyntaxError
              ? newsletterText(
                  'Signup is temporarily unavailable. Please try again shortly.',
                  'L’iscrizione non è disponibile al momento. Riprova tra poco.',
                )
              : error.message;
    } finally {
      clearTimeout(timeout);
      submitting = false;
      subscribeButton.disabled = false;
      subscribeButton.textContent = newsletterText('Subscribe', 'Iscriviti');
      newsletterEmail.readOnly = false;
      newsletterForm.removeAttribute('aria-busy');
    }
  });

  newsletterEmail.addEventListener('input', () => {
    if (!submitting) newsletterStatus.hidden = true;
  });
}
