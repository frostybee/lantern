---
'lantern-search': patch
---

A page titled with a close form of the typed word comes before a page titled with another word of the same stem. Searching `attribute` lists "Import attributes" before "Attribution reporting": the English stemmer gives "attribute", "attributes" and "attribution" one stem, and the three counted the same in a title.

A close form is a word that begins with the typed word, or that the typed word begins with. A title with the word exactly as typed still comes first, and the other pages are found as before, after these.

On the query lists of the benchmark, two searches gained their expected page as the first result and none lost it. The order of other results can change where titles differ only by the form of a word.
