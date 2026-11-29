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
    subscribeButton.textContent = 'Subscribing…';
    newsletterStatus.textContent = 'Saving your subscription…';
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
          400: 'Please enter a valid email address.',
          429: 'Too many attempts. Please try again in a minute.',
        };
        throw new Error(
          messages[response.status] ||
            'Signup is temporarily unavailable. Please try again shortly.',
        );
      }
      newsletterStatus.textContent =
        'You’re subscribed! We’ll keep you posted on Vivaio events.';
      newsletterEmail.value = '';
    } catch (error) {
      newsletterStatus.textContent =
        error.name === 'AbortError'
          ? 'The request timed out. Please try again.'
          : error.name === 'TypeError'
            ? 'We couldn’t connect. Please check your connection and try again.'
            : error instanceof SyntaxError
              ? 'Signup is temporarily unavailable. Please try again shortly.'
              : error.message;
    } finally {
      clearTimeout(timeout);
      submitting = false;
      subscribeButton.disabled = false;
      subscribeButton.textContent = 'Subscribe';
      newsletterEmail.readOnly = false;
      newsletterForm.removeAttribute('aria-busy');
    }
  });

  newsletterEmail.addEventListener('input', () => {
    if (!submitting) newsletterStatus.hidden = true;
  });
}
