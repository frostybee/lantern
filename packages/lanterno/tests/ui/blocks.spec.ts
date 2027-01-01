// The building blocks on a page of their own, without the modal.
import { type Page, expect, test } from '@playwright/test';

const docs = (page: Page) => page.locator('#docs');
const blog = (page: Page) => page.locator('#blog');

test.beforeEach(async ({ page }) => {
  await page.goto('blocks.html');
  await page.waitForFunction(() => 'componentsReady' in window);
});

test('share one search, whatever their order on the page', async ({ page }) => {
  const field = docs(page).getByRole('searchbox');
  await expect(docs(page).locator('.hint')).toHaveText('Type to start searching');
  await expect(docs(page).locator('.chip')).toHaveText(['All', 'Blog', 'Guides', 'Reference']);

  await field.fill('install');
  await expect(docs(page).locator('.count')).toHaveText("2 results for 'install'");
  // The settings ask for the full mode: short rows, the first selected and shown in the preview.
  await expect(docs(page).locator('.result.compact')).toHaveCount(2);
  await expect(docs(page).locator('.result.selected .result-title')).toHaveText('Install');
  await expect(docs(page).locator('.preview-title')).toHaveText('Install');
  await expect(docs(page).locator('.chip', { hasText: 'Guides' })).toHaveText('Guides2');
});

test('the keys of the field act on the list, and the selected row is announced', async ({
  page,
}) => {
  const field = docs(page).getByRole('searchbox');
  await field.fill('install');
  await expect(docs(page).locator('.preview-title')).toHaveText('Install');
  await page.keyboard.press('ArrowDown');
  await expect(docs(page).locator('.result.selected .result-title')).toHaveText('Deploy');
  await expect(docs(page).locator('.preview-title')).toHaveText('Deploy');
  await expect(docs(page).locator('[aria-live]')).toHaveText('Deploy');
  // The rows are plain links here, not options of a listbox in another shadow root.
  await expect(docs(page).getByRole('option')).toHaveCount(0);
  await expect(docs(page).getByRole('link', { name: /Deploy/ })).toBeVisible();

  await page.keyboard.press('Enter');
  await page.waitForURL('**/guides/deploy/');
});

test('a card of the preview opens its section', async ({ page }) => {
  await docs(page).getByRole('searchbox').fill('install');
  await docs(page).locator('.preview-sections .preview-card').first().click();
  await page.waitForURL(/\/guides\/install\/#\w+$/);
});

test('a chip filters the list', async ({ page }) => {
  await docs(page).getByRole('searchbox').fill('the search modal');
  await expect(docs(page).locator('.result')).toHaveCount(2);
  await docs(page).locator('.chip', { hasText: 'Blog' }).click();
  await expect(docs(page).locator('.result')).toHaveCount(1);
  await expect(docs(page).locator('.preview-title')).toHaveText('Release notes');
});

test('two instances on one page are apart', async ({ page }) => {
  await docs(page).getByRole('searchbox').fill('install');
  await expect(docs(page).locator('.result')).toHaveCount(2);
  await expect(blog(page).locator('.hint')).toHaveText('Type to start searching');

  // The second instance is limited to the blog by its settings, and lists pages with sections.
  await blog(page).getByRole('searchbox').fill('search');
  await expect(blog(page).locator('.result')).toHaveCount(1);
  await expect(blog(page).locator('.result-title')).toHaveText('Release notes');
  await expect(blog(page).locator('.result.compact')).toHaveCount(0);
  // Unlike the modal, a page selects nothing by itself, and says how many pages it found.
  await expect(blog(page).locator('.result.selected')).toHaveCount(0);
  await expect(blog(page).locator('.count')).toHaveText("1 result for 'search'");
  expect((await blog(page).locator('.count').boundingBox())!.height).toBeGreaterThan(0);
  await expect(docs(page).locator('.result')).toHaveCount(2);
});

test('each list tells a screen reader how many pages were found', async ({ page }) => {
  await docs(page).getByRole('searchbox').fill('install');
  await expect(docs(page).getByRole('status')).toContainText("2 results for 'install'");
  await expect(blog(page).getByRole('status')).toBeEmpty();
});
