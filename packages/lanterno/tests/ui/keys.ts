import { type Page, expect } from '@playwright/test';

/** Presses the shortcut of the search, with the key that the loader took for `Mod`: a browser under
 * test can say that it runs on a Mac. `trigger` finds the search button of the page. */
export async function pressShortcut(
  page: Page,
  key = 'k',
  trigger = '[data-lanterno-trigger]',
): Promise<void> {
  const button = page.locator(trigger).first();
  // The loader sets the attribute when it is ready, and the shortcut works from then on.
  await expect(button).toHaveAttribute('aria-keyshortcuts', /./);
  const mac = (await button.getAttribute('data-lanterno-mac')) !== null;
  await page.keyboard.press(`${mac ? 'Meta' : 'Control'}+${key}`);
}
