---
'lantern-search': patch
---

Excerpts begin and end with whole words. A result could show "...xplains what a search finds" or begin with a comma. A file name such as `eleventy.config.js` is not cut at its dots, and no comma or full stop is left before the "..." that ends an excerpt. This applies to the search components and to the `snippet` method, whose stretches can be a few characters shorter than before. A text without spaces between words, as in Japanese, is still cut at the length asked for.
