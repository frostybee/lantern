// An automated accessibility check of each state of the components, with axe. It finds what a rule
// can find, such as a missing name, a wrong role or too little contrast, and not everything.
import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';
import { pressShortcut } from './keys';

// A colour that is still fading from one state to the next would be measured in between.
test.use({ reducedMotion: 'reduce' });

async function check(page: Page, state: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const found = violations.map(
    (violation) =>
      `${violation.id}: ${violation.help}\n` +
      violation.nodes.map((node) => `    ${node.target.join(' ')}`).join('\n'),
  );
  expect(found, `in the state "${state}"`).toEqual([]);
}

for (const theme of ['light', 'dark']) {
  test(`the modal, on a ${theme} page`, async ({ page }) => {
    await page.goto(`modal.html?theme=${theme}`);
    await page.locator('[data-lanterno-trigger]').click();
    const field = page.getByRole('combobox');
    await expect(field).toBeFocused();
    await check(page, 'nothing typed');

    await field.fill('install');
    await expect(page.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
    await check(page, 'results, a page selected');
    await page.keyboard.press('ArrowDown');
    await check(page, 'results, a section selected');

    await page.locator('.chip', { hasText: 'Guides' }).click();
    await expect(page.locator('.chip', { hasText: 'Guides' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await check(page, 'a section chosen');

    await page.keyboard.press('Control+Space');
    await expect(page.locator('.preview-title')).toBeVisible();
    await check(page, 'full search with the preview');

    await field.fill('zebra');
    await expect(page.locator('.empty-title')).toBeVisible();
    await check(page, 'nothing found, in a section');

    await page.keyboard.press('Escape');
    await pressShortcut(page);
    await expect(page.locator('.recent')).toBeVisible();
    await check(page, 'recent searches');
  });

  test(`the blocks, on a ${theme} page`, async ({ page }) => {
    await page.goto(`blocks.html?theme=${theme}`);
    await page.waitForFunction(() => 'componentsReady' in window);
    await check(page, 'nothing typed');
    await page.locator('#docs').getByRole('searchbox').fill('install');
    await expect(page.locator('#docs .preview-title')).toBeVisible();
    await check(page, 'results and the preview');
  });
}
