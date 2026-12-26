---
'lantern-search': minor
---

A page can be found by words it does not contain, in two ways.

**Keywords:** a document of the search index takes a `keywords` list. They are searched like the text of the page and are never shown, so `hosting` finds a page titled "Deploy the site" that lists it. A keyword counts as much as a tag.

**Synonyms:** `createSearch` and the `options` of the components take `synonyms`, a table of terms that mean the same on the site:

```js
synonyms: [
  ['k8s', 'kubernetes'],
  ['regex', 'regular expression'],
  { word: 'db', also: ['postgres'] },
];
```

A list is a group whose terms find each other, and `{ word, also }` works one way. A synonym of several words is searched as a phrase, in any form of its words. A page found by a synonym scores a little lower than the same page found by the typed word, and the modal marks the synonym in its excerpts. A search without a term of the table runs as before. One with a term also runs once for each other reading, up to four.

A site that already has a `keywords` field in its documents needs to check one thing: the field is now searched without being named in `fields`, with a weight of 2.5. Set `fields: [{ name: 'keywords', weight: 0 }]` to leave it out.

The minified library grows by 2.1 KB gzipped.

For a site that calls the parts of the library itself: `searchPages` takes the synonyms in its rules, and `matchSpans` does not know them. Use `highlight` and `snippet` of `createSearch` to mark synonyms.
