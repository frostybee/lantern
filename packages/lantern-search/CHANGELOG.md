# lantern-search

## 0.4.1

### Patch Changes

- 10049fc: The documentation is at https://frostybee.github.io/lantern/, and the package README is shortened to an introduction with links to it. The library has not changed.

## 0.4.0

### Minor Changes

- c3dce3e: A search can ask for an exact phrase with quotation marks. `"strict type"` finds only the pages that have those words in that order, in any letter case and with or without accents, and not "strict types". Common words count too, so `"it is"` works. Words outside the marks are searched as before. Sites do not need to change anything.
  
  Phrases and close words are now ranked on every page that matches:
  
  - A phrase was only looked for in the first 5,000 documents, and the distance between words only compared in the first 400. Both limits are gone.
  - A phrase typed without accents (`securite des donnees`) ranks a page that has it with accents as an exact match.
  - Distance is counted in words, not characters, so pages with the words of a search near each other can change places.
  
  The index takes about 13% more memory and about 10% longer to build, and the minified library grows by 2.6 KB gzipped.
  
  For a site that calls the parts of the library itself: `searchPages` needs an engine made by `createEngine`, which now has `positions`.
- 02dacd6: A mistyped word is read as the word of the site that was most likely meant, and the search runs with that word. `positon` finds the pages about "position", `separate typpe` ranks like `separate type`, and `boxshadow` is read as "box shadow". Before, typos were only tried when fewer than five pages matched, and many found nothing.
  
  On two documentation sites, a page title with one typo finds its page in the top five in more than 98% of cases, up from between 89% and 95%.
  
  - The modal says what it searched for: "Showing results for 'position'". It marks the corrected words, and links with `query-param` carry them. A site that translates the text of the modal needs one more string, `correctedTo`, which is in English until then.
  - The result of `query` has `corrected` when its first pages are for the corrected text. Give it to `highlight` and `snippet` in place of the query.
  - A word inside a longer word is also found in the text of a page, not only in titles: `leiste` finds "Seitenleiste".
  
  `typos: false` turns the correction off, as before.
  
  For a site that calls the parts of the library itself: `engine.search` no longer takes `typos`.

## 0.3.0

### Minor Changes

- 1b1476e: `<lantern-modal>` and `<lantern-config>` take the search options, as an `options` attribute (JSON) or property. A site that uses the components can now turn off typos, match whole words only, change the weight of a field, or search and filter on a field of its own:
  
  ```html
  <lantern-modal src="/search-index.en.json" options='{"typos":false}'></lantern-modal>
  ```
  
  It takes `match`, `whole`, `typos`, `exactAccents`, `fields` and `filterFields`. An option that is wrong is named in the browser's console.

## 0.2.0

### Minor Changes

- da0d67e: Adds the search components, a second entry point: `lantern-search/ui`.
  
  - `<lantern-modal>` is a search modal with a simple mode and a full mode that previews the selected page. It has section chips with the number of pages in each, recent searches, and keyboard navigation.
  - `<lantern-input>`, `<lantern-filters>`, `<lantern-results>` and `<lantern-preview>` are the blocks it is made of, for a site that lays out its own search page, with `<lantern-config>` for their settings.
  - `lantern-search/ui/loader` exports `bindSearch`, which binds a button and Ctrl+K to the modal and loads the components on first use.
  
  The components draw in a shadow root and are themed with `--lantern-` CSS variables. Their text is English unless the site passes its own strings. The package README lists the attributes, the variables and the string keys.
  
  A site that does not import `lantern-search/ui` is not affected.

### Patch Changes

- 8b2d7b8: Fixes eight cases where a query missed a page, listed an unrelated one or left a match unmarked.
  
  - A hyphenated name such as `box-shadow` is found in a text that also has Chinese, Japanese, Thai, Lao, Khmer or Burmese characters. Such a text lost the whole name before.
  - A single letter next to longer query words is no longer searched: `c array` and `array's` list only the pages with `array`. A single letter alone is searched as before.
  - A stop word typed without its accent is treated as the stop word when the query has other words: in French, `meme couleur` gives the results of `même couleur`. Alone, the word is searched as typed.
  - A language tag written with an underscore, such as `zh_CN`, splits Chinese and Japanese text into words, as `zh-CN` does.
  - A text stored with separate accent characters (Unicode NFD) matches a query typed the usual way, in every script.
  - In Turkish, a stop word that begins with a capital `İ` is recognised.
  - Full-width letters and digits and half-width kana match their usual forms: `ＡＰＩ` is found by `api`.
  - `highlight` and `snippet` mark a name whose accents differ from the query's: `resume-parser` marks `résumé-parser`.
  
  The index of a site changes only where a text has one of these forms. The order of results can change for a query with a single letter.

## 0.1.1

### Patch Changes

- 37309d0: A stretch that `snippet` or `snippetWindows` returns no longer begins or ends inside a part that `highlight` marks. Before, the padding around the quoted place could cut another match in two, so an excerpt ended with a highlighted `instal` in place of "install". Such a stretch now stops before that match, and is never longer than the length asked for.

## 0.1.0

### Minor Changes

- c995ae1: First release on npm. The package has the search library (`createSearch`, with `query`, `highlight` and `snippet`), its TypeScript declarations, and one stemmer module per language as `lantern-search/stemmers/<code>`.
  
  The API is unstable: it can change in any `0.x` release until version 1.0.
