---
title: Configuration
description: "The four places where Lanterno is configured, with the settings most sites change"
sidebar:
  order: 4
---

Lanterno has no configuration file. Each kind of setting has its own place:

| To change | Set |
|-----------|-----|
| What is searched, and which pages rank higher | Fields in the [search index](#search-index) |
| Where the modal gets its data, and what it searches | [Attributes](#modal-attributes) of `<lanterno-modal>` |
| How the search matches words | [Search options](#search-options) |
| How the modal looks, and its text | [CSS variables and strings](#look-and-text) |

## Search index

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

A changelog repeats the words of many pages, so a weight below `1` suits it. The default is `1`. [Search index](/docs/guides/search-index/) has every field.

## Modal attributes

These are the attributes most sites set:

| Attribute | Default | Description |
|-----------|---------|-------------|
| `src` | none | The address of the search index. |
| `lang` | the page's language | The language of the documents. |
| `stemmer` | none | The address of the stemmer of the language, the rules that make `deploying` find "deployed". Without it, words match as written. |
| `filters` | none | What every search is limited to, as JSON. |
| `storage-key` | `lanterno-recent-searches` | The name the recent searches are saved under. Give each site on one domain its own. |

A site with several versions limits the search to the one the reader is on:

```html
<lanterno-modal
  src="/search-index.en.json"
  filters='{"version":"2.0"}'
  storage-key="my-docs-searches"
></lanterno-modal>
```

→ Only documents whose `version` is `2.0` are found.

[Components](/docs/reference/components/#settings) lists every attribute.

## Search options

The `options` attribute takes JSON and changes how words match:

| Option | Default | Description |
|--------|---------|-------------|
| `typos` | `true` | Read a mistyped word as the word that was most likely meant. See [Typos](/docs/guides/ranking/#typos). |
| `whole` | `false` | Match whole words only. By default, `inst` finds "install". |
| `match` | `"auto"` | For several words: `"all"` lists only pages with every word, and `"any"` also lists pages with some. `"auto"` lists the pages with every word when there are any, and otherwise those with some. |
| `exactAccents` | `true` | For a query typed with accents, rank text with the same accents a little higher. |
| `fields` | see below | The fields that are searched, and how much each counts. |
| `filterFields` | `section`, `version` | The fields that `filters` can name. |
| `boosts` | see [Search options](/docs/reference/search-options/#boosts) | How much an exact word, a title, a parent page and a synonym count in the ranking. |
| `synonyms` | none | Terms that mean the same on the site, such as `[["k8s","kubernetes"]]`. See [Keywords and synonyms](/docs/guides/keywords-and-synonyms/). |

A match in the title counts 5 times a match in the text, a tag or a keyword 2.5 times, and the description 2 times. `fields` changes these numbers, or adds a field of your own:

```html
<lanterno-modal
  src="/search-index.en.json"
  options='{"typos":false,"fields":[{"name":"summary","weight":3}]}'
></lanterno-modal>
```

→ A search no longer corrects typos, and also finds words in the `summary` field of each document.

This button opens a modal that searches without typo correction (`typos` is `false`):

:::demo[Search without typo correction] options='{"typos":false}'
:::

→ Search for `stemmer` with its last two letters swapped. This modal finds nothing. The search button at the top of the page finds "stemmer".

If a search finds nothing after a change to `options`, look in the browser's console, which names an option that is wrong.

Code that uses the search library gives these options to `createSearch`. [Search options](/docs/reference/search-options/) lists them all.

## Look and text

The modal reads CSS variables that begin with `--lanterno-`. Set them on the element or on any element around it:

```css
lanterno-modal {
  --lanterno-radius: 0;
  --lanterno-accent: #b45309;
  --lanterno-mark-bg: #fde68a;
}
```

:::demo[Search with these colors] theme="amber"
:::

→ The modal has square corners, and the matched words are marked in amber. [Theming and styling](/docs/guides/theming/) lists the variables.

Other CSS rules of the site have no effect inside the modal. It is a web component that draws in a shadow root, a part of the page with styles of its own. Without any variable, the modal is light or dark as the page's `color-scheme` is.

The modal's text is English. To replace some or all of it, set the `strings` property:

```js
document.querySelector('lanterno-modal').strings = {
  search: 'Rechercher',
  typeToSearch: 'Tapez pour lancer une recherche',
};
```

→ The search field and the first screen are in French. The strings that are left out stay in English. [Internationalization](/docs/guides/internationalization/#strings) lists them.
