---
'lantern-search': patch
---

Fixes eight cases where a query missed a page, listed an unrelated one or left a match unmarked.

- A hyphenated name such as `box-shadow` is found in a text that also has Chinese, Japanese, Thai, Lao, Khmer or Burmese characters. Such a text lost the whole name before.
- A single letter next to longer query words is no longer searched: `c array` and `array's` list only the pages with `array`. A single letter alone is searched as before.
- A stop word typed without its accent is treated as the stop word when the query has other words: in French, `meme couleur` gives the results of `même couleur`. Alone, the word is searched as typed.
- A language tag written with an underscore, such as `zh_CN`, splits Chinese and Japanese text into words, as `zh-CN` does.
- A text stored with separate accent characters (Unicode NFD) matches a query typed the usual way, in every script.
- In Turkish, a stop word that begins with a capital `İ` is recognised.
- Full-width letters and digits and half-width kana match their usual forms: `ＡＰＩ` is found by `api`.
- `highlight` and `snippet` mark a name whose accents differ from the query's: `resume-parser` marks `résumé-parser`.

The index of a site changes only where a text has one of these forms. The order of results can change for a query with a single letter.
