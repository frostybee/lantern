---
'lantern-search': minor
---

A search can ask for an exact phrase with quotation marks. `"strict type"` finds only the pages that have those words in that order, in any letter case and with or without accents, and not "strict types". Common words count too, so `"it is"` works. Words outside the marks are searched as before. Sites do not need to change anything.

Phrases and close words are now ranked on every page that matches:

- A phrase was only looked for in the first 5,000 documents, and the distance between words only compared in the first 400. Both limits are gone.
- A phrase typed without accents (`securite des donnees`) ranks a page that has it with accents as an exact match.
- Distance is counted in words, not characters, so pages with the words of a search near each other can change places.

The index takes about 13% more memory and about 10% longer to build, and the minified library grows by 2.6 KB gzipped.

For a site that calls the parts of the library itself: `searchPages` needs an engine made by `createEngine`, which now has `positions`.
