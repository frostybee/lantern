---
title: Keywords and synonyms
description: "Let readers find a page by words it does not contain: keywords for one page, synonyms for the whole site"
sidebar:
  order: 3
---

Readers search with their own words: `hosting` for a page titled "Deploy the site", or `i18n` for "Internationalization". Keywords add such words to one page. Synonyms say that two terms mean the same on every page.

| | Keywords | Synonyms |
|---|----------|----------|
| Set in | A document of the search index | The options of the search |
| Apply to | That page or heading | Every page |
| Use for | A word that readers use for this page | An abbreviation, or another name of a term the site uses |
| A change needs | A new search index | No new search index |

## Add keywords to a page

Give the document of the page a `keywords` list:

```json
{
  "id": "/guides/deploy/",
  "url": "/guides/deploy/",
  "title": "Deploy the site",
  "content": "The build writes the site to the dist folder.",
  "keywords": ["hosting", "go live"]
}
```

→ `hosting` and `go live` find "Deploy the site", though its text has neither.

Keywords are searched like the text of the page. `hosted` finds the page too, and `hostnig` is corrected to "hosting". The modal never shows them.

A keyword counts 2.5 times a word of the content, as a tag does, and half a word of the title. A page titled "Hosting" therefore still comes before this one. To change that, give `keywords` another weight with the [`fields` option](/docs/reference/search-options/#options-of-createsearch).

A heading can have keywords of its own. The result then links to that section.

## Add synonyms for the site

`synonyms` is a list with two kinds of entries:

```js
import { createSearch } from 'lantern-search';

const search = await createSearch({
  language: 'en',
  documents,
  synonyms: [
    ['k8s', 'kubernetes'],
    ['regex', 'regexp', 'regular expression'],
    { word: 'db', also: ['postgres'] },
  ],
});
```

- **A list is a group:** each of its terms also finds the pages with the others. `k8s` finds the page titled "Kubernetes", and `kubernetes` finds a page that only says "k8s".
- **`{ word, also }` works one way:** `db` also finds the pages with "postgres". A search for `postgres` does not find the pages with "db".

With the components, put the same list in the `options` attribute:

```html
<lantern-modal
  src="/search-index.en.json"
  options='{"synonyms":[["i18n","internationalization"]]}'
></lantern-modal>
```

This button opens a modal with that table:

:::demo[Search with a synonym] options='{"synonyms":[["i18n","internationalization"]]}'
:::

→ Search for `i18n`. This modal lists "Internationalization" first, and marks the word. The search button at the top of the page does not list it: the site's own search has no synonyms, and that page never says "i18n".

A table is for one language. A site in several languages gives the search of each language its own table.

## How a term is matched

A search looks for the terms of the table in what the reader typed:

- **Letter case and word forms do not count:** with `['repo', 'storage']`, `Repos` finds the pages about storage.
- **A term can have several words:** with `['front matter', 'frontmatter']`, the search `front matter` also finds "frontmatter". When two terms begin at the same word, the longer one is taken.
- **Quotation marks keep a term as typed:** `"k8s"` finds only the pages that say "k8s".
- **A term is not a typo:** a word of the table is never corrected, even when the site does not have it.

A synonym of several words is searched as a phrase. `regex` finds "a regular expression" and "regular expressions", and not a page that says "regular" in one sentence and "expression" in another.

[How results are ranked](/docs/guides/ranking/#synonyms) says where a page found by a synonym comes in the list.

## Limits

- A term is searched as at most three other terms, the first ones of its group. Keep a group to four terms, or put the terms that matter first.
- A search with a term of the table also runs once for each other reading, up to four. On a site of 10,000 pages, the slowest such search measured took about 70 ms, with three terms of the table in it.
- Synonyms are an option of `createSearch`, and not of a single `query`.
