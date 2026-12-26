// The built documentation site: every page loads, and every live demo searches.
import { type Page, expect, test } from '@playwright/test';

// The pages, from the search index of the site, so that a new page is tested too.
async function pages(page: Page): Promise<string[]> {
  const response = await page.request.get('search-index.en.json');
  const documents = (await response.json()) as { url: string; kind: string }[];
  return documents.filter(({ kind }) => kind === 'page').map(({ url }) => url);
}

test('every page loads without an error, and each demo finds something', async ({
  page,
  context,
}) => {
  const urls = await pages(page);
  expect(urls.length).toBeGreaterThan(15);
  let demos = 0;

  async function check(url: string): Promise<void> {
    const tab = await context.newPage();
    tab.setDefaultTimeout(8000);
    const problems: string[] = [];
    tab.on('console', (message) => {
      if (['error', 'warning'].includes(message.type())) problems.push(message.text());
    });
    tab.on('pageerror', (error) => problems.push(error.message));
    tab.on('response', (response) => {
      if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
    });
    await tab.goto(url);
    const buttons = tab.locator('[data-demo="modal"]');
    for (let i = 0; i < (await buttons.count()); i++) {
      await buttons.nth(i).click();
      const modal = tab.locator(`lantern-modal[instance="demo-${i}"]`);
      await modal.locator('input').fill('stemmer');
      await expect(modal.locator('.result').first(), `${url}, demo ${i + 1}`).toBeVisible();
      await tab.keyboard.press('Escape');
      demos++;
    }
    expect(problems, url).toEqual([]);
    await tab.close();
  }

  // Four pages at a time.
  const left = [...urls];
  const worker = async () => {
    for (let url = left.shift(); url; url = left.shift()) await check(url);
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  expect(demos).toBeGreaterThan(5);
});

test('the demos show what their pages say', async ({ page }) => {
  await page.goto('docs/guides/internationalization/');
  await page.locator('[data-demo="modal"]').click();
  await expect(page.locator('lantern-modal[instance] input')).toHaveAttribute(
    'placeholder',
    'Rechercher',
  );

  await page.goto('docs/guides/theming/');
  await page.locator('[data-demo="modal"]').click();
  await expect(page.locator('lantern-modal[instance] .panel')).toHaveCSS('border-radius', '0px');

  await page.goto('docs/guides/search-page/');
  await page.locator('.demo-blocks lantern-input input').fill('stemmer');
  await expect(page.locator('.demo-blocks .preview-title')).toBeVisible();
});

test('the demo without typo correction finds nothing for a mistyped word', async ({ page }) => {
  await page.goto('docs/getting-started/configuration/');
  await page.getByRole('button', { name: 'Search without typo correction' }).click();
  const demo = page.locator('lantern-modal[instance="demo-0"]');
  await demo.locator('input').fill('stemmre');
  await expect(demo.getByText('No results found').first()).toBeVisible();
  await expect(demo.locator('.result')).toHaveCount(0);
  await page.keyboard.press('Escape');

  // The site's own search corrects the same word, as the page says.
  await page.keyboard.press('Control+k');
  const modal = page.locator('#sarde-search-modal');
  await modal.locator('input').fill('stemmre');
  await expect(modal.locator('.result').first()).toBeVisible();
});

test('the demo with a synonym finds the page that the site search does not', async ({ page }) => {
  await page.goto('docs/guides/keywords-and-synonyms/');
  await page.getByRole('button', { name: 'Search with a synonym' }).click();
  const demo = page.locator('lantern-modal[instance="demo-0"]');
  await demo.locator('input').fill('i18n');
  await expect(demo.locator('.result-title').first()).toHaveText('Internationalization');
  await expect(demo.locator('.result-title mark').first()).toHaveText('Internationalization');
  await page.keyboard.press('Escape');

  // The site's own search has no table, and this is the one page that says "i18n".
  await page.keyboard.press('Control+k');
  const modal = page.locator('#sarde-search-modal');
  await modal.locator('input').fill('i18n');
  await expect(modal.locator('.result:not(.section):not(.more) .result-title')).toHaveText([
    'Keywords and synonyms',
  ]);
});

test('the search of the site opens and finds a page', async ({ page }) => {
  await page.goto('');
  await page.keyboard.press('Control+k');
  const modal = page.locator('#sarde-search-modal');
  await modal.locator('input').fill('search index');
  await expect(modal.locator('.result-title').first()).toHaveText('Search index');
});
