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

`bindSearch` enables the button, listens for ::kbd[Ctrl+K] and ::kbd[Cmd+K], and loads the modal when a reader first uses the search:

```js title="search.js"
import { bindSearch } from 'lantern-search/ui/loader';

bindSearch({ load: () => import('lantern-search/ui') });
```

→ The button opens the modal. The first use requests the modal, the library and the search index. Later ones request nothing.

Load this script on every page. It is under 1 KB compressed.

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

To show the right key next to the button, use the `data-lantern-mac` attribute, which `bindSearch` adds to the button on a Mac:

```css
.site-search .key::after {
  content: 'Ctrl K';
}
.site-search[data-lantern-mac] .key::after {
  content: '⌘ K';
}
```

If the site uses ::kbd[Ctrl+K] for something else, pass `shortcut: false`.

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
- **The button stays disabled:** `bindSearch` did not run, or the button does not match `triggers`.
