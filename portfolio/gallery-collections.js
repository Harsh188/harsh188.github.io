(() => {
  const page = document.querySelector('.pictures-page');
  const navigation = document.querySelector('.gallery-views');
  const collections = Array.from(document.querySelectorAll('details.gallery-collection'));
  if (!page || !navigation || !collections.length) return;

  const buttons = Array.from(navigation.querySelectorAll('button[data-gallery-view]'));
  const note = navigation.querySelector('.gallery-view-note');
  const gallery = document.querySelector('.gallery-archive');
  const notes = {
    selected: 'A few frames, in conversation.',
    collections: 'Little stories, unfolding.',
    all: 'In the order they were taken.',
  };
  let mode = 'all';
  // Preserve collection choices when switching to an ungrouped view.
  const opened = new Set();

  function showView(next, focus = false) {
    if (!Object.hasOwn(notes, next)) return;
    if (mode === 'collections') {
      collections.forEach((collection) => {
        if (collection.open) opened.add(collection.id);
        else opened.delete(collection.id);
      });
    }
    mode = next;
    page.dataset.galleryView = mode;
    buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.galleryView === mode)));
    collections.forEach((collection) => { collection.open = mode === 'collections' ? opened.has(collection.id) : true; });
    if (note) note.textContent = notes[mode];
    if (gallery) gallery.setAttribute('aria-label', mode === 'selected' ? 'Selected photographs' : mode === 'collections' ? 'Photographic collections' : 'All photographs, newest first');
    if (focus) buttons.find((button) => button.dataset.galleryView === mode)?.focus();
  }

  function revealFragment() {
    if (!location.hash) return false;
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); }
    catch { return false; }
    const target = document.getElementById(id);
    if (!target || !gallery?.contains(target)) return false;
    const collection = target.closest('details.gallery-collection');
    // Collection links open their chapter. Photograph links reveal the complete archive.
    if (target.matches('details.gallery-collection')) {
      showView('collections');
      target.open = true;
    } else {
      showView('all');
      if (collection) collection.open = true;
    }
    requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
    return true;
  }

  navigation.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-gallery-view]');
    if (!button) return;
    showView(button.dataset.galleryView);
  });
  window.addEventListener('hashchange', revealFragment);
  navigation.hidden = false;
  if (!revealFragment()) showView('selected');

  const ratings = window.PhotoRatings;
  if (!gallery || !ratings?.configured) return;
  const photos = new Map(Array.from(gallery.querySelectorAll('.photo-print'), (figure) => [figure.id, figure]));
  const curated = [...photos.values()].filter((figure) => figure.dataset.selected)
    .sort((a, b) => a.dataset.selected - b.dataset.selected).map((figure) => figure.id);
  const originalNote = notes.selected;
  let request = 0;
  let viewerOpen = false;
  let pending;

  function selectPhotos(rows) {
    // Keep the service's weighted ranking and fill any gaps with distinct personal picks.
    const ranked = new Map(rows.filter((row) => row.count > 0 && photos.has(row.photoId))
      .map((row) => [row.photoId, row]));
    const ids = [...new Set([...ranked.keys(), ...curated])].slice(0, curated.length);
    const focused = document.activeElement?.closest('.photo-print');
    const previousRank = focused?.dataset.selected;
    // Both viewers rely on the original triggers and their archive order.
    for (const figure of photos.values()) {
      if (!figure.dataset.selected) continue;
      delete figure.dataset.selected;
      figure.querySelector('.selection-rating')?.remove();
    }
    ids.forEach((id, index) => {
      const figure = photos.get(id);
      figure.dataset.selected = String(index + 1);
      const image = figure.querySelector('img');
      figure.style.setProperty('--photo-ratio', image.getAttribute('width') / image.getAttribute('height'));
      if (!ranked.has(id)) return;
      const label = document.createElement('span');
      label.className = 'selection-rating';
      label.textContent = ratings.averageLabel(ranked.get(id));
      figure.querySelector('figcaption').append(label);
    });
    notes.selected = !ranked.size ? originalNote : ranked.size < ids.length ?
      'Visitor favorites and a few of my own.' : 'Visitor favorites by average rating and vote count.';
    if (mode !== 'selected') return;
    if (note) note.textContent = notes.selected;
    if (previousRank && !focused.dataset.selected) {
      photos.get(ids[previousRank - 1]).querySelector('button').focus({ preventScroll: true });
    }
  }

  async function refreshSelection() {
    const current = ++request;
    let rows;
    try { rows = await ratings.getTop(curated.length); }
    catch { return; } // Keep the last good selection, or the original four on first load.
    if (current !== request) return;
    if (viewerOpen) pending = rows;
    else selectPhotos(rows);
  }

  document.addEventListener('gallery:viewer-photo', () => { viewerOpen = true; });
  document.addEventListener('gallery:viewer-hidden', () => {
    viewerOpen = false;
    // Let the viewer return keyboard focus before replacing its originating photo.
    if (pending) queueMicrotask(() => { selectPhotos(pending); pending = null; });
  });
  document.addEventListener('gallery:rating-saved', refreshSelection);
  window.addEventListener('online', refreshSelection);
  window.addEventListener('pageshow', (event) => { if (event.persisted) refreshSelection(); });
  refreshSelection();
})();
