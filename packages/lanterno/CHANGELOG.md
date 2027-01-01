# lanterno

## 0.7.1

### Patch Changes

- 6661a63: Firefox uses the prepared index of a site that has a few words in Chinese, Japanese or Thai. Before, one such word among those that are checked was enough for Firefox to read the whole document list, so a first search was as slow as without a prepared index. Results were right either way.
  
  Prepare the index again with this version: a page uses only an index that its own version of the library prepared.
- cc09894: Screen readers announce more of the search, in the modal and in `<lanterno-results>`. How the components look does not change.
  
  - "No results found.", "Type at least 2 characters" and "Loading results" are announced. The number of results is announced reliably.
  - The modal works with Windows Narrator. Before, Narrator left the search field as soon as results appeared, and letters and arrow keys were lost. The focus now stays in the field, and the result that an arrow key selects is announced.
  - The search field says which keys to use, and says it again when the reader goes back to it from the results.
  - A section in the results names its page, as in "Section of Install".
  - In full search, the number beside a page is read as "7 matches in this page", and no longer as "7".
  - The link to Lanterno says that it opens in a new tab.
  
  If your site translates the components, add the three new strings to `strings`: `arrowKeys` ("Up and down arrows"), `sectionOf` ("Section of {page}") and `newTab` ("opens in a new tab"). Without them, screen readers read these three in English.

## 0.7.0

### Minor Changes

- 8eba760: The search modal selects the first result, so Enter opens it right after typing. Before, nothing was selected until the first press of the down arrow. A search page built from the separate components still selects nothing by itself, except in full mode.
  
  Enter pressed before the results of the last typed letter are shown searches at once and opens nothing. Enter and the arrow keys are left to the input method while a word is composed, as in Japanese.
  
  The components have a new look:
  
  - The matching sections of a page are drawn as a tree under it, in the result list and in the preview.
  - Matched words have the accent color in titles, and a paler background in excerpts.
  - The selected row and the chosen section have a tint of the accent color.
  - The focus is a line under the search field, and no longer a box around the text.
  - The breadcrumb is on the line of the title, and the rows are closer together, so more results fit.
  - In the modal, the number of results is on the section chips only. Screen readers still announce it. Without sections, the line above the results stays.
  
  Full search and `<lanterno-preview>` have a new layout:
  
  - The preview begins with the breadcrumb and the title, with an "Open page" button beside it. The address of the page is no longer shown.
  - The matches in the text of the page link to the page, and each matching section, with its matches, links to that section. A click with Ctrl, Cmd or Shift opens the link in a new tab or window, as for any link.
  - A row of the list has the breadcrumb of the page in place of its address and section, and the number of matches from two up.
  - The quotes of a section are about two lines long, so that more sections are in view.
  - The preview of another page is shown from its beginning.
  
  No CSS variable was removed. **If your site sets these variables, check the result:**
  
  - `--lanterno-accent-bg` is now behind the selected row, where `--lanterno-surface` was. Its default is made from `--lanterno-accent`.
  - `--lanterno-mark-bg` and `--lanterno-mark-text` apply to excerpts and tags, and no longer to titles.
  
  The result list also keeps its place when more pages are added while you scroll. In full search it could jump back to the selected row.
- 08eb96f: The library has a new name: Lantern is now Lanterno. The old package, `lantern-search`, gets no more versions. The search works as before, and only names change:
  
  - **The package:** install `lanterno` in place of `lantern-search`. Its imports are `lanterno`, `lanterno/ui`, `lanterno/ui/loader`, `lanterno/prepare` and `lanterno/stemmers/<code>`.
  - **The files,** for a site without a bundler: `lanterno.js`, `lanterno-ui.js` and `lanterno-ui-loader.js`, each also as `.min.js`.
  - **The elements:** `<lanterno-modal>` in place of `<lantern-modal>`, and the same for the other five.
  - **CSS variables** begin with `--lanterno-`, and **data attributes** with `data-lanterno-`, such as `data-lanterno-trigger`.
  - **Recent searches** of readers start empty, unless your site sets `storage-key`.
  
  The old names do not work any more. To update a site, replace `lantern-search` with `lanterno` first, and then every other `lantern-` with `lanterno-`.
- 1f3a910: A large site can prepare its search index at build time, so that a search fetches a few small files in place of the whole document list.
  
  - **The command:** `npx lanterno prepare <site folder>` reads each `search-index.<language>.json` and writes a prepared index next to it. A small pointer takes the place of the document list, which is kept as `search-index.<language>.documents.json`. Lists under 2 MB are left as they are, unless you set `--min-size`. `prepareIndex` and `writePrepared`, from the new entry point `lanterno/prepare`, do the same from a build script.
  - **The search components need no change:** they keep their `src` and follow the pointer. When the index was prepared by another version of the library or for other options, they read the document list, and a warning in the console says so.
  - **In JavaScript,** `createSearch` takes the address of the prepared index as its `prepared` option.
  - **What it saves:** on 1,730 pages of MDN Web Docs at 10 Mbit/s, a first search fetched 206 KB and showed its results in 0.6 s, where it fetched 1,946 KB and took 2.4 s. On 10,001 pages: 508 KB and 0.9 s, where it took 8,406 KB and 9.8 s.
  
  A search finds the same pages in the same order through a prepared index as through the document list.
  
  Two things change for every site:
  
  - A mistyped word that two words of the site are equally close to is read as the first of them in alphabetical order. Before, it was the one that the pages mention first. In the tests this changed the reading of 4 mistyped words of 2,400.
  - The library is 50.9 KB minified (20.9 KB gzipped), down from 55.7 KB (21.1 KB): its own index takes less code than MiniSearch's, and reading a prepared index adds some.
  
  The new guide "Prepare the index of a large site" has the steps and the cases in which the document list is still read.
- 5a9039b: The footer of the search modal has a link to Lanterno: its name, with the words "Search by" in full search. It opens in a new tab, does not send the address of the reader's page, and loads nothing from another site.
  
  - **To leave it out,** add the `no-credit` attribute to `<lanterno-modal>`, or set its `noCredit` property to `true`.
  - **To translate it,** give the new string `searchBy`, such as `Recherche par {name}`.
  - **The Ctrl and Space keys** beside "Full Search" are now in the tooltip of the button, where they are shown with or without the link. The footer still shows them in full search, and in both views when the link is left out.
  
  The footer also stays on one line. In a language with long key hints, such as German, they were broken over two lines. A hint that does not fit is now left out.

### Patch Changes

- 62bfb83: The page no longer freezes while the index of a large site is built. Before, the browser could neither draw the page nor take a key during the build: one to one and a half seconds on a site of 1,730 pages, and four to six seconds on one of 10,000 pages. `createSearch` builds the index in slices of about 16 ms and gives the browser a turn between them, so a reader can type and scroll meanwhile. The search modal and the other components build it the same way.
  
  Results are the same, and `createSearch` and the components are used as before. In Chromium and Firefox the build took no longer on 1,730 pages, and up to 9% longer on 10,000.
- 790d2f7: The copyright notices at the top of the files are written as `/*! */` comments, which bundlers such as esbuild keep in the site they build. Before, they were dropped. Vite removes these comments too, by default: on a site built with it, copy the `NOTICE` file of the package into your site.
- ef49b14: Lanterno searches through an index of its own, packed in typed arrays, in place of the copy of MiniSearch 7.2.0 it used before.
  
  - **A faster build:** the index of a site of 1,730 pages is ready in about 0.7 s where it took 1.1 s, and one of 10,000 pages in about 3 s where it took 5 s.
  - **Far less memory:** on 10,000 pages the search held about 40 MB where it held about 180 MB, measured in Node.js without the documents.
  - **Faster searches,** most of all for a short beginning of a word, which many words match.
  
  Results are scored as before. Pages with the same score can come in another order: they are listed in the order of the search index. In the tests this moved no page among the first five of a search.
  
  `createSearch` and the components are used as before. A search index with two documents of one id is still refused, now with the message `duplicate document id`.
- 8eba760: Excerpts begin and end with whole words. A result could show "...xplains what a search finds" or begin with a comma. A file name such as `eleventy.config.js` is not cut at its dots, and no comma or full stop is left before the "..." that ends an excerpt. This applies to the search components and to the `snippet` method, whose stretches can be a few characters shorter than before. A text without spaces between words, as in Japanese, is still cut at the length asked for.

## 0.6.0

Versions up to this one were published as `lantern-search`.

### Minor Changes

- 5206091: The `shortcut` option of `bindSearch` takes the keys that open the search, and not only `true` or `false`:
  
  ```js
  bindSearch({ load: () => import('lantern-search/ui'), shortcut: ['Mod+K', '/'] });
  ```
  
  `Mod` is Command on a Mac and Ctrl on other computers. A shortcut without `Mod` or `Ctrl`, such as `/`, does nothing while the reader types in a field. The guide to the [search modal](https://frostybee.github.io/lantern/docs/guides/search-modal/#choose-the-shortcut) lists the keys that a shortcut can have. The loader also exports `shortcutLabels`, which gives the names of the keys to show on a button.
  
  The default is still Ctrl+K, or Command+K on a Mac, with three differences:
  
  - On a Mac, Control+K no longer opens the search. It deletes to the end of the line in a text field there.
  - Ctrl+Shift+K and Ctrl+Alt+K no longer open the search.
  - The shortcut is also read by the place of the key on a keyboard that types no Latin letters, such as a Russian one.

### Patch Changes

- 4bb8f6d: A page titled with a close form of the typed word comes before a page titled with another word of the same stem. Searching `attribute` lists "Import attributes" before "Attribution reporting": the English stemmer gives "attribute", "attributes" and "attribution" one stem, and the three counted the same in a title.
  
  A close form is a word that begins with the typed word, or that the typed word begins with. A title with the word exactly as typed still comes first, and the other pages are found as before, after these.
  
  On the query lists of the benchmark, two searches gained their expected page as the first result and none lost it. The order of other results can change where titles differ only by the form of a word.
- b6f4530: A word that is still being typed is found when it has a typo. `attrbut` found nothing: no word begins with it, and it is too short to be a typo of "attribute". It is now read as "attribut", the beginning of a word with one slip, so the results no longer disappear while a reader types a word with a mistake in it.
  
  This applies to the last word of a search, from six typed letters, and only when nothing else is found for it. The result has `corrected`, as for other typos, and the modal says what it searched for.
  
  On page titles with an unfinished, mistyped last word, the page is in the first five results for 89% to 92% of the titles of one documentation site, up from about 80%, and for 78% of another, up from about 53%. A correct word that a site does not have is taken for the beginning of another word about one point more often.

## 0.5.0

### Minor Changes

- 3ec8b14: A page can be found by words it does not contain, in two ways.
  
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
- 18119f3: Four numbers of the ranking are now an option, `boosts`, of `createSearch`, of a single `query`, and of the `options` of the components:
  
  | Part | Default | What it changes |
  |------|---------|-----------------|
  | `exact` | `2` | What a page gains for having every word of the search as a whole word |
  | `title` | `1` | How strongly a title counts for the way it holds the search: `0` is not at all, `2` twice as strongly |
  | `parent` | `1.5` | What a page gains over the results filed under its address |
  | `synonym` | `0.8` | The share of a score that a page found by a synonym gets |
  
  ```js
  await search.query('tabs', { boosts: { title: 2, parent: 1 } });
  ```
  
  A part that is left out keeps its value, and the defaults are the values the ranking is tuned with, so a site that sets nothing gets the same results as before. The new [playground](https://frostybee.github.io/lantern/docs/playground/) of the documentation shows the score of each result while the options change.
  
  The documentation also has [recipes](https://frostybee.github.io/lantern/docs/recipes/) that write the search index for Eleventy, for Hugo, and from the built HTML of any site.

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
