---
title: Compare with other libraries
description: "How Lanterno differs from Pagefind, ZBSearch and MiniSearch, and which one suits your site"
sidebar:
  order: 6
  label: Comparison
  icon: scale
---

Lanterno, Pagefind, ZBSearch and MiniSearch all search a site in the reader's browser, without a server. They differ in what they download, in what they find without setup, and in how much of the search you build yourself.

This page is written by the developers of Lanterno. [How it was checked](#how-it-was-checked) says what was tested.

## Which one to choose

- **[Pagefind](https://pagefind.app/)** suits a site with many thousands of pages, or readers on slow connections: a search downloads only the parts of the index it needs. It reads the built HTML of any site, and has a search modal.
- **[ZBSearch](https://zbsearch.dev/)** suits content of any kind that your code puts in the index, and content that changes while the page is open. It also has vector search, which compares meanings and not words. It has plugins for Docusaurus, Starlight and VitePress.
- **[MiniSearch](https://lucaong.github.io/minisearch/)** suits a search that you design yourself. It is the smallest of the four, and leaves word forms, excerpts and the interface to your code.
- **Lanterno** suits documentation of up to a few thousand pages. Word forms, typo correction, exact phrases and a search modal work without setup, once the site has a [search index](/docs/guides/search-index/) and the stemmer of its language.

ZBSearch is a fork of [Orama](https://github.com/oramasearch/orama), made in 2026. Its developers say that they are the original Orama team. In the tests of this page, Orama 3.1.18 gave the same answers as ZBSearch, except on text without spaces: it needs an extra package for Japanese and Chinese, and has none for Thai. Its package has word forms for 28 languages. The index in parts and the Starlight plugin are additions of ZBSearch.

## Features

"Your code" means that the library does not do it, and that you can add it. The versions are Lanterno 0.6.0, Pagefind 1.6.0, ZBSearch 4.0.6 and MiniSearch 7.3.0, compared in December 2026.

### What a search finds

| | Lanterno | Pagefind | ZBSearch | MiniSearch |
|---|---|---|---|---|
| Word forms: `deploying` finds "deployed" | 37 languages | 31 languages | 32 languages, off by default | Your code |
| Accents: `informacion` finds "información" | Yes | Yes | Yes | Your code |
| Typos: `psoition` finds "position" | Yes | No | Option | Option |
| Exact phrases: `"strict mode"` | Yes | Yes, also in other forms of the words | No | No |
| Synonyms: `k8s` finds "Kubernetes" | Yes | Words added to a page | Words added to a page | Your code |
| Words in Japanese, Chinese and Thai text | Yes | Yes | Option | Your code |

Pagefind does not correct typos, but it finds some of them. For a word that is not on the site, it lists words with the same beginning, so `positon` finds "position".

### What a result shows

| | Lanterno | Pagefind | ZBSearch | MiniSearch |
|---|---|---|---|---|
| Sections listed under their page | Yes | Yes | In its plugins | Your code |
| Excerpts with the words marked | Yes | Yes | With an extra package | Your code |
| Search modal | Web components | Web components | React and Vue | No |
| Filters | Yes | Yes | Yes | Yes |

### How the index works

| | Lanterno | Pagefind | ZBSearch | MiniSearch |
|---|---|---|---|---|
| Made from | A JSON list of pages | Built HTML, or records | Documents in your code, or Markdown in its plugins | Documents in your code |
| The browser downloads | The whole index, or the parts a search needs with a [prepared index](/docs/guides/large-sites/) | The parts a search needs | The whole index, or parts with an extra package | The whole index |
| Index prepared before the visit | Optional, with a command | Yes | With an extra package | Yes |
| Pages added or removed while it runs | No | No | Yes | Yes |
| License | MIT | MIT | Apache 2.0 | MIT |

Lanterno scores a word in a page as MiniSearch 7.2.0 does, and its tests compare the two. The index is Lanterno's own, packed to take a fraction of the memory, and so are the language rules, phrases, typo correction, ranking and search modal.

## Measured against Pagefind

In a test on 1,730 pages of MDN Web Docs, Lanterno put the expected page first more often, and Pagefind downloaded far less and answered the first search sooner:

| Measure | Lanterno 0.6.0 | Pagefind 1.6.0 |
|---|---|---|
| Expected page listed first | 43 of 65 searches | 31 of 65 searches |
| Expected page in the first five | 57 of 65 searches | 51 of 65 searches |
| Downloaded for the first search | 1.9 MB | 159 KB |
| Time to the first results | 2.5 s | 0.5 s |

The searches and their expected pages were chosen by Lanterno's developers. The [conditions of the test](https://getsarde.github.io/sarde/docs/guides/search/#comparison-with-pagefind) are in the documentation of Sarde. To try your own searches, open the [live comparison](https://getsarde.github.io/sarde-benchmark/compare/).

ZBSearch and MiniSearch are not in this test. Their results depend on the options and the code around them, so a score would mostly measure that setup.

## How it was checked

Each library got the same small pages and searches, first with its defaults, and then with the option that its documentation names. The script is [`compare-features.mjs`](https://github.com/frostybee/lanterno/blob/main/packages/lanterno/bench/compare-features.mjs) in Lanterno's repository.

These points come from the documentation of the libraries, and were not run: the languages of Pagefind, the search modals of Pagefind and ZBSearch, and the plugins of ZBSearch. Orama was tested with the same searches, and is not in the script.

To report a mistake, or a change in a newer version, [open an issue](https://github.com/frostybee/lanterno/issues).
