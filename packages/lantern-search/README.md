# lantern-search

Client-side search for documentation sites. The site build writes a search index, a JSON file that lists the pages, and the browser searches it, so a site needs no search server.

> **Unstable:** the API can change in any `0.x` release. Version 1.0 will be the first stable release.

A search gives these results:

- Pages, each with its matching sections, so that a page with many matching sections is listed once.
- Other forms of a word (`deploying` finds "deployed"), through a stemmer module for each of 37 languages.
- Words with or without their accents (`informacion` finds "información").
- For a query of several words, the pages that have every word, ordered by how close together the words are.
- For a phrase between quotation marks, only the pages that have those words in that order.
- Names from code, such as `var_dump` or `box-shadow`, as one word.
- For a mistyped word, the pages with the word that was most likely meant (`positon` finds "position").
- The positions to highlight and to quote, as offsets into your text. The library writes no HTML.

## Install

```sh
npm install lantern-search
```

The package has ES modules only, and includes its TypeScript declarations.

## Search from JavaScript

Pass the documents of one language to `createSearch`, with the stemmer module of that language. This example loads the search index that the site build wrote and searches it:

```js
import { createSearch } from 'lantern-search';
import { stemmer, stopwords } from 'lantern-search/stemmers/en';

const documents = await (await fetch('/search-index.en.json')).json();
const search = await createSearch({ language: 'en', stemmer, stopwords, documents });

const { pages, total } = await search.query('install plugin', { limit: 10 });
for (const { page, sections } of pages) {
  console.log(page.title, page.url);
  for (const { document } of sections) console.log('  ', document.title, document.url);
}
```

`pages` holds the pages found, best first. `total` is the number of pages found, including those that `limit` leaves out. Each page has:

- `url`: the URL of the page.
- `page`: the page's own document, with every field you gave it.
- `sections`: the matching headings of the page, best first, each as `{ document }`.
- `sectionTotal`: the number of matching sections, including those that the `sections` option leaves out.
- `fuzzy`: `true` when the page was found by correcting a typo. The result then has `corrected`, the corrected query, when its first pages are for that text.

## Documents

Write one document for each page, and one for each heading of a page with the text under that heading. Only `id`, `url` and `title` are required.

| Field | Type | Use |
|---|---|---|
| `id` | string | A unique name for the document. |
| `url` | string | The address of the page. For a heading: the URL of its page, then `#` and the anchor of the heading. |
| `title` | string | The title of the page, or the text of the heading. Searched. |
| `kind` | `'page'` or `'heading'` | A document without a `kind` is a page. |
| `content` | string | The text of the page before its first heading, or the text under the heading. Searched. |
| `description` | string | Searched. |
| `tags` | string[] | Searched. |
| `section`, `version` | string | Fields to filter on. A heading without one has the value of its page. |
| `weight` | number | Multiplies the score of the document, and for a page also of its sections. Use a value below 1 to demote a page such as a changelog. Default 1. |

A document can have other fields. Each comes back on its result, and you can search one or filter on one with the `fields` and `filterFields` options.

## Languages

The package has one stemmer module for each of these language codes: `ar`, `bg`, `ca`, `cs`, `da`, `de`, `el`, `en`, `eo`, `es`, `et`, `eu`, `fa`, `fi`, `fr`, `ga`, `hi`, `hu`, `hy`, `id`, `it`, `lt`, `ne`, `nl`, `no`, `pl`, `pt`, `ro`, `ru`, `sa`, `sr`, `st`, `sv`, `ta`, `tr`, `uk` and `yi`. A module exports `stemmer`, `stopwords` and `language`, and is imported as `lantern-search/stemmers/<code>`.

`stemmerModule` gives the code for a language tag. It maps a regional tag to its base language, and Bokmål (`nb`) and Nynorsk (`nn`) to `no`:

```js
import { stemmerModule } from 'lantern-search';

stemmerModule('pt-BR'); // 'pt'
stemmerModule('nb'); // 'no'
```

For a language without a module, call `createSearch` without `stemmer` and `stopwords`. The search then matches words as written, and still ignores accents and letter case. Chinese, Japanese, Thai and other scripts written without spaces are split into words with `Intl.Segmenter`.

## Options

Give an option to `createSearch` to set it for every query, or to `query` to set it for one query. An option that the library does not know throws a `TypeError` that names it.

| Option | Default | Effect |
|---|---|---|
| `match` | `'auto'` | For a query of several words. `'auto'` lists the pages that have every word when there are any, and otherwise the pages with some of the words. `'all'` lists only pages with every word. `'any'` also lists the pages with some of the words. |
| `whole` | `false` | Match whole words only. By default a word that begins with a query word also matches. |
| `typos` | `true` | Read a mistyped word as the word that was most likely meant. |
| `exactAccents` | `true` | For a query typed with accents, rank text with the same accents a little higher. |
| `limit` | all | The most pages to return. |
| `sections` | all | The most sections to return for each page. |
| `counts` | `[]` | The filter fields to count the found pages by. The counts are in `counts` of the result. |
| `detail` | `false` | Add `score` and `words`, the query words matched, to each page and section. Set `limit` with it on a large site, because it reads the text of every page returned. |

`query` alone takes `filters`: the values a page must have, by filter field. With a list, any of its values matches, and an empty string in the list stands for a page without a value:

```js
await search.query('install', { filters: { section: 'Guides', version: [''] } });
```

`createSearch` alone takes these two options:

| Option | Default | Effect |
|---|---|---|
| `fields` | title 5, tags 2.5, description 2, content 1 | A list of `{ name, weight }` that changes the weight of a searched field or adds a field of your own. A weight of 0 leaves the field out of the search. |
| `filterFields` | `['section', 'version']` | The fields that `filters` and `counts` accept. |

## Highlights and snippets

`highlight` gives the parts of a text that match a query, and `snippet` gives the stretches of the text to quote, both as `{ start, end }` offsets. This example marks the query words in a title and quotes about 120 characters of a section's text:

```js
const spans = search.highlight(document.title, 'install plugin');
const parts = search.snippet(document.content, 'install plugin', 120);
const quote = parts.map(({ start, end }) => document.content.slice(start, end)).join(' … ');
```

`snippet` returns several stretches when the query words are far apart in the text, and none when the text has no query word.

## Search components

The package also has a search interface as web components: a modal, and the blocks it is made of. They are a second entry point, `lantern-search/ui`, and need a browser. A site that writes its own interface does not load them.

### Add the modal to a page

Put one `<lantern-modal>` on the page, with the address of the search index, and a button that opens it:

```html
<button type="button" data-lantern-trigger>Search</button>

<lantern-modal
  src="/search-index.en.json"
  lang="en"
  stemmer="/assets/lantern/stemmers/en.js"
></lantern-modal>
```

Then bind the button. The loader is under 1 KB gzipped. It loads the components, the documents and the stemmer when the reader first clicks the button or presses Ctrl+K (Command+K on a Mac):

```js
import { bindSearch } from 'lantern-search/ui/loader';

bindSearch({ load: () => import('lantern-search/ui') });
```

In the modal, the arrow keys move through the results, Enter opens one, and Escape closes it. Ctrl+Space switches to the full search, which lists one row for each page and previews the selected page.

`bindSearch` takes these options:

| Option | Default | Effect |
|---|---|---|
| `load` | required | Loads the components. Called once. |
| `triggers` | `'[data-lantern-trigger]'` | A selector for the buttons that open the modal. A button that is `disabled` in the markup is enabled. |
| `modal` | the first `lantern-modal` | The modal, or a selector that finds it. |
| `shortcut` | `true` | Whether Ctrl+K and Command+K open and close the modal. |

To open the modal from your own code, load `lantern-search/ui` and call `open()`, `close()` or `toggle()` on the element.

### Settings

Set these attributes on `<lantern-modal>`:

| Attribute | Use |
|---|---|
| `src` | The address of the search index. |
| `lang` | The language of the documents. Default: the language of the page around the element. |
| `stemmer` | The address of the stemmer module of the language. Without it, words are matched as written. |
| `filters` | JSON. What every search is limited to, for example `{"version":[""]}`. |
| `options` | JSON. How the search matches and which fields it reads, for example `{"typos":false}`. Takes `match`, `whole`, `typos`, `exactAccents`, `fields` and `filterFields` of the [search options](#options). |
| `strings` | JSON. Your text for the interface, by key. A key you leave out is shown in English. |
| `plural-languages` | JSON. For a plural key, the language whose rules choose its form, when it is not the language of the page. |
| `storage-key` | Where the recent searches are kept in `localStorage`. Give each site of one origin its own. Default: `lantern-recent-searches`. |
| `query-param` | A URL parameter, for example `q`, that result links carry the query in. Use it with a script that highlights the query on the page that opens. |
| `instance` | A name, for a page with more than one search. |

`filters`, `options` and `strings` are also properties that take an object. Two more properties are for a page that has the data in memory: `documents` (the documents themselves, in place of `src`) and `languageData` (an object with `stemmer` and `stopwords`, in place of `stemmer`). A page built with a bundler sets `languageData` from an import of `lantern-search/stemmers/<code>`.

The address in `src` answers with the search index. It can also answer with `{ "documents": [...], "building": true, "revision": 12 }` while a site is still collecting its pages, as a development server does. The modal then asks again every half second while it is open, and prepares the documents again only when `revision` changes.

### Strings

`DEFAULT_STRINGS`, exported from `lantern-search/ui`, has every key with its English text. `{count}`, `{term}` and `{min}` are filled in. A key that ends in `_one` or `_other` is a plural form: add the other forms of your language the same way, for example `resultsCount_few`.

```js
const modal = document.querySelector('lantern-modal');
modal.strings = {
  search: 'Rechercher',
  resultsCount_one: '{count} résultat pour « {term} »',
  resultsCount_other: '{count} résultats pour « {term} »',
};
```

### Theme

Each component draws in a shadow root, so the rules of your style sheet do not reach inside it. Set these variables on the element, or on any element around it:

| Variable | What it colours or sizes |
|---|---|
| `--lantern-font`, `--lantern-font-size` | The typeface, and the size every other size follows. Default: inherited, and `1rem`. |
| `--lantern-bg`, `--lantern-text`, `--lantern-text-muted`, `--lantern-border` | The panel and its text. |
| `--lantern-surface` | A row that is selected or under the pointer. |
| `--lantern-accent`, `--lantern-accent-bg` | The "more sections" row, the selected row of the full search, and links. |
| `--lantern-mark-bg`, `--lantern-mark-text` | The matched words. |
| `--lantern-backdrop`, `--lantern-backdrop-filter`, `--lantern-panel-border`, `--lantern-shadow`, `--lantern-radius` | The modal: what covers the page, a filter on the page behind it such as `blur(4px)`, and the edge of the panel. |
| `--lantern-width`, `--lantern-width-full` | The width of the modal, in its simple and its full mode. |
| `--lantern-results-height` | The most height the result list takes. Default `50vh`. |
| `--lantern-focus-ring` | The focus outline. |

Without them, the components are light or dark as the page's `color-scheme` is. The parts `panel`, `input`, `result` and `mark` can be styled with `::part()`. Text reads right to left on a page that does.

### Blocks for a search page

To lay out a search page yourself, place the blocks and one `<lantern-config>` with the settings. Blocks with the same `instance` share one search:

```html
<lantern-config src="/search-index.en.json" lang="en" mode="full"></lantern-config>
<lantern-input></lantern-input>
<lantern-filters></lantern-filters>
<lantern-results></lantern-results>
<lantern-preview></lantern-preview>
```

`<lantern-config>` takes the attributes of the modal, and `mode`. Set `mode="full"` on a page with `<lantern-preview>`: the list then has one row for each page, and the first is selected.

In the modal, a screen reader is told which result is selected through the search field, as a combobox does. An element cannot refer to one in another shadow root, so `<lantern-input>` announces the title of the selected result instead.

## Licence and credits

MIT. The index started as a copy of [MiniSearch](https://github.com/lucaong/minisearch) 7.2.0, the stemmers are generated from [Snowball](https://snowballstem.org/) 3.2.1, and the icons of the components are from [Lucide](https://lucide.dev). The `NOTICE` file in the package lists every included source with its licence.
