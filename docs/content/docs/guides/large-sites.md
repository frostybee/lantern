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

A small site gains little: the whole list of a site of 142 pages is about 312 KB compressed. The command leaves such a list as it is.

## Prepare the index

Build the site first. Then run the `prepare` command on the folder that has `search-index.<language>.json`:

```sh
npx lanterno prepare ./dist
```

```text
search-index.en.json: 1730 pages, 14303 documents. Wrote search-index.en.prepared (120 KB) and 855 parts, 5165 KB in all, and kept the list as search-index.en.documents.json, in 1.5 s.
```

The pages of the site need no change. The search components keep the `src` they have, and follow the file they find there. The folder has these files for each language:

| File | Content |
|------|---------|
| `search-index.en.json` | A pointer: the addresses of the prepared index and of the document list |
| `search-index.en.prepared` | The first file of the index, which every first search fetches |
| `search-index.en.parts` | A folder with the parts of the index, fetched as searches need them |
| `search-index.en.documents.json` | The document list, for a page that cannot use the prepared index |

Deploy all of them, and run the command after every build. A build writes the document list to `search-index.en.json` again. Until the command runs, searches read that list, and never the index of an earlier build.

The command compresses the prepared index itself. Its size does not depend on what the host compresses.

### Options of the command

| Flag | Default | Description |
|------|---------|-------------|
| `--min-size` | `2` | The smallest document list to prepare, in MB of JSON before compression. `--min-size=0` prepares every list. |
| `--fields` | none | The [`fields`](/docs/reference/search-options/#options-of-createsearch) option of the site, as names with their weights: `--fields=summary:3,tags:0` |
| `--filter-fields` | none | The `filterFields` option of the site: `--filter-fields=section,team` |

Give `--fields` and `--filter-fields` when the site sets these options, with the same values.

### Scripts that read the document list

After the command, `search-index.en.json` is no longer a list. A script of your own that reads it, such as one that calls `createSearch` with `documents`, has two choices:

- Read `search-index.en.documents.json`.
- Give the prepared index to `createSearch`, with its [`prepared`](/docs/reference/search-options/#prepared) option.

## When the prepared index is not used

In these cases the search components read the whole document list, and the search works as it does without a prepared index:

- **Another version:** the command and the page have different versions of `lanterno`. Run the version that the page loads, such as `npx lanterno@0.7.1 prepare ./dist`.
- **Other options:** the page sets `fields` or `filterFields`, and the command was not given [the same values](#options-of-the-command).
- **Another stemmer:** the page has no `stemmer` for the language, or one of its own. The command uses the stemmer module of the language in the file name.
- **Missing files:** the `.prepared` file is not on the host.

To check, open the browser's console and search. A warning that begins with `lanterno:` says that the prepared index was not used. For another version, it has the command to run.

## What changes for readers

- **A page that is open while you deploy:** the parts it still needs are gone. The next search that needs one reads `search-index.en.json` again, opens the index of the new build and shows its results.
- **A file that cannot be fetched** for another reason, such as a lost connection: the list says "The search index is not available." in place of results, and the next search tries again.
- **The section filters** appear with the first results, for the sections of the pages found. With the document list, they are there before the first search.
- **More pages and sections:** the modal fetches the text of the rows it shows, 20 pages at a time, and the other sections of a page when a reader opens them.

## Languages written without spaces

Do not prepare the index of a site in Chinese, Japanese or Thai. The command does not refuse it. Browsers divide such text into words themselves, and Firefox does not divide it as the command does, so a search there would miss words. Keep the document list for these languages.

A site in another language can have a few words in these scripts, such as a name or an example. Its index can be prepared. In Firefox, a search for one of those words can miss it.

## Prepare it from your own build

A build script calls `prepareIndex` and `writePrepared` in place of the command. Both run in Node.js. `prepareIndex` returns the files without writing them, and `writePrepared` writes them into the folder of the site:

```js title="prepare-search.mjs"
import { readFile } from 'node:fs/promises';
import { prepareIndex, writePrepared } from 'lanterno/prepare';
import { stemmer, stopwords } from 'lanterno/stemmers/en';

const list = await readFile('dist/search-index.en.json', 'utf8');
const prepared = prepareIndex({
  language: 'en',
  stemmer,
  stopwords,
  documents: JSON.parse(list),
});
await writePrepared('dist', prepared, list);
```

→ The `dist` folder has the same files as after the command.

Run the script once after each build: it reads the document list from `search-index.en.json`, which it then replaces. It has no size limit.

`writePrepared` takes the folder, the result of `prepareIndex`, and the document list to keep. It writes the pointer last, so a run that stops early leaves the document list in its place. It then deletes the parts of an earlier build, and resolves to the size of the index in bytes.

`prepareIndex` also takes `fields`, `filterFields`, and `name`, the name of the files without their ending.
