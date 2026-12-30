---
title: Prepare the index of a large site
description: "Write the search index as small files before the visit, so that a first search fetches a few of them and not the whole list"
sidebar:
  order: 10
  label: Large sites
---

A prepared index lets a search fetch a few small files in place of the whole [search index](/docs/guides/search-index/). The browser no longer builds the index, and a search finds the same pages in the same order.

Measured on pages of MDN Web Docs, on a connection of 10 Mbit/s, for a first search that shows five pages with the library included:

| Site | With the document list | With a prepared index |
|------|------------------------|-----------------------|
| 1,730 pages | 1,946 KB, 2.4 s | 206 KB, 0.6 s |
| 10,001 pages | 8,406 KB, 9.8 s | 508 KB, 0.9 s |

Each later search fetches the files of its own words, about 60 KB on these sites. With the document list, later searches fetch nothing.

Prepare the index when the document list is large enough to make the first search slow. A small site gains little: the whole list of a site of 142 pages is about 312 KB compressed.

## Prepare the index

Build the site first. Then run the `prepare` command on the folder that has `search-index.<language>.json`:

```sh
npx lantern-search prepare ./dist
```

```text
search-index.en.json: 1730 pages, 14303 documents. Wrote search-index.en.prepared (120 KB) and 855 parts, 5165 KB in all, in 1.5 s.
```

→ `search-index.en.prepared` and the folder `search-index.en.parts` are next to `search-index.en.json`, one pair for each language.

Deploy the three together, and run the command again after every build. The folder of the parts is named after their content, so a browser never mixes the files of two builds.

The files are compressed by the command. Their size does not depend on what the host compresses.

## Point the search at it

Add `prepared` to the modal, and keep `src`:

```html
<lantern-modal
  prepared="/search-index.en.prepared"
  src="/search-index.en.json"
  lang="en"
  stemmer="https://cdn.jsdelivr.net/npm/lantern-search@0.6.0/dist/stemmers/en.js"
></lantern-modal>
```

→ The first search fetches `search-index.en.prepared` and a few files of `search-index.en.parts`. The document list is not fetched.

`<lantern-config>` takes the same attribute. In JavaScript, give [`prepared`](/docs/reference/search-options/#prepared) to `createSearch`.

## When the prepared index is not used

The search reads the document list of `src` in these cases, and works as it does without a prepared index:

- **Another version:** the command and the page have different versions of `lantern-search`. Run the version that the page loads, such as `npx lantern-search@0.6.0 prepare ./dist`.
- **Other options:** the page sets `fields` or `filterFields`, and the command was not given the same values.
- **Another stemmer:** the page has no `stemmer` for the language, or one of its own. The command uses the stemmer module of the language in the file name.
- **Missing files:** the `.prepared` file is not on the host.

To check, open the browser's network panel and search. A request for `search-index.en.json` means that the prepared index was not used.

Give the options of the page to the command:

| Flag | Example | Same as |
|------|---------|---------|
| `--fields` | `--fields=summary:3,tags:0` | The [`fields`](/docs/reference/search-options/#options-of-createsearch) option: names with their weights |
| `--filter-fields` | `--filter-fields=section,team` | The `filterFields` option |

## What changes for readers

- **A file that cannot be fetched:** the list says "The search index is not available." in place of results, and the next search tries again.
- **The section filters** appear with the first results, for the sections of the pages found. With the document list, they are there before the first search.
- **More pages and sections:** the modal fetches the text of the rows it shows, 20 pages at a time, and the other sections of a page when a reader opens them.

## Languages written without spaces

Do not prepare the index of a site in Chinese, Japanese or Thai. Browsers divide such text into words themselves, and Firefox does not divide it as the command does, so a search there would miss words. Keep the document list for these languages.

## Prepare it from your own build

A build script calls `prepareIndex` in place of the command. It runs in Node.js and returns the files without writing them:

```js title="prepare-search.mjs"
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { prepareIndex } from 'lantern-search/prepare';
import { stemmer, stopwords } from 'lantern-search/stemmers/en';

const documents = JSON.parse(await readFile('dist/search-index.en.json', 'utf8'));
const { first, files } = prepareIndex({ language: 'en', stemmer, stopwords, documents });

for (const [path, bytes] of files) {
  await mkdir(dirname(join('dist', path)), { recursive: true });
  await writeFile(join('dist', path), bytes);
}
console.log(`prepared="/${first}"`);
```

→ The same files as the command writes, and the address to give as `prepared`.

`prepareIndex` also takes `fields`, `filterFields`, and `name`, the name of the files without their ending.
