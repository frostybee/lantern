---
title: Configuration
description: "The four places where Lantern is configured, with the settings most sites change"
sidebar:
  order: 4
---

Lantern has no configuration file. Each kind of setting has its own place:

| To change | Set |
|-----------|-----|
| What is searched, and which pages rank higher | Fields in the [document list](#document-list) |
| Where the modal gets its data, and what it searches | [Attributes](#modal-attributes) of `<lantern-modal>` |
| How the search matches words | [Search options](#search-options) |
| How the modal looks, and its text | [CSS variables and strings](#look-and-text) |

## Document list

Two optional fields of a document affect every search. `section` puts a page under a filter in the modal. `weight` moves a page up or down in the results:

```json title="search-index.en.json"
{
  "id": "/changelog/",
  "url": "/changelog/",
  "title": "Changelog",
  "content": "Every change, by version.",
  "section": "about",
  "weight": 0.5
}
```

→ The modal shows an "About" filter, and the changelog ranks below other pages that match as well.

A changelog repeats the words of many pages, so a weight below `1` suits it. The default is `1`. [The document list](/docs/your-content/document-list/) has every field.

## Modal attributes

These are the attributes most sites set:

| Attribute | Default | Description |
|-----------|---------|-------------|
| `src` | none | The address of the document list. |
| `lang` | the page's language | The language of the documents. |
| `stemmer` | none | The address of the stemmer of the language, the rules that make `deploying` find "deployed". Without it, words match as written. |
| `filters` | none | What every search is limited to, as JSON. |
| `storage-key` | `lantern-recent-searches` | The name the recent searches are saved under. Give each site on one domain its own. |

A site with several versions limits the search to the one the reader is on:

```html
<lantern-modal
  src="/search-index.en.json"
  filters='{"version":"2.0"}'
  storage-key="my-docs-searches"
></lantern-modal>
```

→ Only documents whose `version` is `2.0` are found.

[Components](/docs/reference/components/#settings) lists every attribute.

## Search options

The `options` attribute takes JSON and changes how words match:

| Option | Default | Description |
|--------|---------|-------------|
| `typos` | `true` | When fewer than five pages match, add those that match with one typo. |
| `whole` | `false` | Match whole words only. By default, `inst` finds "install". |
| `match` | `"auto"` | For several words: `"all"` lists only pages with every word, and `"any"` also lists pages with some. `"auto"` lists the pages with every word when there are any, and otherwise those with some. |
| `exactAccents` | `true` | For a query typed with accents, rank text with the same accents a little higher. |
| `fields` | see below | The fields that are searched, and how much each counts. |
| `filterFields` | `section`, `version` | The fields that `filters` can name. |

A match in the title counts 5 times a match in the text, a tag 2.5 times, and the description 2 times. `fields` changes these numbers, or adds a field of your own:

```html
<lantern-modal
  src="/search-index.en.json"
  options='{"typos":false,"fields":[{"name":"keywords","weight":3}]}'
></lantern-modal>
```

→ A search no longer corrects typos, and also finds words in the `keywords` field of each document.

This button opens a modal with `typos` turned off:

<p><button type="button" class="demo-button" data-demo="modal" data-options='{"typos":false}' disabled>Search without typo correction</button></p>

→ Search for a word with one of its letters wrong. This modal finds nothing. The search button at the top of the page finds the word.

If a search finds nothing after a change to `options`, look in the browser's console, which names an option that is wrong.

Code that uses the search library gives these options to `createSearch`. [Search options](/docs/reference/search-options/) lists them all.

## Look and text

The modal reads CSS variables that begin with `--lantern-`. Set them on the element or on any element around it:

```css
lantern-modal {
  --lantern-radius: 0;
  --lantern-accent: #b45309;
  --lantern-mark-bg: #fde68a;
}
```

<p><button type="button" class="demo-button" data-demo="modal" data-class="demo-amber" disabled>Search with these colors</button></p>

→ The modal has square corners, and the matched words are marked in amber. [Style the search](/docs/search-ui/style-it/) lists the variables.

Other CSS rules of the site have no effect inside the modal. It is a web component that draws in a shadow root, a part of the page with styles of its own. Without any variable, the modal is light or dark as the page's `color-scheme` is.

The modal's text is English. To replace some or all of it, set the `strings` property:

```js
document.querySelector('lantern-modal').strings = {
  search: 'Rechercher',
  typeToSearch: 'Tapez pour lancer une recherche',
};
```

→ The search field and the first screen are in French. The strings that are left out stay in English. [Translate the search](/docs/search-ui/translate-it/) lists them.
