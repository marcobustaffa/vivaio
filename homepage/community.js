// Highlights the community topic being read. The index links work without it.
(() => {
  const topics = [...document.querySelectorAll('[data-topic]')];
  const links = [...document.querySelectorAll('[data-topic-link]')];
  if (!topics.length || !links.length) return;
  let frame = 0;
  function update() {
    frame = 0;
    const line = innerHeight * 0.45;
    let current = topics[0];
    for (const topic of topics)
      if (topic.getBoundingClientRect().top <= line) current = topic;
    for (const link of links) {
      if (link.hash === `#${current.id}`)
        link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  update();
})();
