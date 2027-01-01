<p align="center">
  <img src="https://raw.githubusercontent.com/frostybee/lanterno/main/brand/lanterno-logo.svg" alt="" width="120">
</p>

<h1 align="center">Lanterno</h1>

<p align="center">
  <a href="https://www.npmjs.com/package/lanterno"><img src="https://img.shields.io/npm/v/lanterno.svg" alt="npm version"></a>
  <a href="https://github.com/frostybee/lanterno/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
</p>

<p align="center">
  <a href="https://frostybee.github.io/lanterno/"><strong>Documentation</strong></a> ·
  <a href="https://frostybee.github.io/lanterno/docs/getting-started/quick-start/">Quick start</a> ·
  <a href="https://getsarde.github.io/sarde-benchmark/">Demo</a> ·
  <a href="https://github.com/frostybee/lanterno/releases">Changelog</a>
</p>

Client-side search for documentation sites. The site build writes a search index, a JSON file that lists the pages, and the browser searches it, so a site needs no search server.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/frostybee/lanterno/main/brand/screenshots/search-dark.png">
    <img src="https://raw.githubusercontent.com/frostybee/lanterno/main/brand/screenshots/search-light.png" width="632" alt='The search modal with a search for "deploy". It lists the page "Deployment" with three of its sections as a tree, then the page "Deploying". The words that match are marked.'>
  </picture>
</p>

> **Unstable:** the API can change in any `0.x` release. Version 1.0 will be the first stable release.

A search gives these results:

- Pages, each with its matching sections, so that a page with many matching sections is listed once.
- Other forms of a word (`deploying` finds "deployed"), through a stemmer module for each of 37 languages.
- Words with or without their accents (`informacion` finds "información").
- For a query of several words, the pages that have every word, ordered by how close together the words are.
- For a phrase between quotation marks, only the pages that have those words in that order.
- For a mistyped word, the pages with the word that was most likely meant (`positon` finds "position").
- For a word that a page does not have, the pages that list it in their keywords, and the pages with a synonym from the site's table (`k8s` finds "Kubernetes").

## Install

```sh
npm install lanterno
```

The package has ES modules only, and includes its TypeScript declarations. To use it without npm or a bundler, see [Installation](https://frostybee.github.io/lanterno/docs/getting-started/installation/).

## Add a search modal

Put a button and one `<lanterno-modal>` on the page, with the address of the [search index](https://frostybee.github.io/lanterno/docs/guides/search-index/) that your site build writes:

```html
<button type="button" data-lanterno-trigger>Search</button>

<lanterno-modal src="/search-index.en.json" lang="en"></lanterno-modal>
```

Then bind the button. The loader is under 2 KB gzipped, and loads the rest when the reader first opens the search:

```js
import { bindSearch } from 'lanterno/ui/loader';

bindSearch({ load: () => import('lanterno/ui') });
```

The button and Ctrl+K (Command+K on a Mac) now open the modal. Without a stemmer, words are matched as they are written: [Search modal](https://frostybee.github.io/lanterno/docs/guides/search-modal/) shows how to add the one of your language.

## Search from JavaScript

`createSearch` takes the documents of one language and the stemmer module of that language:

```js
import { createSearch } from 'lanterno';
import { stemmer, stopwords } from 'lanterno/stemmers/en';

const documents = await (await fetch('/search-index.en.json')).json();
const search = await createSearch({ language: 'en', stemmer, stopwords, documents });

const { pages } = await search.query('install plugin', { limit: 10 });
for (const { page } of pages) console.log(page.title, page.url);
```

## Documentation

- [Quick start](https://frostybee.github.io/lanterno/docs/getting-started/quick-start/): a working search on a page
- [Search index](https://frostybee.github.io/lanterno/docs/guides/search-index/): the documents your site build writes
- [Recipes](https://frostybee.github.io/lanterno/docs/recipes/): write the search index with Eleventy, with Hugo, or from any built site
- [Large sites](https://frostybee.github.io/lanterno/docs/guides/large-sites/): prepare the index with `npx lanterno prepare`, so that a search fetches a few small files
- [Theming](https://frostybee.github.io/lanterno/docs/guides/theming/) and [internationalization](https://frostybee.github.io/lanterno/docs/guides/internationalization/) of the modal
- [Keywords and synonyms](https://frostybee.github.io/lanterno/docs/guides/keywords-and-synonyms/): find a page by words it does not contain
- [Ranking](https://frostybee.github.io/lanterno/docs/guides/ranking/): how results are ordered
- [Components](https://frostybee.github.io/lanterno/docs/reference/components/) and [search options](https://frostybee.github.io/lanterno/docs/reference/search-options/): the reference
- [Playground](https://frostybee.github.io/lanterno/docs/playground/): change the options and see the score of each result
- [Demo](https://getsarde.github.io/sarde-benchmark/): Lanterno on about 1,730 pages of MDN Web Docs
- [Comparison with Pagefind](https://getsarde.github.io/sarde-benchmark/compare/): one search in both libraries, side by side
- [Changelog](https://github.com/frostybee/lanterno/releases)

## Licence and credits

MIT. The index scores pages as [MiniSearch](https://github.com/lucaong/minisearch) 7.2.0 does, which it started as a copy of, the stemmers are generated from [Snowball](https://snowballstem.org/) 3.2.1, and the icons of the components are from [Lucide](https://lucide.dev). The `NOTICE` file in the package lists every included source with its licence.

The files of the package begin with these notices. Vite removes them from the site it builds, and other bundlers can too. If yours does, copy the `NOTICE` file into your site.
