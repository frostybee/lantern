---
'lanterno': minor
---

A large site can prepare its search index at build time, so that a search fetches a few small files in place of the whole document list.

- **The command:** `npx lanterno prepare <site folder>` reads each `search-index.<language>.json` and writes a prepared index next to it. A small pointer takes the place of the document list, which is kept as `search-index.<language>.documents.json`. Lists under 2 MB are left as they are, unless you set `--min-size`. `prepareIndex` and `writePrepared`, from the new entry point `lanterno/prepare`, do the same from a build script.
- **The search components need no change:** they keep their `src` and follow the pointer. When the index was prepared by another version of the library or for other options, they read the document list, and a warning in the console says so.
- **In JavaScript,** `createSearch` takes the address of the prepared index as its `prepared` option.
- **What it saves:** on 1,730 pages of MDN Web Docs at 10 Mbit/s, a first search fetched 206 KB and showed its results in 0.6 s, where it fetched 1,946 KB and took 2.4 s. On 10,001 pages: 508 KB and 0.9 s, where it took 8,406 KB and 9.8 s.

A search finds the same pages in the same order through a prepared index as through the document list.

Two things change for every site:

- A mistyped word that two words of the site are equally close to is read as the first of them in alphabetical order. Before, it was the one that the pages mention first. In the tests this changed the reading of 4 mistyped words of 2,400.
- The library is 50.9 KB minified (20.9 KB gzipped), down from 55.7 KB (21.1 KB): its own index takes less code than MiniSearch's, and reading a prepared index adds some.

The new guide "Prepare the index of a large site" has the steps and the cases in which the document list is still read.
