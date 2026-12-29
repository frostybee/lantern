---
'lantern-search': patch
---

Lantern searches through an index of its own, packed in typed arrays, in place of the copy of MiniSearch 7.2.0 it used before.

- **A faster build:** the index of a site of 1,730 pages is ready in about 0.7 s where it took 1.1 s, and one of 10,000 pages in about 3 s where it took 5 s.
- **Far less memory:** on 10,000 pages the search held about 40 MB where it held about 180 MB, measured in Node.js without the documents.
- **A smaller library:** `lantern-search.min.js` is 41.8 KB (17.0 KB gzipped), down from 55.7 KB (21.1 KB).
- **Faster searches,** most of all for a short beginning of a word, which many words match.

Results are scored as before. Pages with the same score can come in another order: they are listed in the order of the search index. In the tests this moved no page among the first five of a search.

`createSearch` and the components are used as before. A search index with two documents of one id is still refused, now with the message `duplicate document id`.
