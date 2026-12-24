# lantern-search

Client-side search for documentation sites. The browser builds the index from a list of documents that the site build writes, so a site needs no search server.

> **Unstable:** the API can change in any `0.x` release. Version 1.0 will be the first stable release.

A search gives these results:

- Pages, each with its matching sections, so that a page with many matching sections is listed once.
- Other forms of a word (`deploying` finds "deployed"), through a stemmer module for each of 37 languages.
- Words with or without their accents (`informacion` finds "información").
- For a query of several words, the pages that have every word, ordered by how close together the words are.
- Names from code, such as `var_dump` or `box-shadow`, as one word.
- Pages that match with one typo, when few pages match as typed.
- The positions to highlight and to quote, as offsets into your text. The library writes no HTML.

## Install

```sh
npm install lantern-search
```

The package has ES modules only, and includes its TypeScript declarations.

## Search a list of documents

Pass the documents of one language to `createSearch`, with the stemmer module of that language. This example loads a document list that the site build wrote and searches it:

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
- `fuzzy`: `true` when the page was found only by allowing a typo.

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
| `typos` | `true` | When few pages match, add the pages that match with one typo. |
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

## Licence and credits

MIT. The index started as a copy of [MiniSearch](https://github.com/lucaong/minisearch) 7.2.0, and the stemmers are generated from [Snowball](https://snowballstem.org/) 3.2.1. The `NOTICE` file in the package lists every included source with its licence.
