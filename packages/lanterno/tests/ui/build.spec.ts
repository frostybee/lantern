// The index of a large site is built without freezing the page: a reader can type and scroll
// meanwhile. On a made-up site of 15,000 documents, or on the search index of a real site when
// LANTERNO_DEMO_INDEX names its file.
import { expect, test } from '@playwright/test';
import { LARGE_QUERY } from './site';

const src = process.env['LANTERNO_DEMO_INDEX'] ? '/fixtures/own.json' : '/fixtures/large.json';
/** The longest that the page may go without an answer, in milliseconds. */
const LIMIT_MS = 100;
/** One key may take this long: a busy computer can hold up a browser for a moment. */
const ONE_KEY_MS = 250;

interface BuildReport {
  documents: number;
  megabytes: number;
  parseMs: number;
  buildMs: number;
  worstFrameGapMs: number;
  /** Only where the browser reports long tasks. */
  longestTaskMs?: number;
}

// One at a time: these tests measure time.
test.describe.configure({ mode: 'serial' });
test.setTimeout(120_000);

test('the page draws its frames while the index builds', async ({ page }, testInfo) => {
  await page.goto(`build.html?src=${src}`);
  const handle = await page.waitForFunction(
    () => (window as unknown as { buildReport?: BuildReport }).buildReport,
    undefined,
    { timeout: 100_000 },
  );
  const report = (await handle.jsonValue())!;
  await testInfo.attach('build', { body: JSON.stringify(report), contentType: 'application/json' });
  console.log(`${testInfo.project.name}: ${JSON.stringify(report)}`);

  expect(report.worstFrameGapMs).toBeLessThanOrEqual(LIMIT_MS);
  if (report.longestTaskMs !== undefined)
    expect(report.longestTaskMs).toBeLessThanOrEqual(LIMIT_MS);
});

test('a key typed while the index builds shows at once', async ({ page }, testInfo) => {
  await page.goto(`build.html?modal&src=${src}`);
  await page.waitForFunction(() => 'pageReady' in window, undefined, { timeout: 100_000 });
  // The build starts when the modal opens.
  await page.evaluate(() =>
    document.querySelector<HTMLElement & { open(): void }>('lanterno-modal')!.open(),
  );
  // One key every 100 ms, from the first moment: `open` has put the focus in the field, and a
  // check of that here would wait until the page answers, which can be the end of the build. A key
  // that the page is too busy to take holds up `press`.
  const sentAt: number[] = [];
  for (const key of LARGE_QUERY) {
    sentAt.push(Date.now());
    await page.keyboard.press(key);
    await page.waitForTimeout(100);
  }
  await expect(page.getByRole('combobox')).toHaveValue(LARGE_QUERY);
  await expect(page.getByRole('status')).toContainText(`'${LARGE_QUERY}'`, { timeout: 100_000 });

  const shownAt = await page.evaluate(() => (window as unknown as { shownAt: number[] }).shownAt);
  expect(shownAt).toHaveLength(sentAt.length);
  const keys = shownAt.map((shown, i) => shown - sentAt[i]);
  await testInfo.attach('keys', { body: JSON.stringify(keys), contentType: 'application/json' });
  console.log(`${testInfo.project.name}: keys ${JSON.stringify(keys)}`);
  const [slowest, second] = [...keys].sort((a, b) => b - a);
  expect(slowest).toBeLessThanOrEqual(ONE_KEY_MS);
  expect(second).toBeLessThanOrEqual(LIMIT_MS);
});
