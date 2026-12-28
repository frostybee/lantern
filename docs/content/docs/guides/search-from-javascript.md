---
title: Search from JavaScript
description: "Run a search with your own code, read the result, and mark the matched words"
sidebar:
  order: 8
  label: Searching with JavaScript
---

`createSearch` takes the documents of a search index and returns an object that searches them. It needs no page and no components, so it also runs in Node.js.

## Run a search

This example loads a [search index](/docs/guides/search-index/) and prints what it finds:

```js
import { createSearch } from 'lantern-search';
import { stemmer, stopwords } from 'lantern-search/stemmers/en';

const documents = await (await fetch('/search-index.en.json')).json();
const search = await createSearch({ language: 'en', stemmer, stopwords, documents });

const { pages, total } = await search.query('deploy site', { limit: 10 });
for (const { page, sections } of pages) {
  console.log(page.title, page.url);
  for (const { document } of sections) console.log('  ', document.title, document.url);
}
```

→ Each page found is printed with its matching sections under it, best first.

Create the search once and keep it. Creating it takes most of the time, and each query after that is fast.

On a large site, `createSearch` builds the index in slices of about 16 milliseconds. Between two slices the browser handles what the reader typed and draws the page, so the page does not freeze before the promise resolves.

## Read the result

Each entry of `pages` stands for one page of the site:

| Field | Description |
|-------|-------------|
| `page` | The document of the page, with every field you gave it |
| `sections` | The headings that match, best first, each as `{ document }` |
| `sectionTotal` | How many headings match, also when `sections` was cut by an option |
| `fuzzy` | `true` for a page found by correcting a typo |

`total` is the number of pages found, also when `limit` returns fewer.

## Change how it searches

Give an option to `query` for one search, or to `createSearch` for all of them:

```js
await search.query('deploy', {
  filters: { section: 'guides' },
  counts: ['section'],
  sections: 3,
});
```

→ Only guides are returned, each with at most three sections. `counts.section` has the number of pages in every section.

[Search options](/docs/reference/search-options/) lists them all.

## Mark the matched words

`highlight` returns the parts of a text to mark, as offsets. It returns no HTML, so your code decides how to show them. This function adds `<mark>` elements to an element of the page:

```js
function appendMarked(element, text, query) {
  let end = 0;
  for (const part of search.highlight(text, query)) {
    const mark = document.createElement('mark');
    mark.textContent = text.slice(part.start, part.end);
    element.append(text.slice(end, part.start), mark);
    end = part.end;
  }
  element.append(text.slice(end));
}
```

→ `appendMarked(title, 'Deploying a site', 'deploy')` marks "Deploying".

The function adds text and not HTML, so a page title that contains `<` is shown as it is.

## Show an excerpt

`snippet` returns the stretches of a text to quote for a search. This one takes about 120 characters:

```js
const { content } = pages[0].page;
const parts = search.snippet(content, 'deploy site', 120);
const excerpt = parts.map(({ start, end }) => content.slice(start, end)).join(' … ');
```

It returns several stretches when the words are far apart, and none when the text has no word of the search.
