---
title: Search options
description: "The options of createSearch and query, with their types and defaults, and the fields of a result"
sidebar:
  order: 2
---

Options are plain data. An option that does not exist throws a `TypeError` that names it.

The [components](/docs/reference/components/) take some of these options in their `options` attribute. The last column of the tables says which.

## Options of `createSearch`

`createSearch(options)` returns a promise of a search.

| Option | Type | Default | Description | In components |
|--------|------|---------|-------------|---------------|
| `documents` | object[] | required without `prepared` | The documents of the [search index](/docs/guides/search-index/). | `src` |
| `prepared` | string | none | The address of a prepared index, which is searched in place of `documents`. See [`prepared`](#prepared). | `src` |
| `language` | string | required | The language tag of the documents, such as `"en"` or `"pt-BR"`. | `lang` |
| `stemmer` | function | none | The `stemmer` export of a stemmer module. | `stemmer` |
| `stopwords` | string[] | none | The `stopwords` export of a stemmer module: common words that are left out of a search. | `stemmer` |
| `fields` | object[] | see below | The fields that are searched, each as `{ name, weight }`. A weight of `0` leaves a field out. | yes |
| `filterFields` | string[] | `["section", "version"]` | The fields that `filters` and `counts` can name. | yes |
| `synonyms` | array | `[]` | Terms that mean the same on the site. See [`synonyms`](#synonyms). | yes |

Without `fields`, a match counts 5 in the title, 2.5 in the tags and in the keywords, 2 in the description and 1 in the content. `fields` changes the fields it names and keeps the others:

```js
fields: [
  { name: 'summary', weight: 3 },
  { name: 'tags', weight: 0 },
];
```

→ `summary`, a field of the site's own, is searched too. `tags` no longer is, and the other fields keep their weights.

In JavaScript, `filterFields` replaces the default list. In the components, `section` and `version` always stay.

### `prepared`

A prepared index is the index of a site written as files before any visit. A search then fetches the few files it needs, where `documents` makes the browser download the whole list and build the index. [Prepare the index of a large site](/docs/guides/large-sites/) has the measures and the steps for the components.

Write the files with the `prepare` command, which reads each `search-index.<language>.json` of a built site:

```sh
npx lantern-search prepare ./dist
```

→ `search-index.en.json` is now a pointer, with the names of the prepared index and of the document list.

The components follow the pointer. In JavaScript, fetch it and give the address of the index as `prepared`:

```js
const pointer = await (await fetch('/search-index.en.json')).json();
const search = await createSearch({
  language: 'en',
  stemmer,
  stopwords,
  prepared: `/${pointer.prepared}`,
});
```

The names in the pointer are relative to its folder. `pointer.documents` is the name of the document list.

The index is used only when it matches the page:

- The command and the page have the same version of `lantern-search`.
- `fields`, `filterFields`, the stemmer and the stop words are the same. The command takes `--fields=summary:3,tags:0` and `--filter-fields=section,team` for the first two, and uses the stemmer module of the language in the file name.

When it does not match, or the file is missing, `createSearch` builds the index from `documents`. Without `documents` it rejects.

A query on a prepared index fetches the documents of the pages it returns. Set `limit` and `sections` to what the page shows, so that a search for a common word does not fetch the text of every page found.

`query` rejects when a file of the index cannot be fetched. On a page that was open while the site was deployed again, the files of the earlier build are gone. Fetch the pointer again with `{ cache: 'no-cache' }`, and when `pointer.prepared` has changed, call `createSearch` with the new address. The components do this themselves.

### `synonyms`

Each entry of `synonyms` is a group or a one-way entry:

| Entry | Example | Effect |
|-------|---------|--------|
| A list of two terms or more | `['k8s', 'kubernetes']` | A search with one term also finds the pages with the others. |
| An object with `word` and `also` | `{ word: 'db', also: ['postgres'] }` | A search with `word` also finds the pages with the terms of `also`, and not the reverse. |

A term is one word or several. A search uses at most three other terms for a term, the first of the table, and at most four other readings of a query. An entry of another shape throws a `TypeError` that shows it.

[Keywords and synonyms](/docs/guides/keywords-and-synonyms/) shows how a term is matched.

## Options of a query

Give these to `query(text, options)` for one search, or to `createSearch` as the default of every search:

| Option | Type | Default | Description | In components |
|--------|------|---------|-------------|---------------|
| `match` | `"auto"`, `"all"` or `"any"` | `"auto"` | For several words. `"auto"` lists the pages with every word when there are any, and otherwise those with some. `"all"` never lists a page with only some of them. `"any"` always does, after the others. | yes |
| `whole` | boolean | `false` | Match whole words only, and not the beginning or the inside of a word. | yes |
| `typos` | boolean | `true` | Read a mistyped word as the word that was most likely meant. See [Typos](/docs/guides/ranking/#typos). | yes |
| `exactAccents` | boolean | `true` | For a query typed with accents, rank text with the same accents a little higher. | yes |
| `limit` | number | all | The most pages to return. | no |
| `sections` | number | all | The most sections to return for each page. | no |
| `counts` | string[] | `[]` | The filter fields to count the found pages by. | no |
| `detail` | boolean | `false` | Add a score and the matched words to each page and section. | no |
| `boosts` | object | see below | How much four parts of the ranking count. See [`boosts`](#boosts). | yes |

With `detail`, set a `limit` too on a large site: the text of every returned page is read again.

A phrase between quotation marks in the text of a query is not an option: a page needs it whatever `match` is, and `typos` does not change the words between the marks. See [Exact phrases](/docs/guides/ranking/#exact-phrases).

### `boosts`

`boosts` changes four numbers of the [ranking](/docs/guides/ranking/). A part that is left out keeps its value, and a query changes the parts it names and keeps those of `createSearch`.

| Part | Default | What it changes |
|------|---------|-----------------|
| `exact` | `2` | A page that has every word of the search as a whole word scores this many times higher. `1` gives such a page no advantage over one that has only the beginning of a word. |
| `title` | `1` | How strongly a title counts for [the way it holds the search](/docs/guides/ranking/#how-well-the-title-matches). `0` removes the effect, and `2` doubles what each case adds: a title that is the search then counts 7 times and not 4. |
| `parent` | `1.5` | A page whose title has every word scores this many times higher when another result is filed under its address. `1` turns this off. |
| `synonym` | `0.8` | A page found by a [synonym](/docs/guides/keywords-and-synonyms/) scores this share of the same page found by the typed word. `1` ranks both alike. |

```js
const { pages } = await search.query('tabs', { boosts: { title: 2, parent: 1 } });
```

→ Titles count twice as strongly, and a page gains nothing from the pages under its address.

Each part is a number, 0 or more. The defaults are the values the ranking is tuned with, on test searches over documentation sites in English. Try a change on your own searches before you keep it: the [playground](/docs/playground/) shows the score of each result.

### `filters`

`filters` is an option of `query` only. It maps a filter field to the value a page needs:

| Value | Finds pages |
|-------|-------------|
| `"2.0"` | with that value |
| `["2.0", "2.1"]` | with one of the values |
| `[""]` | without a value |
| `["", "2.0"]` | with that value, or without any |
| `""` or `[]` | all, since it applies no filter |

## Result of a query

`query` returns a promise of this object:

| Field | Type | Description |
|-------|------|-------------|
| `pages` | object[] | The pages found, best first. |
| `total` | number | The number of pages found, also when `limit` returns fewer. |
| `counts` | object | For each field in `counts`, the number of pages with each value. |
| `corrected` | string | The query with its typos corrected, when the first pages are for that text. Missing otherwise. Give it to `highlight` and `snippet` in place of the query. |

A filter does not change the counts of its own field, so a list of sections keeps its numbers when the reader chooses one.

### A page

| Field | Type | Description |
|-------|------|-------------|
| `url` | string | The address of the page. |
| `page` | object | The document of the page, with every field you gave it. |
| `sections` | object[] | The headings that match, best first. Each has its document in `document`. |
| `sectionTotal` | number | The number of headings that match, also when `sections` returns fewer. |
| `fuzzy` | boolean | Whether the page was found by correcting a typo. |
| `score` | number | With `detail`: how well the page matches. Scores of different searches cannot be compared. |
| `words` | string[] | With `detail`: the words of the query, or of `corrected`, that the page has. |

With `detail`, each section has a `score` and `words` too.

## Other methods

| Method | Returns |
|--------|---------|
| `highlight(text, query)` | The parts of the text to mark, each with `start` and `end` |
| `snippet(text, query, length)` | The stretches to quote, each with `start` and `end`, about `length` characters in all. A stretch begins and ends with a whole word, except in a text without spaces between words. |

[Search from JavaScript](/docs/guides/search-from-javascript/) shows both in use.
