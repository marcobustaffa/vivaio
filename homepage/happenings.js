// Native fragment links work without JavaScript; this follows the reader's position.
const happeningTopics = [
  ...document.querySelectorAll('[data-happening-topic]'),
];
const happeningLinks = [...document.querySelectorAll('[data-happening-link]')];

if (happeningTopics.length && happeningLinks.length) {
  let framePending = false;

  function updateHappeningIndex() {
    framePending = false;
    const viewportHeight = window.innerHeight;
    const readingLine = Math.min(viewportHeight * 0.3, 220);
    // Read all positions together before updating styles.
    const positions = happeningTopics.map((topic) => ({
      topic,
      top: topic.getBoundingClientRect().top,
    }));
    let current = happeningTopics[0];
    for (const { topic, top } of positions) {
      if (top <= readingLine) current = topic;
    }
    for (const { topic, top } of positions) {
      const reveal =
        topic === current
          ? 1
          : Math.max(
              0,
              Math.min(
                1,
                (viewportHeight - top) / (viewportHeight - readingLine),
              ),
            );
      topic.style.setProperty(
        '--story-opacity',
        (0.38 + 0.62 * reveal).toFixed(3),
      );
      topic.style.setProperty(
        '--story-blur',
        `${(2 * (1 - reveal)).toFixed(2)}px`,
      );
      topic.classList.add('has-diffusion');
    }
    for (const link of happeningLinks) {
      if (link.hash === `#${current.id}`)
        link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }

  function scheduleHappeningUpdate() {
    if (framePending) return;
    framePending = true;
    window.requestAnimationFrame(updateHappeningIndex);
  }

  window.addEventListener('scroll', scheduleHappeningUpdate, { passive: true });
  window.addEventListener('resize', scheduleHappeningUpdate);
  window.addEventListener('hashchange', scheduleHappeningUpdate);
  window.addEventListener('pageshow', scheduleHappeningUpdate);
  document.fonts?.ready.then(scheduleHappeningUpdate);
  scheduleHappeningUpdate();
}
