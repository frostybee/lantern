---
'lantern-search': patch
---

A word that is still being typed is found when it has a typo. `attrbut` found nothing: no word begins with it, and it is too short to be a typo of "attribute". It is now read as "attribut", the beginning of a word with one slip, so the results no longer disappear while a reader types a word with a mistake in it.

This applies to the last word of a search, from six typed letters, and only when nothing else is found for it. The result has `corrected`, as for other typos, and the modal says what it searched for.

On page titles with an unfinished, mistyped last word, the page is in the first five results for 89% to 92% of the titles of one documentation site, up from about 80%, and for 78% of another, up from about 53%. A correct word that a site does not have is taken for the beginning of another word about one point more often.
