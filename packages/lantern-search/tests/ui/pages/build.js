// Measures what building the index of a large site does to the page.
//
//   src      the search index: /fixtures/large.json (the default) or /fixtures/own.json
//   modal    the modal builds the index, when it is opened, and the page notes when each key
//            typed has shown
//
// Without `modal`, the page builds the index at once with createSearch and puts on
// window.buildReport how long the page went without a frame. With it, window.shownAt has the time
// of day at which each key typed had shown.
import { createSearch } from '../../../dist/lantern-search.js';
import * as english from '../../../dist/stemmers/en.js';

const params = new URLSearchParams(location.search);
const given = params.get('src') ?? '';
const src = /^\/fixtures\/\w+\.json$/.test(given) ? given : '/fixtures/large.json';
const frame = () => new Promise((done) => requestAnimationFrame(done));

// The list is parsed here and not by the modal, so that the block of the parse is measured apart
// from the build.
const text = await (await fetch(src)).text();
const parseStart = performance.now();
const payload = JSON.parse(text);
const parseMs = performance.now() - parseStart;
const documents = Array.isArray(payload) ? payload : payload.documents;

if (params.has('modal')) {
  await import('../../../dist/lantern-ui.js');
  document.querySelector('lantern-modal').documents = documents;
  // A key has shown at the frame after its input event, which is drawn with it. The test compares
  // with the time of day at which it sent the key, since a browser can give a key that waited the
  // time at which it was handled.
  const shownAt = [];
  document.addEventListener(
    'input',
    () => requestAnimationFrame(() => shownAt.push(Date.now())),
    true,
  );
  window.shownAt = shownAt;
  window.pageReady = true;
} else {
  // The parse leaves the page behind. Let it catch up first.
  await frame();
  await frame();
  let watching = true;
  let last = performance.now();
  let worstFrameGapMs = 0;
  // By the clock: a late frame can come with the time at which it was due.
  const watch = () => {
    const now = performance.now();
    worstFrameGapMs = Math.max(worstFrameGapMs, now - last);
    last = now;
    if (watching) requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
  // Only Chromium reports long tasks.
  const tasks = [];
  const observer = PerformanceObserver.supportedEntryTypes.includes('longtask')
    ? new PerformanceObserver((list) => tasks.push(...list.getEntries()))
    : undefined;
  observer?.observe({ type: 'longtask' });
  // The build starts in a task of its own, as it does after a download, and not in a frame.
  await new Promise((done) => setTimeout(done, 50));

  const buildStart = performance.now();
  await createSearch({ language: 'en', ...english, documents });
  const buildMs = performance.now() - buildStart;
  // The frame after the build ends the last gap.
  await frame();
  await new Promise((done) => setTimeout(done, 50));
  watching = false;
  const round = (ms) => Math.round(ms * 10) / 10;
  window.buildReport = {
    documents: documents.length,
    megabytes: round(text.length / 1e6),
    parseMs: round(parseMs),
    buildMs: round(buildMs),
    worstFrameGapMs: round(worstFrameGapMs),
    ...(observer && {
      longestTaskMs: round(
        Math.max(0, ...[...tasks, ...observer.takeRecords()].map((task) => task.duration)),
      ),
    }),
  };
  document.querySelector('#report').textContent = JSON.stringify(window.buildReport);
}
