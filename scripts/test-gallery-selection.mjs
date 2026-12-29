// Exercise the real gallery view controller without a browser or public votes.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../portfolio/gallery-collections.js', import.meta.url), 'utf8');
const curated = ['the-long-way-down', 'above-it-all', 'moon-over-the-city', 'blush'];
const archive = ['a-little-wild', 'rooted', 'wire', ...curated.slice(0, 3), 'golden-gate-1', 'blush'];
const row = (photoId, average = 5, count = 1) => ({ photoId, average, count });
const flush = () => new Promise(resolve => setImmediate(resolve));

function element() {
  const events = new Map();
  return {
    dataset: {}, children: [], style: { setProperty() {}, removeProperty() {} },
    addEventListener(type, handler) {
      if (!events.has(type)) events.set(type, []);
      events.get(type).push(handler);
    },
    emit(type, event = {}) { events.get(type)?.forEach(handler => handler(event)); },
    setAttribute(key, value) { this[key] = String(value); },
    getAttribute(key) { return this[key] ?? null; },
    append(child) { this.children.push(child); child.remove = () => this.children.splice(this.children.indexOf(child), 1); },
    querySelector(selector) { return this.children.find(child => '.' + child.className === selector) ?? null; },
    closest() { return null; },
  };
}

async function openGallery(response) {
  const page = element(), gallery = element(), navigation = element(), note = element();
  const buttons = ['selected', 'collections', 'all'].map(galleryView => ({
    ...element(), dataset: { galleryView }, closest() { return this; },
  }));
  navigation.querySelectorAll = () => buttons;
  navigation.querySelector = () => note;
  const figures = archive.map(id => {
    const figure = element(), caption = element();
    figure.id = id;
    if (curated.includes(id)) figure.dataset.selected = String(curated.indexOf(id) + 1);
    const image = { ...element(), width: '1200', height: '800' };
    figure.querySelector = selector => selector === 'img' ? image : selector === 'figcaption' ? caption : caption.querySelector(selector);
    return figure;
  });
  gallery.querySelectorAll = () => figures;
  const document = {
    ...element(), activeElement: page, createElement: element,
    querySelector: selector => ({ '.pictures-page': page, '.gallery-views': navigation, '.gallery-archive': gallery })[selector] ?? null,
    querySelectorAll: selector => selector === 'details.gallery-collection' ? [element()] : [],
  };
  const PhotoRatings = {
    configured: true,
    averageLabel: rating => rating.average + ' / 5 · ' + rating.count + ' ratings',
    async getTop(limit) {
      if (response instanceof Error) throw response;
      return response.slice(0, limit);
    },
  };
  vm.runInNewContext(source, { window: { ...element(), PhotoRatings }, document, location: { hash: '' }, queueMicrotask });
  await flush();
  return {
    selected: () => {
      const picks = figures.filter(figure => 'selected' in figure.dataset).sort((a, b) => a.dataset.selected - b.dataset.selected);
      assert.deepEqual(picks.map(figure => Number(figure.dataset.selected)), [1, 2, 3, 4]);
      return picks.map(figure => figure.id);
    },
    switchTo: mode => navigation.emit('click', { target: buttons.find(button => button.dataset.galleryView === mode) }),
    mode: () => page.dataset.galleryView,
    openViewer: () => document.emit('gallery:viewer-photo'),
    closeViewer: () => document.emit('gallery:viewer-hidden'),
    labels: () => figures.flatMap(figure => figure.querySelector('figcaption').children.map(label => label.textContent)),
    archive: () => figures.map(figure => figure.id),
    async save(rows) {
      response = rows;
      document.emit('gallery:rating-saved', { detail: rows[0] });
      await flush();
    },
  };
}

for (const response of [[], new Error('Ratings unavailable')]) {
  assert.deepEqual((await openGallery(response)).selected(), curated);
}
console.log('PASS: empty and unavailable ratings retain the curated selection.');

const mixed = await openGallery([row('retired'), row('blush', 4, 3), row('blush', 4, 3), row('wire', 0, 0)]);
assert.deepEqual(mixed.selected(), ['blush', ...curated.slice(0, 3)]);
assert.deepEqual(mixed.labels(), ['4 / 5 · 3 ratings']);
console.log('PASS: unknown and duplicate photos leave room for distinct curated picks.');

// The service places a well-supported favorite ahead of a single five-star vote.
const gallery = await openGallery([row('golden-gate-1', 4.8, 10), row('rooted'), row('wire', 4), row('a-little-wild', 3)]);
assert.equal(gallery.mode(), 'selected');
assert.deepEqual(gallery.selected(), ['golden-gate-1', 'rooted', 'wire', 'a-little-wild']);
gallery.switchTo('all');
await gallery.save([row('wire', 5, 12), row('rooted')]);
assert.equal(gallery.mode(), 'all');
assert.deepEqual(gallery.archive(), archive);
gallery.switchTo('selected');
assert.deepEqual(gallery.selected(), ['wire', 'rooted', ...curated.slice(0, 2)]);
console.log('PASS: saved ratings update the ranked selection without switching or reordering the archive.');

gallery.openViewer();
await gallery.save([row('rooted')]);
await gallery.save([row('wire', 4, 8)]);
assert.deepEqual(gallery.selected(), ['wire', 'rooted', ...curated.slice(0, 2)]);
gallery.closeViewer();
await flush();
assert.deepEqual(gallery.selected(), ['wire', ...curated.slice(0, 3)]);
assert.deepEqual(gallery.labels(), ['4 / 5 · 8 ratings']);
console.log('PASS: only the latest ranking appears when the viewer closes.');
