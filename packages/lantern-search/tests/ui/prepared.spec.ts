// <lantern-modal> on a prepared index, in a browser: the index that the `prepare` command writes
// for the made-up site of site.ts, fetched in parts.
import { type Page, expect, test } from '@playwright/test';
import { WIDGETS } from './site';

const field = (page: Page) => page.getByRole('combobox');
const options = (page: Page) => page.getByRole('option');
const PARTS = '**/fixtures/prepared/search-index.en.parts/**';

// The addresses asked for under /fixtures/.
function fixtures(page: Page): string[] {
  const asked: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/fixtures/')) asked.push(pathname.slice('/fixtures/'.length));
  });
  return asked;
}

async function open(page: Page, address = 'prepared.html'): Promise<void> {
  await page.goto(address);
  await page.locator('[data-lantern-trigger]').click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

async function search(page: Page, term: string): Promise<void> {
  await field(page).fill(term);
  await expect(page.locator('.count')).toContainText(`'${term}'`);
}

const titles = (page: Page) => page.locator('.result-title').allTextContents();

test('finds what the document list finds, without fetching it', async ({ page }) => {
  const asked = fixtures(page);
  await open(page);
  await search(page, 'install');
  const mine = await titles(page);
  await expect(options(page).first().locator('.result-excerpt mark').first()).toHaveText(
    /install/i,
  );
  expect(asked.slice(0, 2)).toEqual([
    'prepared/search-index.en.json',
    'prepared/search-index.en.prepared',
  ]);
  expect(asked).not.toContain('prepared/search-index.en.documents.json');
  expect(asked.some((address) => /\.parts\/[0-9a-f]{12}\/t\d+$/.test(address))).toBe(true);
  expect(asked.some((address) => /\.parts\/[0-9a-f]{12}\/x\d+$/.test(address))).toBe(true);
  expect(new Set(asked).size).toBe(asked.length);

  await open(page, 'modal.html');
  await search(page, 'install');
  expect(mine).toEqual(await titles(page));
  expect(mine.length).toBeGreaterThan(3);
});

test('a typo, a phrase and a section chip work as on the document list', async ({ page }) => {
  await open(page);
  await search(page, 'wigdet');
  await expect(page.locator('.corrected')).toContainText('widget');
  await search(page, '"search modal"');
  await expect(options(page).first()).toBeVisible();
  await search(page, 'widget');
  await expect(page.locator('.count')).toContainText(String(WIDGETS));
  const chip = page.locator('.chip', { hasText: 'Reference' });
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(options(page).first()).toBeVisible();
});

test('the list grows by 20 pages, and a page opens its other sections', async ({ page }) => {
  await open(page);
  await search(page, 'widget');
  await expect(page.locator('.count')).toHaveText(`${WIDGETS} results for 'widget'`);
  await expect(options(page)).toHaveCount(20);
  await page.locator('.results').evaluate((list) => list.scrollTo(0, list.scrollHeight));
  await expect(options(page)).toHaveCount(40);
  await page.locator('.results').evaluate((list) => list.scrollTo(0, list.scrollHeight));
  await expect(options(page)).toHaveCount(WIDGETS);
  await expect(options(page).last().locator('.result-excerpt')).toContainText(/widget/i);

  await search(page, 'install');
  const more = page.getByRole('option', { name: 'Show 2 more sections' });
  await more.click();
  await expect(page.locator('.result.section')).toHaveCount(5);
  await expect(more).toHaveCount(0);
});

test('on a slow connection, the results come when the parts do', async ({ page }) => {
  await page.route(PARTS, async (route) => {
    await new Promise((done) => setTimeout(done, 400));
    await route.continue();
  });
  await open(page);
  await field(page).fill('install the plugin');
  await expect(options(page)).toHaveCount(0);
  await expect(page.locator('.count')).toContainText("'install the plugin'", { timeout: 15000 });
  await expect(options(page).first().locator('.result-title')).toHaveText('Install');
});

test('a part that cannot be fetched is reported, and found again once it is back', async ({
  page,
}) => {
  await page.route(PARTS, (route) => route.fulfill({ status: 404, body: '' }));
  await open(page);
  await field(page).fill('install');
  await expect(page.locator('.status')).toHaveText('The search index is not available.');
  await expect(options(page)).toHaveCount(0);

  await page.unroute(PARTS);
  await search(page, 'install the');
  await expect(options(page).first().locator('.result-title')).toHaveText('Install');
  await expect(page.locator('.status')).toBeHidden();
});

test('without the prepared index, the document list is read', async ({ page }) => {
  await page.route(/search-index\.en\.prepared/, (route) =>
    route.fulfill({ status: 404, body: '' }),
  );
  const asked = fixtures(page);
  await open(page);
  await search(page, 'install');
  await expect(options(page).first().locator('.result-title')).toHaveText('Install');
  expect(asked).toEqual([
    'prepared/search-index.en.json',
    'prepared/search-index.en.prepared',
    'prepared/search-index.en.documents.json',
  ]);
});

test('an index of another version is left alone, and the console says what to run', async ({
  page,
}) => {
  await page.route('**/fixtures/prepared/search-index.en.json', async (route) => {
    const response = await route.fetch();
    const pointer = (await response.json()) as object;
    await route.fulfill({ json: { ...pointer, library: '0.0.1' } });
  });
  const asked = fixtures(page);
  const warned = page.waitForEvent('console', (message) => message.type() === 'warning');
  await open(page);
  expect((await warned).text()).toMatch(
    /version 0\.0\.1.*npx lantern-search@\d+\.\d+\.\d+ prepare/,
  );
  await search(page, 'install');
  await expect(options(page).first().locator('.result-title')).toHaveText('Install');
  expect(asked).toEqual([
    'prepared/search-index.en.json',
    'prepared/search-index.en.documents.json',
  ]);
});

test('a page that was open while the site was built again goes on with the new index', async ({
  page,
}) => {
  // The first pointer is that of another build, whose parts are gone.
  let pointers = 0;
  await page.route('**/fixtures/prepared/search-index.en.json', async (route) => {
    if (++pointers > 1) return route.continue();
    const pointer = (await (await route.fetch()).json()) as { prepared: string };
    const prepared = `${pointer.prepared.split('?')[0]}?000000000000`;
    return route.fulfill({ json: { ...pointer, prepared } });
  });
  await page.route(PARTS, (route) =>
    pointers > 1 ? route.continue() : route.fulfill({ status: 404, body: '' }),
  );
  await open(page);
  await search(page, 'install');
  await expect(options(page).first().locator('.result-title')).toHaveText('Install');
  await expect(page.locator('.status')).toBeHidden();
  expect(pointers).toBe(2);
});
