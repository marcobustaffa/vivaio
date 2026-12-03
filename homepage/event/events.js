const eventPage = document.querySelector('.events-page');
const eventTabs = [...document.querySelectorAll('[data-event-filter]')];

if (eventPage && eventTabs.length) {
  const eventPanels = [...document.querySelectorAll('[data-event-panel]')];
  const eventRows = [...document.querySelectorAll('[data-event-start]')];
  let selectedEventFilter = 'upcoming';

  function selectEventFilter(filter, focus = false) {
    if (!eventTabs.some((tab) => tab.dataset.eventFilter === filter)) return;
    selectedEventFilter = filter;
    for (const tab of eventTabs) {
      const active = tab.dataset.eventFilter === filter;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      if (active && focus) tab.focus();
    }
    for (const panel of eventPanels)
      panel.hidden = panel.dataset.eventPanel !== filter;
  }

  function refreshEvents(now = Date.now()) {
    const groups = { upcoming: [], past: [] };
    for (const row of eventRows) {
      const past = new Date(row.dataset.eventEnd).getTime() < now;
      row.dataset.eventState = past ? 'past' : 'upcoming';
      groups[row.dataset.eventState].push(row);
      const updates = row.querySelector('.event-updates');
      if (updates) updates.hidden = past;
    }
    for (const [filter, rows] of Object.entries(groups)) {
      const order = filter === 'past' ? -1 : 1;
      rows.sort(
        (a, b) =>
          order *
          (new Date(a.dataset.eventStart) - new Date(b.dataset.eventStart)),
      );
      const list = document.querySelector(`[data-event-list="${filter}"]`);
      rows.forEach((row) => list.append(row));
      document.querySelector(`[data-event-empty="${filter}"]`).hidden =
        rows.length > 0;
    }
    selectEventFilter(selectedEventFilter);
  }

  function revealLinkedEvent() {
    const id = window.location.hash.slice(1);
    const row = eventRows.find((event) => event.id === id);
    if (!row) return;
    selectEventFilter(row.dataset.eventState);
    row.scrollIntoView({ block: 'center', behavior: 'instant' });
  }

  eventTabs.forEach((tab, index) => {
    tab.addEventListener('click', () =>
      selectEventFilter(tab.dataset.eventFilter),
    );
    tab.addEventListener('keydown', (event) => {
      let next;
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft')
        next = (index + 1) % eventTabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = eventTabs.length - 1;
      else return;
      event.preventDefault();
      selectEventFilter(eventTabs[next].dataset.eventFilter, true);
    });
  });

  eventPage.classList.add('has-event-tabs');
  refreshEvents();
  revealLinkedEvent();
  window.addEventListener('hashchange', revealLinkedEvent);
  window.addEventListener('pageshow', () => {
    refreshEvents();
    revealLinkedEvent();
  });
}

const posterPreview = document.querySelector('.event-poster-preview');

if (typeof posterPreview?.showModal === 'function') {
  if (!('closedBy' in posterPreview)) {
    posterPreview.addEventListener('click', (event) => {
      if (event.target === posterPreview) posterPreview.close();
    });
  }

  document.querySelectorAll('.event-poster').forEach((poster) => {
    poster.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      event.preventDefault();

      const image = poster.querySelector('img').cloneNode();
      image.src = poster.href;
      posterPreview.replaceChildren(image);
      poster.focus({ preventScroll: true });
      posterPreview.showModal();
    });
  });
}
