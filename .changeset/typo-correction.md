---
'lantern-search': minor
---

A mistyped word is read as the word of the site that was most likely meant, and the search runs with that word. `positon` finds the pages about "position", `separate typpe` ranks like `separate type`, and `boxshadow` is read as "box shadow". Before, typos were only tried when fewer than five pages matched, and many found nothing.

On two documentation sites, a page title with one typo finds its page in the top five in more than 98% of cases, up from between 89% and 95%.

- The modal says what it searched for: "Showing results for 'position'". It marks the corrected words, and links with `query-param` carry them. A site that translates the text of the modal needs one more string, `correctedTo`, which is in English until then.
- The result of `query` has `corrected` when its first pages are for the corrected text. Give it to `highlight` and `snippet` in place of the query.
- A word inside a longer word is also found in the text of a page, not only in titles: `leiste` finds "Seitenleiste".

`typos: false` turns the correction off, as before.

For a site that calls the parts of the library itself: `engine.search` no longer takes `typos`.
