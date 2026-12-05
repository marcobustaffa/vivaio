// Copy resolves into focus as it enters view: wordmarks stroke by stroke,
// headings letter by letter, and paragraphs word by word.
(() => {
  function unit(text, index) {
    const span = document.createElement('span');
    span.className = 'reveal-unit';
    span.style.setProperty('--i', String(index));
    span.textContent = text;
    return span;
  }

  function splitText(block, letters) {
    // Line breaks read as spaces in the plain-text label.
    const plain = block.cloneNode(true);
    plain.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
    const label = plain.textContent.replace(/\s+/g, ' ').trim();
    const visual = document.createElement('span');
    visual.append(...block.childNodes);
    const walker = document.createTreeWalker(visual, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    let index = 0;
    for (const node of nodes) {
      // Highlights start appearing together with their first letter.
      const mark = node.parentElement.closest('mark');
      if (mark && !mark.style.getPropertyValue('--start'))
        mark.style.setProperty('--start', String(index));
      const fragment = document.createDocumentFragment();
      for (const part of node.textContent.split(/(\s+)/)) {
        if (!part) continue;
        if (!part.trim()) {
          fragment.append(' ');
          continue;
        }
        if (!letters) {
          fragment.append(unit(part, index++));
          continue;
        }
        // Letters stay grouped per word so lines still wrap between words.
        const word = document.createElement('span');
        word.className = 'reveal-word';
        for (const letter of part) word.append(unit(letter, index++));
        fragment.append(word);
      }
      node.replaceWith(fragment);
    }
    if (letters) {
      // Screen readers get the plain text instead of individual letters.
      const text = document.createElement('span');
      text.className = 'reveal-label';
      text.textContent = label;
      visual.setAttribute('aria-hidden', 'true');
      block.replaceChildren(text, visual);
    } else {
      block.replaceChildren(...visual.childNodes);
    }
    block.classList.add(
      'reveal-text',
      letters ? 'reveal-letters' : 'reveal-words',
    );
    return block;
  }

  // Each subpath of the wordmark is one letter, so it can resolve on its own.
  // Shapes are always replaced with fresh copies: a restyled existing shape would
  // transition from visible to hidden before revealing.
  function splitLogo(logo) {
    let index = 0;
    for (const shape of logo.querySelectorAll('svg path, svg circle')) {
      const pieces =
        shape.tagName === 'path'
          ? shape.getAttribute('d').split(/(?=M)/)
          : [null];
      for (const d of pieces) {
        const piece = shape.cloneNode();
        if (d) piece.setAttribute('d', d.trim());
        piece.classList.add('reveal-unit');
        piece.style.setProperty('--i', String(index++));
        shape.before(piece);
      }
      shape.remove();
    }
    logo.classList.add('reveal-text', 'reveal-logo');
    return logo;
  }

  // Pages opt in per element: data-reveal="logo", "letters" or "words", with an
  // optional data-reveal-offset (ms) to start after the copy above it.
  const blocks = [...document.querySelectorAll('[data-reveal]')].map(
    (block) => {
      const offset = Number(block.dataset.revealOffset);
      if (offset) block.style.setProperty('--reveal-offset', `${offset}ms`);
      if (block.dataset.reveal === 'logo') return splitLogo(block);
      return splitText(block, block.dataset.reveal === 'letters');
    },
  );

  if (!('IntersectionObserver' in window)) {
    blocks.forEach((block) => block.classList.add('is-revealed'));
    return;
  }
  const observer = new IntersectionObserver(
    (entries) =>
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-revealed');
        observer.unobserve(entry.target);
      }),
    { threshold: 0.4 },
  );
  blocks.forEach((block) => observer.observe(block));
})();
