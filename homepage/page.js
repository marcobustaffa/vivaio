// Keep the destination pages consistent with the homepage appearance.
try {
  const saved = JSON.parse(
    localStorage.getItem('vivaio-board-presets-v1') || 'null',
  );
  if (
    saved &&
    saved.palette === 'original-natura-v1' &&
    ['light', 'dark'].includes(saved.mode)
  )
    document.documentElement.dataset.mode = saved.mode;
  if (
    saved &&
    saved.typography === 'modern-sans-v1' &&
    ['brandboard', 'editorial', 'modern'].includes(saved.type)
  )
    document.documentElement.dataset.type = saved.type;
} catch {
  // The default appearance works when local storage is unavailable.
}
