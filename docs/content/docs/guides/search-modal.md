---
title: Add the search modal
description: "Connect the search modal to a button, the keyboard and your search index"
sidebar:
  order: 4
  label: Search modal
---

The modal opens over the page with a search field, results grouped by page, section filters, and a preview of the selected page.

:::demo[Open the search modal]
:::

Before you start, [install Lantern](/docs/getting-started/installation/) and write a [search index](/docs/guides/search-index/).

## Add the elements

Put one button and one modal on each page:

```html
<button type="button" data-lantern-trigger disabled>Search</button>

<lantern-modal src="/search-index.en.json" lang="en"></lantern-modal>
```

The button is `disabled` until the script below has run, so that a click is never lost.

## Connect them

`bindSearch` enables the button, listens for ::kbd[Ctrl+K] (::kbd[Cmd+K] on a Mac), and loads the modal when a reader first uses the search:

```js title="search.js"
import { bindSearch } from 'lantern-search/ui/loader';

bindSearch({ load: () => import('lantern-search/ui') });
```

→ The button opens the modal. The first use requests the modal, the library and the search index. Later ones request nothing.

Load this script on every page. It is under 2 KB compressed.

## Load the stemmer with a bundler

A [stemmer](/docs/guides/internationalization/#languages-with-a-stemmer) lets `deploying` find "deployed". With a bundler, import it with the modal and set it as `languageData`:

```js title="search.js"
import { bindSearch } from 'lantern-search/ui/loader';

bindSearch({
  load: async () => {
    const [english] = await Promise.all([
      import('lantern-search/stemmers/en'),
      import('lantern-search/ui'),
    ]);
    document.querySelector('lantern-modal').languageData = english;
  },
});
```

Without a bundler, set the `stemmer` attribute to the address of the module.

## Use a button of your own

Any element can open the modal. Name it with a selector:

```js
bindSearch({
  load: () => import('lantern-search/ui'),
  triggers: '.site-search',
});
```

## Choose the shortcut

Pass `shortcut` to open the search with other keys:

```js
bindSearch({ load: () => import('lantern-search/ui'), shortcut: 'Mod+J' });
```

→ ::kbd[Cmd+J] opens the search on a Mac, and ::kbd[Ctrl+J] on other computers. The same keys close it.

A shortcut is one key, after any of these modifiers:

| Modifier | On a Mac | On other computers |
|----------|----------|--------------------|
| `Mod` | Command | Ctrl |
| `Ctrl` | Control | Ctrl |
| `Alt` | Option | Alt |
| `Shift` | Shift | Shift |

The key is a letter, a digit, a punctuation character other than `+`, or `F1` to `F12`. `bindSearch` throws an error for anything else.

For several shortcuts, pass a list:

```js
bindSearch({ load: () => import('lantern-search/ui'), shortcut: ['Mod+K', '/'] });
```

→ ::kbd[/] opens the search too, except while the reader types in a field. The same holds for every shortcut without `Mod` or `Ctrl`.

For no shortcut, pass `shortcut: false`.

Browsers keep some shortcuts for themselves, such as ::kbd[Ctrl+T] for a new tab. Try yours in the browsers that your readers use.

## Show the shortcut on the button

`shortcutLabels` gives the names of the keys for the reader's computer:

```js
import { isMac, shortcutLabels } from 'lantern-search/ui/loader';

const labels = shortcutLabels('Mod+J', isMac());
document.querySelector('.site-search .keys').textContent = labels.join(' ');
```

→ The element shows `⌘ J` on a Mac, and `Ctrl J` on other computers.

To do it in CSS instead, use the `data-lantern-mac` attribute, which `bindSearch` adds to the button on a Mac:

```css
.site-search .key::after {
  content: 'Ctrl K';
}
.site-search[data-lantern-mac] .key::after {
  content: '⌘ K';
}
```

## Remove the link to Lantern

The footer of the modal ends with Lantern's logo and name, which link to this site in a new tab. The link does not send the address of the reader's page, and the logo is part of the script.

To leave the link out, add the `no-credit` attribute:

```html
<lantern-modal src="/search-index.en.json" lang="en" no-credit></lantern-modal>
```

→ The footer has the keyboard hints and the button for full search only.

## Open it from your code

`bindSearch` returns an object whose `open` method loads the modal if needed and opens it:

```js
const search = bindSearch({ load: () => import('lantern-search/ui') });

document.querySelector('#help').addEventListener('click', () => search.open());
```

## Highlight the search on the opened page

With `query-param`, the links of the results carry the search:

```html
<lantern-modal src="/search-index.en.json" query-param="q"></lantern-modal>
```

→ A result for `deploy` links to `/guides/deploy/?q=deploy`.

The parameter has the search as it was typed, with the quotation marks of an [exact phrase](/docs/guides/ranking/#exact-phrases).

Lantern does not highlight words on the page that opens. Read the parameter there with a script of your own.

## Client-side navigation

Some sites replace the page content without a full load. Before the old page goes, call `destroy` on the object that `bindSearch` returned. Call `bindSearch` again for the new page.

## Problems

- **"The search index is not available.":** the browser could not load the file, or an option is wrong. Check the address in `src`, and look in the browser's console.
- **Nothing is found for another form of a word:** the stemmer is not loaded. Check the `stemmer` attribute or `languageData`.
- **The button stays disabled:** `bindSearch` did not run, the button does not match `triggers`, or `shortcut` is not a shortcut. The browser's console shows an error for the last one.
