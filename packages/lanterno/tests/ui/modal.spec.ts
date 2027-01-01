// <lanterno-modal> in a browser, on the made-up site of site.ts.
import { type Page, expect, test } from '@playwright/test';
import { pressShortcut } from './keys';
import { WIDGETS, makeSite } from './site';

const trigger = (page: Page) => page.locator('[data-lanterno-trigger]');
const field = (page: Page) => page.getByRole('combobox');
const options = (page: Page) => page.getByRole('option');
const chip = (page: Page, name: string) => page.locator('.chip', { hasText: name });

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`modal.html${query}`);
  await trigger(page).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

async function search(page: Page, term: string): Promise<void> {
  await field(page).fill(term);
  await expect(page.getByRole('status')).toContainText(`'${term}'`);
}

test.describe('opening and closing', () => {
  test('loads the components on first use, and opens with the focus in the field', async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on('request', (request) => requests.push(new URL(request.url()).pathname));
    await page.goto('modal.html');
    await expect(trigger(page)).toBeEnabled();
    await expect(trigger(page)).toHaveAttribute('aria-keyshortcuts', /\+K$/);
    expect(requests.filter((path) => /lanterno-ui\.js|site\.json|stemmers/.test(path))).toEqual([]);

    await trigger(page).click();
    await expect(page.getByRole('dialog', { name: 'Search' })).toBeVisible();
    await expect(field(page)).toBeFocused();
    await expect(page.locator('.hint')).toHaveText('Type to start searching');
    await expect.poll(() => requests.filter((path) => path.endsWith('/site.json'))).toHaveLength(1);
    expect(requests.filter((path) => path.endsWith('/stemmers/en.js'))).toHaveLength(1);
  });

  test('closes with Escape, the close button, the shortcut and a click outside', async ({
    page,
  }) => {
    // Opened from the keyboard: Safari does not focus a button that is clicked, so the focus has
    // nowhere to go back to there.
    await page.goto('modal.html');
    await trigger(page).focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    // Escape closes also when the field has text, which Escape alone would only clear.
    await field(page).fill('install');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger(page)).toBeFocused();

    await pressShortcut(page);
    await expect(dialog).toBeVisible();
    await expect(field(page)).toHaveValue('');
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();

    await pressShortcut(page);
    await expect(dialog).toBeVisible();
    await pressShortcut(page);
    await expect(dialog).toBeHidden();

    await pressShortcut(page);
    await expect(dialog).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(dialog).toBeHidden();
  });

  test('keeps the focus inside while open, and the page behind from scrolling', async ({
    page,
  }) => {
    await open(page);
    const overflow = () => page.evaluate(() => document.documentElement.style.overflow);
    expect(await overflow()).toBe('hidden');
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      // Past the last control of the dialog, the focus leaves the page for the browser's own
      // controls, and the page then names its body. It never lands on the page behind the dialog.
      const focused = await page.evaluate(() => document.activeElement?.localName);
      expect(['lanterno-modal', 'body']).toContain(focused);
    }
    await page.keyboard.press('Escape');
    expect(await overflow()).toBe('');
  });

  test('asks for a longer query before it searches', async ({ page }) => {
    await open(page);
    await field(page).fill('w');
    await expect(page.locator('.hint')).toHaveText('Type at least 2 characters');
    await expect(options(page)).toHaveCount(0);
  });
});

test.describe('results', () => {
  test('lists each page with its matching sections and marks the words', async ({ page }) => {
    await open(page);
    await search(page, 'install');
    await expect(page.getByRole('status')).toContainText("2 results for 'install'");
    await expect(options(page)).toHaveCount(6);

    const first = options(page).first();
    await expect(first.locator('.result-title mark')).toHaveText('Install');
    await expect(first.locator('.result-breadcrumb')).toHaveText('Guides');
    await expect(first.locator('.result-excerpt mark')).toHaveText('Install');
    await expect(first).toHaveAttribute('href', '/guides/install/');
    await expect(options(page).nth(1)).toHaveAttribute('href', /^\/guides\/install\/#/);
    await expect(page.locator('.result.section')).toHaveCount(3);
  });

  test('finds another form of a word with the stemmer of the language', async ({ page }) => {
    await open(page);
    await search(page, 'installing');
    await expect(options(page).first().locator('.result-title')).toHaveText('Install');
  });

  test('shows the other sections of a page when asked, by pointer or by keyboard', async ({
    page,
  }) => {
    await open(page);
    await search(page, 'install');
    const more = page.getByRole('option', { name: 'Show 2 more sections' });
    await more.click();
    await expect(page.locator('.result.section')).toHaveCount(5);
    await expect(more).toHaveCount(0);
    await expect(field(page)).toBeFocused();

    // Again, with the keyboard: the first revealed section takes the row's place and selection.
    await search(page, 'install plugin');
    await search(page, 'install');
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
    await expect(more).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(page.locator('.result.section')).toHaveCount(5);
    await expect(options(page).nth(4)).toHaveAttribute('aria-selected', 'true');
  });

  test('says how many pages each section has, and filters by section', async ({ page }) => {
    await open(page);
    await expect(chip(page, 'All')).toHaveText('All');
    await search(page, 'the search modal');
    await expect(chip(page, 'All')).toHaveText('All2');
    await expect(chip(page, 'Blog')).toHaveText('Blog1');
    await expect(chip(page, 'Reference')).toHaveText('Reference0');

    await chip(page, 'Blog').click();
    await expect(page.getByRole('status')).toContainText("1 result for 'the search modal'");
    await expect(chip(page, 'Blog')).toHaveAttribute('aria-pressed', 'true');
    await expect(chip(page, 'All')).toHaveText('All2');
    await expect(options(page).first().locator('.result-title')).toHaveText('Release notes');
  });

  test('keeps the focus on a chip that is pressed', async ({ page }) => {
    await open(page);
    await search(page, 'the search modal');
    await chip(page, 'Blog').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status')).toContainText("1 result for 'the search modal'");
    await expect(chip(page, 'Blog')).toBeFocused();
  });

  test('brings in more pages when the list is scrolled to its end', async ({ page }) => {
    await open(page);
    await search(page, 'widget');
    await expect(page.getByRole('status')).toContainText(`${WIDGETS} results for 'widget'`);
    await expect(options(page)).toHaveCount(20);
    await page.locator('.results').evaluate((list) => list.scrollTo(0, list.scrollHeight));
    await expect(options(page)).toHaveCount(40);
    await page.locator('.results').evaluate((list) => list.scrollTo(0, list.scrollHeight));
    await expect(options(page)).toHaveCount(WIDGETS);
  });

  for (const mode of ['normal', 'full']) {
    test(`stays where it was scrolled to when pages are added, in ${mode} mode`, async ({
      page,
    }) => {
      await open(page);
      await search(page, 'widget');
      if (mode === 'full') await page.keyboard.press('Control+Space');
      await expect(options(page).first()).toHaveClass(/selected/);
      const list = page.locator('.results');
      const before = await list.evaluate((el) => {
        el.scrollTo(0, el.scrollHeight);
        return el.scrollTop;
      });
      await expect(options(page)).toHaveCount(40);
      expect(await list.evaluate((el) => el.scrollTop)).toBeCloseTo(before, 0);
    });
  }

  test('leaves the count to the chips and to screen readers', async ({ page }) => {
    await open(page);
    await search(page, 'install');
    await expect(page.getByRole('status')).toContainText("2 results for 'install'");
    await expect(page.locator('.count')).toBeEmpty();
    expect((await page.locator('.count').boundingBox())!.height).toBe(0);
  });

  test('opens the first result with Enter, right after typing', async ({ page }) => {
    await open(page);
    await search(page, 'deploy');
    await page.keyboard.press('Enter');
    await page.waitForURL('**/guides/deploy/');
  });

  test('leaves the keys to an input method while a word is composed', async ({ page }) => {
    await open(page);
    await search(page, 'install');
    const press = (init: { key: string; isComposing?: boolean; keyCode?: number }) =>
      field(page).evaluate((input, given) => {
        input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...given }));
      }, init);
    await press({ key: 'ArrowDown', isComposing: true });
    await expect(options(page).first()).toHaveClass(/selected/);
    await press({ key: 'Enter', isComposing: true });
    await press({ key: 'Enter', keyCode: 229 });
    await expect(page.getByRole('dialog')).toBeVisible();
    await press({ key: 'ArrowDown' });
    await expect(options(page).nth(1)).toHaveAttribute('aria-selected', 'true');
  });

  test('selects with the arrow keys, with the focus in the field, and opens with Enter', async ({
    page,
  }) => {
    await open(page);
    await search(page, 'deploy');
    await expect(field(page)).toHaveAttribute('aria-expanded', 'true');
    const first = options(page).first();
    await expect(first).toHaveClass(/selected/);
    await expect(field(page)).toBeFocused();
    await search(page, 'install');
    const second = options(page).nth(1);
    await page.keyboard.press('ArrowDown');
    await expect(second).toHaveAttribute('aria-selected', 'true');
    await expect(first).toHaveAttribute('aria-selected', 'false');
    await expect(field(page)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(first).toHaveAttribute('aria-selected', 'true');
    // Once more is back in the field. The first row stays highlighted, and Enter opens it.
    await page.keyboard.press('ArrowUp');
    await expect(first).toHaveClass(/selected/);

    await page.keyboard.press('Enter');
    await page.waitForURL('**/guides/install/');
  });

  test('closes when a result is followed, also to a place on the open page', async ({ page }) => {
    await page.route('**/fixtures/site.json', (route) =>
      route.fulfill({
        json: [{ id: 'end', url: '#end', title: 'The end', content: 'The end of the page.' }],
      }),
    );
    await open(page);
    await search(page, 'end');
    await options(page).first().click();
    await expect(page.getByRole('dialog')).toBeHidden();
    expect(new URL(page.url()).hash).toBe('#end');
  });

  test('carries the query in result links when asked', async ({ page }) => {
    await open(page, '?query-param=q');
    await search(page, 'install');
    await expect(options(page).first()).toHaveAttribute('href', '/guides/install/?q=install');
    await expect(options(page).nth(1)).toHaveAttribute('href', /^\/guides\/install\/\?q=install#/);
  });

  test('says what to try when nothing matches, and offers every section', async ({ page }) => {
    await open(page);
    await field(page).fill('zebra');
    await expect(page.locator('.empty-title')).toHaveText('No results found.');
    await expect(page.locator('.empty-tips li')).toHaveCount(2);
    await expect(page.locator('.empty-action')).toHaveCount(0);

    await field(page).fill('install');
    await chip(page, 'Blog').click();
    await expect(page.locator('.empty-title')).toBeVisible();
    await page.getByRole('button', { name: 'Try searching in all sections' }).click();
    await expect(page.getByRole('status')).toContainText("2 results for 'install'");
    await expect(chip(page, 'All')).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('the shortcut', () => {
  const dialog = (page: Page) => page.getByRole('dialog');

  async function bind(page: Page, shortcut: unknown): Promise<void> {
    await page.goto(`modal.html?shortcut=${encodeURIComponent(JSON.stringify(shortcut))}`);
    await page.waitForFunction(() => 'componentsReady' in window);
  }

  test('is the one that the site chooses', async ({ page }) => {
    await bind(page, 'Mod+J');
    await expect(trigger(page)).toHaveAttribute('aria-keyshortcuts', /^(Control|Meta)\+J$/);
    await pressShortcut(page, 'k');
    await pressShortcut(page, 'Shift+j');
    await expect(dialog(page)).toBeHidden();
    await pressShortcut(page, 'j');
    await expect(dialog(page)).toBeVisible();
    await pressShortcut(page, 'j');
    await expect(dialog(page)).toBeHidden();
  });

  test('can be one of several, and a character when nothing is typed into', async ({ page }) => {
    await bind(page, ['Mod+K', '/']);
    await expect(trigger(page)).toHaveAttribute('aria-keyshortcuts', /^(Control|Meta)\+K \/$/);
    await page.evaluate(() => {
      document
        .querySelector('main')!
        .insertAdjacentHTML(
          'afterbegin',
          '<input id="name"><p id="note" contenteditable="true">Note</p>',
        );
    });

    await page.locator('#name').focus();
    await page.keyboard.press('/');
    await expect(page.locator('#name')).toHaveValue('/');
    await page.locator('#note').focus();
    await page.keyboard.press('/');
    await expect(page.locator('#note')).toContainText('/');
    await expect(dialog(page)).toBeHidden();

    // Ctrl+K types nothing, so it works from a field too.
    await page.locator('#name').focus();
    await pressShortcut(page);
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();

    await page.locator('#other').focus();
    await page.keyboard.press('/');
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveValue('');
    // The field of the modal is in a shadow root.
    await page.keyboard.press('/');
    await expect(field(page)).toHaveValue('/');
    await expect(dialog(page)).toBeVisible();
  });

  test('can be turned off', async ({ page }) => {
    await bind(page, false);
    await expect(trigger(page)).toBeEnabled();
    await expect(trigger(page)).not.toHaveAttribute('aria-keyshortcuts');
    await page.keyboard.press('Control+k');
    await page.keyboard.press('Meta+k');
    await expect(dialog(page)).toBeHidden();
    await trigger(page).click();
    await expect(dialog(page)).toBeVisible();
  });

  test('is refused when it cannot be read', async ({ page }) => {
    const error = page.waitForEvent('pageerror');
    await page.goto('modal.html?shortcut=%22Cmd%2BK%22');
    expect((await error).message).toContain('"Cmd+K" is not a shortcut');
  });
});

test.describe('recent searches', () => {
  test('saves a search, offers it again and clears the list', async ({ page }) => {
    await open(page);
    await search(page, 'install');
    await page.keyboard.press('Escape');
    await pressShortcut(page);
    await expect(page.locator('.recent-header')).toContainText('Recent');
    await page.getByRole('button', { name: 'install' }).click();
    await expect(field(page)).toHaveValue('install');
    await expect(field(page)).toBeFocused();
    await expect(page.getByRole('status')).toContainText("2 results for 'install'");

    await field(page).fill('');
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(page.locator('.hint')).toHaveText('Type to start searching');
    expect(await page.evaluate(() => localStorage.getItem('lanterno-test'))).toBeNull();
  });

  test('keeps the searches of each storage key apart', async ({ page }) => {
    await open(page);
    await search(page, 'install');
    await open(page, '?storage-key=another-site');
    await expect(page.locator('.hint')).toHaveText('Type to start searching');
  });
});

test.describe('full search', () => {
  test('lists one row per page and previews the selected one', async ({ page }) => {
    await open(page);
    await search(page, 'install');
    await page.getByRole('button', { name: 'Full Search' }).click();
    await expect(page.locator('.panel')).toHaveClass(/full/);
    await expect(options(page)).toHaveCount(2);
    await expect(options(page).first()).toHaveClass(/selected/);
    const first = options(page).first();
    await expect(first.locator('.badge')).toHaveText('7');
    await expect(first.locator('.badge')).toHaveAttribute('title', '7 matches in this page');
    await expect(first.locator('.compact-breadcrumb')).toHaveText('Guides');
    await expect(first).not.toContainText('/guides/');
    // One match is what a result has at least, so it is not counted.
    await expect(options(page).nth(1).locator('.badge')).toHaveCount(0);

    const preview = page.getByRole('region', { name: 'Preview' });
    await expect(preview.locator('.preview-title')).toHaveText('Install');
    await expect(preview.getByRole('link', { name: 'Open page' })).toHaveText('Open page');
    await expect(preview.locator('.preview-match-count')).toHaveText('7 matches in this page');
    await expect(preview.locator('.preview-tag')).toHaveText(['setup', 'install']);
    const sections = preview.getByRole('group', { name: 'Matching sections' });
    await expect(sections.locator('.preview-card .preview-heading')).toHaveCount(5);
    // One card more, for the text of the page itself.
    await expect(preview.locator('.preview-card')).toHaveCount(6);
    await expect(preview.locator('.preview-snippet mark').first()).toBeVisible();
  });

  test('draws the sections as a tree under their page, in both modes', async ({ page }) => {
    await open(page);
    await search(page, 'install');
    // The line of each section of the first page: whether it runs down the whole row, or ends at its branch.
    const lines = (rows: string) =>
      page.locator(rows).evaluateAll((elements) =>
        elements.map((element) => {
          const { height } = element.getBoundingClientRect();
          const line = parseFloat(getComputedStyle(element, '::before').height);
          return Math.abs(line - height) < 1 ? 'on' : line < height ? 'end' : 'over';
        }),
      );
    const rows = await lines('.result.section, .result.more');
    expect(rows.length).toBeGreaterThan(2);
    expect(rows[rows.length - 1]).toBe('end');
    expect(rows[0]).toBe('on');
    const title = (await page.locator('.result-title').first().boundingBox())!;
    const icon = (await page.locator('.result.section .result-icon').first().boundingBox())!;
    expect(icon.x).toBeGreaterThan(title.x - 8);

    await page.keyboard.press('Control+Space');
    const cards = await lines('.preview-sections .preview-card');
    expect(cards.slice(0, -1).every((line) => line === 'on')).toBe(true);
    expect(cards[cards.length - 1]).toBe('end');
    const name = (await page.locator('.preview-title').boundingBox())!;
    const heading = (await page.locator('.preview-heading').first().boundingBox())!;
    expect(heading.x).toBeGreaterThan(name.x + 16);
  });

  test('opens the page or a section from the card of its matches', async ({ page }) => {
    for (const [card, address] of [
      [0, '/guides/install/'],
      [1, /\/guides\/install\/#\w+$/],
    ] as const) {
      await open(page);
      await search(page, 'install');
      await page.keyboard.press('Control+Space');
      await page.locator('.preview-card').nth(card).click();
      await page.waitForURL(typeof address === 'string' ? `**${address}` : address);
    }
  });

  test('leaves a click that asks for a new tab to the browser', async ({ page }) => {
    await open(page);
    await search(page, 'install');
    await page.keyboard.press('Control+Space');
    const card = page.locator('.preview-card').first();
    await expect(card).toBeVisible();
    // Whether the click was cancelled is read, and then the tab is kept from opening.
    const cancelled = await card.evaluate((link) => {
      let result: boolean | undefined;
      window.addEventListener(
        'click',
        (event) => {
          result = event.defaultPrevented;
          event.preventDefault();
        },
        { once: true },
      );
      link.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, ctrlKey: true }),
      );
      return result;
    });
    expect(cancelled).toBe(false);
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('shows the preview of another page from its beginning', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 420 });
    await page.route('**/fixtures/site.json', (route) =>
      route.fulfill({
        json: [1, 2].flatMap((n) => [
          { id: `${n}`, url: `/${n}/`, title: `Panel ${n}`, content: 'A panel.', kind: 'page' },
          ...['a', 'b', 'c', 'd', 'e', 'f'].map((anchor) => ({
            id: `${n}${anchor}`,
            url: `/${n}/#${anchor}`,
            title: `Part ${anchor}`,
            content: 'More about the panel.',
            kind: 'heading',
            anchor,
          })),
        ]),
      }),
    );
    await open(page);
    await search(page, 'panel');
    await page.keyboard.press('Control+Space');
    const preview = page.locator('.preview');
    const top = () => preview.evaluate((element) => element.scrollTop);
    await preview.evaluate((element) => element.scrollTo(0, element.scrollHeight));
    expect(await top()).toBeGreaterThan(50);
    await page.keyboard.press('ArrowDown');
    await expect(options(page).nth(1)).toHaveAttribute('aria-selected', 'true');
    expect(await top()).toBe(0);
  });

  test('follows the selection, by keyboard and by pointer, and opens from the preview', async ({
    page,
  }) => {
    await open(page);
    await search(page, 'install');
    await page.keyboard.press('Control+Space');
    const title = page.locator('.preview-title');
    await expect(title).toHaveText('Install');
    await page.keyboard.press('ArrowDown');
    await expect(title).toHaveText('Deploy');
    await expect(page.locator('.preview-match-count')).toHaveText('1 match in this page');

    // A click on a row shows it in the preview and does not leave the page.
    await options(page).first().click();
    await expect(title).toHaveText('Install');
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(field(page)).toBeFocused();

    await page.keyboard.press('Control+Space');
    await expect(page.locator('.panel')).not.toHaveClass(/full/);
    await expect(page.getByRole('button', { name: 'Full Search' })).toHaveAttribute(
      'title',
      'Switch to Full Search (Ctrl+Space)',
    );

    await page.keyboard.press('Control+Space');
    await page.getByRole('link', { name: 'Open page' }).click();
    await page.waitForURL('**/guides/install/');
  });

  test('says what a query with a typo was read as, and marks that', async ({ page }) => {
    await open(page, '?query-param=q');
    await search(page, 'instal lantren');
    await expect(page.locator('.corrected')).toHaveText("Showing results for 'instal lantern'");
    await expect(page.locator('mark', { hasText: 'lantern' }).first()).toBeVisible();
    await expect(options(page).first()).toHaveAttribute('href', /q=instal%20lantern/);
    await search(page, 'install');
    await expect(page.locator('.corrected')).toHaveCount(0);
  });

  test('finds and marks a phrase between quotation marks, and nothing else', async ({ page }) => {
    await open(page);
    await search(page, '"install worked"');
    await page.keyboard.press('Control+Space');
    await expect(page.locator('.preview-snippet mark')).toHaveText(['install worked']);
    // "Install with npm" has both words, but not together.
    await field(page).fill('"install npm"');
    await expect(options(page)).toHaveCount(0);
  });

  test('marks a page that was found only by allowing a typo', async ({ page }) => {
    await open(page);
    await search(page, 'sidebra');
    await page.keyboard.press('Control+Space');
    const badge = options(page).first().locator('.badge');
    await expect(badge).toHaveText('~');
    await expect(badge).toHaveAttribute('title', 'Fuzzy match');
  });
});

test.describe('for a screen reader', () => {
  const status = (page: Page) => page.getByRole('status');

  // Keeps what the region holds after each change, from now on.
  async function record(page: Page): Promise<() => Promise<string[]>> {
    const log = await status(page).evaluateHandle((region) => {
      const texts: string[] = [];
      new MutationObserver(() => texts.push(region.textContent ?? '')).observe(region, {
        childList: true,
      });
      return texts;
    });
    return () => log.jsonValue();
  }

  test('one region is there from the start, and says what was found', async ({ page }) => {
    await open(page);
    await expect(status(page)).toHaveCount(1);
    await expect(status(page)).toBeEmpty();
    const region = await status(page).elementHandle();

    await field(page).fill('install');
    await expect(status(page)).toContainText("2 results for 'install'");
    await field(page).fill('instal lantren');
    await expect(status(page).locator('div')).toHaveText([
      /results? for 'instal lantren'$/,
      "Showing results for 'instal lantern'",
      'Install',
    ]);
    expect(await region.evaluate((element) => element.isConnected)).toBe(true);
    await field(page).fill('');
    await expect(status(page)).toBeEmpty();
  });

  test('a query that is too short or finds nothing says so, each time', async ({ page }) => {
    await open(page);
    await field(page).fill('z');
    await expect(status(page)).toHaveText('Type at least 2 characters');
    await field(page).fill('zebra');
    await expect(status(page)).toHaveText('No results found.');
    // The region is emptied for another query, so the same words are a change in it.
    const said = await record(page);
    await field(page).fill('zebras');
    await expect.poll(said).toEqual(['', 'No results found.']);
  });

  test('the focus stays in the field, and the row that is moved to is announced', async ({
    page,
  }) => {
    const moved = page.locator('lanterno-modal [aria-live]');
    await open(page);
    await field(page).fill('inst');
    await expect(status(page).locator('div')).toHaveText(["2 results for 'inst'", 'Install']);
    await expect(options(page).first()).toHaveClass(/selected/);
    await expect(moved).toBeEmpty();

    // The first row is highlighted already, so the arrow down goes past it.
    await page.keyboard.press('ArrowDown');
    await expect(moved).toHaveText('Verify the install, Section of Install');
    await page.keyboard.press('ArrowUp');
    await expect(moved).toHaveText('Install');
    await page.keyboard.press('ArrowDown');
    await expect(options(page).nth(1)).toHaveAttribute('aria-selected', 'true');
    // Narrator on Windows 10 follows this attribute out of the field, and the next keys are lost.
    await expect(field(page)).not.toHaveAttribute('aria-activedescendant');
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
    await expect(moved).toHaveText('Show 2 more sections');
    // The first section that is revealed takes the place of that row, and is announced.
    await page.keyboard.press('Enter');
    await expect(moved).toHaveText('Requirements, Section of Install');

    // More typing starts a new list, in which nothing is moved to yet.
    await field(page).pressSequentially('all');
    await expect(status(page)).toContainText("2 results for 'install'");
    await expect(moved).toBeEmpty();

    await page.keyboard.press('Control+Space');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    await expect(moved).toHaveText('Install, 7 matches in this page');
  });

  test('the field says which keys to use, also when the reader comes back to it', async ({
    page,
  }) => {
    const moved = page.locator('lanterno-modal [aria-live]');
    const keys = 'Up and down arrows to navigate, Enter to select, Esc to close';
    await open(page);
    await expect(field(page)).toHaveAccessibleDescription(keys);
    await search(page, 'install');
    await expect(moved).toBeEmpty();

    // Up from the first row. The row stays highlighted, and Enter still opens it.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    await expect(moved).toHaveText('Install');
    await page.keyboard.press('ArrowUp');
    await expect(moved).toHaveText(`Search, install, ${keys}`);
    await expect(options(page).first()).toHaveClass(/selected/);
    await expect(options(page).first()).toHaveAttribute('aria-selected', 'false');

    // A click in the field, which has the focus already.
    await page.keyboard.press('ArrowDown');
    await expect(moved).toHaveText('Verify the install, Section of Install');
    await field(page).click();
    await expect(moved).toHaveText(`Search, install, ${keys}`);

    // A field that gets the focus is read by the screen reader itself, and is not said twice.
    await search(page, 'deploy');
    await page.getByRole('button', { name: 'Full Search' }).focus();
    await field(page).click();
    await expect(field(page)).toBeFocused();
    await expect(moved).toBeEmpty();
  });

  test('a section that is chosen gives its own count', async ({ page }) => {
    await open(page);
    await search(page, 'the search modal');
    await expect(status(page)).toContainText("2 results for 'the search modal'");
    await chip(page, 'Blog').click();
    await expect(status(page)).toContainText("1 result for 'the search modal'");
  });

  test('opening more sections repeats no message', async ({ page }) => {
    await open(page);
    await search(page, 'install');
    const said = await record(page);
    await page.getByRole('option', { name: 'Show 2 more sections' }).click();
    await page.keyboard.press('Control+Space');
    // Longer than the wait before a message.
    await page.waitForTimeout(800);
    expect(await said()).toEqual([]);
  });

  test('a slow search says that it is loading', async ({ page }) => {
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route('**/fixtures/site.json', async (route) => {
      await held;
      await route.continue();
    });
    await open(page);
    await field(page).fill('install');
    await expect(status(page)).toHaveText('Loading results');
    answer();
    await expect(status(page)).toContainText("2 results for 'install'");
  });

  test('an index that does not load is said each time the modal opens', async ({ page }) => {
    await page.route('**/fixtures/site.json', (route) => route.fulfill({ status: 404, body: '' }));
    await open(page);
    await expect(status(page)).toHaveText('The search index is not available.');
    await page.keyboard.press('Escape');
    const region = page.locator('lanterno-modal [role="status"]');
    await expect(region).toBeEmpty();
    // Nothing is said in a modal that is closed.
    await page.waitForTimeout(800);
    await expect(region).toBeEmpty();
    await trigger(page).click();
    await expect(status(page)).toHaveText('The search index is not available.');
  });

  test('a section names its page, and a count says what it counts', async ({ page }) => {
    await open(page);
    await search(page, 'install');
    await expect(
      page.getByRole('option', { name: /^Verify the install ?, Section of Install\b/ }),
    ).toHaveCount(1);
    await expect(options(page).first()).not.toHaveAccessibleName(/Section of/);

    await page.keyboard.press('Control+Space');
    await expect(options(page).first()).toHaveAccessibleName(
      /^Install ?, 7 matches in this page ?Guides$/,
    );
    await field(page).fill('sidebra');
    await expect(options(page).first()).toHaveAccessibleName(/, Fuzzy match/);
    await expect(options(page).first()).not.toHaveAccessibleName(/~/);
  });

  test('the hidden text gives nothing to scroll to', async ({ page }) => {
    await open(page);
    await search(page, 'widget');
    for (const selector of ['.panel', '.content', '.body']) {
      const extra = await page
        .locator(selector)
        .evaluate((element) => element.scrollHeight - element.clientHeight);
      expect(extra, selector).toBeLessThanOrEqual(1);
    }
  });
});

test.describe('the search index', () => {
  test('is searched while it is still growing, and again when it is complete', async ({ page }) => {
    const site = makeSite();
    let calls = 0;
    await page.route('**/fixtures/site.json', (route) => {
      const complete = ++calls > 3;
      return route.fulfill({
        json: {
          documents: complete ? site : site.slice(0, 6),
          building: !complete,
          revision: complete ? 2 : 1,
        },
      });
    });
    await open(page);
    await expect(page.locator('.status')).toHaveText('Indexing pages: 1 found so far');
    await field(page).fill('widget');
    await expect(page.locator('.empty-title')).toBeVisible();
    // The list is complete after a few requests: the query on screen finds its pages.
    await expect(page.getByRole('status')).toContainText(`${WIDGETS} results for 'widget'`);
    await expect(page.locator('.status')).toBeHidden();
  });

  test('and the language data can be given in memory, with nothing fetched', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (request) => requests.push(new URL(request.url()).pathname));
    await page.goto('modal.html?eager');
    await page.waitForFunction(() => 'componentsReady' in window);
    await page.locator('lanterno-modal').evaluate((modal) => {
      const settings = modal as HTMLElement & {
        documents: object[];
        languageData: { stemmer(word: string): string; stopwords: string[] };
      };
      settings.documents = [
        { id: '/a/', url: '/a/', title: 'Given in memory', content: 'Three pages were given.' },
      ];
      settings.languageData = { stemmer: (word) => word.replace(/s$/, ''), stopwords: ['were'] };
    });
    await trigger(page).click();
    await search(page, 'page');
    await expect(options(page).first().locator('.result-title')).toHaveText('Given in memory');
    await expect(options(page).first().locator('.result-excerpt mark')).toHaveText('pages');
    expect(requests.filter((path) => /site\.json|stemmers/.test(path))).toEqual([]);
  });

  test('that cannot be loaded is reported', async ({ page }) => {
    await page.route('**/fixtures/site.json', (route) => route.fulfill({ status: 404, body: '' }));
    await open(page);
    await expect(page.locator('.status')).toHaveText('The search index is not available.');
  });
});

test.describe('the page around it', () => {
  test('a small screen gets the whole screen, without the preview and the key hints', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 400, height: 700 });
    await open(page);
    await search(page, 'install');
    const box = await page.locator('.panel').boundingBox();
    // Firefox can measure a size a small part of a pixel off.
    expect(box).toMatchObject({
      x: expect.closeTo(0, 1),
      y: expect.closeTo(0, 1),
      width: expect.closeTo(400, 1),
      height: expect.closeTo(700, 1),
    });
    await expect(page.locator('.footer')).toBeHidden();
    await page.keyboard.press('Control+Space');
    await expect(page.locator('.preview')).toBeHidden();
    await expect(options(page).first()).toBeVisible();
  });

  test('reads right to left on a page that does', async ({ page }) => {
    await open(page, '?dir=rtl');
    await search(page, 'install');
    const icon = await page.locator('.input-icon').boundingBox();
    const input = await field(page).boundingBox();
    expect(icon!.x).toBeGreaterThan(input!.x);
    await options(page).first().hover();
    const flipped = await page
      .locator('.result-arrow svg')
      .first()
      .evaluate((svg) => getComputedStyle(svg).transform);
    expect(flipped).toBe('matrix(-1, 0, 0, 1, 0, 0)');
  });

  test('follows the colour scheme of the page, and the variables of the site', async ({ page }) => {
    const background = () =>
      page.locator('.panel').evaluate((panel) => getComputedStyle(panel).backgroundColor);
    await open(page);
    expect(await background()).toBe('rgb(255, 255, 255)');
    await open(page, '?theme=dark');
    expect(await background()).toBe('rgb(30, 30, 46)');

    await page.locator('lanterno-modal').evaluate((modal: HTMLElement) => {
      modal.style.setProperty('--lanterno-bg', 'rgb(1, 2, 3)');
      modal.style.setProperty('--lanterno-mark-bg', 'rgb(4, 5, 6)');
      modal.style.setProperty('--lanterno-backdrop-filter', 'blur(4px)');
    });
    const filter = await page
      .locator('dialog')
      .evaluate((dialog) => getComputedStyle(dialog, '::backdrop').backdropFilter);
    expect(filter).toBe('blur(4px)');
    expect(await background()).toBe('rgb(1, 2, 3)');
    await search(page, 'install');
    const mark = page.locator('.result-excerpt mark').first();
    expect(await mark.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe(
      'rgb(4, 5, 6)',
    );
  });

  test('shows the strings of the site, with the plural forms of its language', async ({ page }) => {
    const strings = {
      search: 'Rechercher',
      typeToSearch: 'Tapez pour chercher',
      resultsCount_one: '{count} résultat pour « {term} »',
      resultsCount_other: '{count} résultats pour « {term} »',
      moreSections_other: 'Afficher {count} sections de plus',
    };
    await open(page, `?lang=fr&strings=${encodeURIComponent(JSON.stringify(strings))}`);
    await expect(page.getByRole('dialog', { name: 'Rechercher' })).toBeVisible();
    await expect(page.locator('.hint')).toHaveText('Tapez pour chercher');
    await expect(field(page)).toHaveAttribute('placeholder', 'Rechercher');
    await field(page).fill('deploy');
    await expect(page.getByRole('status')).toContainText('1 résultat pour « deploy »');
    await field(page).fill('install');
    await expect(page.getByRole('status')).toContainText('2 résultats pour « install »');
    await expect(page.locator('.more-label')).toHaveText('Afficher 2 sections de plus');
    // A string the site leaves out is in English.
    await expect(page.getByRole('button', { name: 'Close' })).toBeVisible();
  });

  test('links to Lanterno, with the words around the name in full search', async ({ page }) => {
    await open(page);
    // The name is the whole sentence in both modes.
    const credit = page.getByRole('link', {
      name: 'Search by Lanterno (opens in a new tab)',
      exact: true,
    });
    await expect(credit).toHaveAttribute('href', 'https://frostybee.github.io/lanterno/');
    await expect(credit).toHaveAttribute('target', '_blank');
    await expect(credit).toHaveAttribute('rel', 'noopener noreferrer');
    const words = credit.getByText('Search by');
    const keys = page.locator('.mode-keys');
    await expect(credit.locator('.credit-name')).toBeVisible();
    await expect(words).toBeHidden();
    await expect(keys).toBeHidden();

    await page.keyboard.press('Control+Space');
    await expect(words).toBeVisible();
    await expect(keys).toBeVisible();
  });

  test('leaves the link to Lanterno out when the site says so', async ({ page }) => {
    await open(page, '?no-credit');
    const credit = page.locator('.credit');
    const keys = page.locator('.mode-keys');
    await expect(credit).toBeHidden();
    await expect(keys).toBeVisible();

    const modal = page.locator('lanterno-modal');
    await modal.evaluate((element) => element.removeAttribute('no-credit'));
    await expect(credit).toBeVisible();
    await expect(keys).toBeHidden();
    await modal.evaluate((element) => Object.assign(element, { noCredit: true }));
    await expect(modal).toHaveAttribute('no-credit', '');
    await expect(credit).toBeHidden();
  });

  test('puts the name of Lanterno where the language of the site has it', async ({ page }) => {
    const strings = encodeURIComponent(JSON.stringify({ searchBy: '{name} で検索' }));
    await open(page, `?strings=${strings}`);
    await page.keyboard.press('Control+Space');
    const credit = page.getByRole('link', {
      name: 'Lanterno で検索 (opens in a new tab)',
      exact: true,
    });
    const name = await credit.locator('.credit-name').boundingBox();
    const words = await credit.getByText('で検索').boundingBox();
    expect(words!.x).toBeGreaterThan(name!.x);
  });

  test('keeps the footer on one line, and leaves out a hint that does not fit', async ({
    page,
  }) => {
    const footer = page.locator('.footer');
    // Where each hint is: inside the box of the hints, outside it, or cut.
    const hints = () =>
      page.locator('.hints').evaluate((element) => {
        const box = element.getBoundingClientRect();
        return [...element.children].map((hint) => {
          const { top, bottom, left, right } = hint.getBoundingClientRect();
          if (top >= box.bottom - 1) return 'out';
          const inside = bottom <= box.bottom + 1 && left >= box.left - 1 && right <= box.right + 1;
          return inside ? 'in' : 'cut';
        });
      });
    await open(page);
    const english = await footer.boundingBox();
    // How many fit depends on the font of the computer.
    expect(await hints()).not.toContain('cut');

    const strings = {
      kbdNavigate: 'zum Navigieren',
      kbdSelect: 'zum Auswählen',
      kbdClose: 'zum Schließen',
      fullSearch: 'Erweiterte Suche',
      simpleSearch: 'Einfache Suche',
    };
    await open(page, `?lang=de&strings=${encodeURIComponent(JSON.stringify(strings))}`);
    expect((await footer.boundingBox())!.height).toBeCloseTo(english!.height, 0);
    expect(await hints()).not.toContain('cut');
    expect((await hints())[2]).toBe('out');
    const panel = await page.locator('.panel').boundingBox();
    const credit = await page.locator('.credit').boundingBox();
    expect(credit!.x + credit!.width).toBeLessThan(panel!.x + panel!.width);

    // A wider modal has room for all of them.
    await page
      .locator('lanterno-modal')
      .evaluate((modal: HTMLElement) => modal.style.setProperty('--lanterno-width', '75rem'));
    await expect.poll(hints).toEqual(['in', 'in', 'in']);
  });

  test('takes the search options of the site', async ({ page }) => {
    await open(page);
    await search(page, 'sidebra');
    await expect(options(page).first()).toBeVisible();

    await open(page, `?options=${encodeURIComponent('{"typos":false}')}`);
    await field(page).fill('sidebra');
    await expect(page.locator('.empty-title')).toBeVisible();
    await search(page, 'sidebar');
  });

  test('limits every search with the filters of the site', async ({ page }) => {
    await open(page, `?filters=${encodeURIComponent('{"section":["blog"]}')}`);
    await search(page, 'search');
    await expect(options(page)).toHaveCount(1);
    await expect(options(page).first().locator('.result-title')).toHaveText('Release notes');
  });
});
