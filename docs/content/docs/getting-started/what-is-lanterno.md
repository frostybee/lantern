---
title: What is Lanterno
description: "What Lanterno does, how it works, and which sites it suits"
sidebar:
  order: 1
  label: What is Lanterno?
---

Lanterno adds search to a documentation site without a server. The site build writes a search index, a JSON file that lists the site's pages. The reader's browser downloads it and answers every search.

:::demo[Search these docs]
:::

→ The search modal opens on the pages of this site.

To try Lanterno on a larger site, search the [demo](https://getsarde.github.io/sarde-benchmark/), which has about 1,730 pages of MDN Web Docs. Its [comparison page](https://getsarde.github.io/sarde-benchmark/compare/) runs one search in Lanterno and in Pagefind, another search library for static sites, and shows the results side by side.

## What a search finds

- **Pages, each listed once:** a page is followed by its matching sections, and each section links to its heading.
- **Other forms of a word:** `deploying` finds "deployed". This works through a stemmer, a module of word-form rules, which Lanterno has for 37 languages.
- **Words without their accents:** `informacion` finds "información".
- **Several words together:** only the pages that have every word are listed, those with the words closest together first. When no page has every word, the pages with some of them are listed.
- **Exact phrases:** quotation marks, as in `"strict mode"`, find only the pages with those words in that order.
- **Names from code:** `box-shadow` and `var_dump` are found whole, or by one of their words.
- **Typos:** a word that is not on the site is read as the common word that was most likely meant, so `positon` finds "position". Words of three letters or fewer are not corrected.
- **Words inside longer words:** when few pages match, `leiste` finds "Seitenleiste".
- **Words that a page does not have:** a page lists [keywords](/docs/guides/keywords-and-synonyms/), and a table of synonyms for the site makes `k8s` find "Kubernetes".

## Modal, building blocks and library

Lanterno has three parts, which work alone or together:

| Part | What it is |
|------|------------|
| Search modal | A web component with a search field, results, section filters and a preview. Most sites need only this. |
| Building blocks | The parts of the modal as separate components, for a search page of your own. |
| Search library | A JavaScript API that returns pages, sections and the positions to highlight. |

The modal's look follows CSS variables, and its text can be replaced for each language.

## Sites it suits

Lanterno is made for documentation: pages of text divided by headings. It works on any host that serves static files, and on a development server.

The browser downloads the whole search index the first time a reader searches. For a site of 142 pages, the documentation of the Sarde static site generator, that file is 1.2 MB, or about 312 KB compressed. Preparing the index for search took under one second for a site of 1,730 pages on a desktop computer, and about three seconds for one of 10,000 pages, the largest site measured. During that time the reader can keep typing and scrolling: Lanterno prepares the index in short steps and lets the browser draw the page between them.

A larger site can [prepare the index](/docs/guides/large-sites/) at build time. A first search then fetched 206 KB in place of 1,946 KB on the site of 1,730 pages.

Choose another tool in these cases:

- The site has many tens of thousands of pages. A [prepared index](/docs/guides/large-sites/) spares readers the whole list, and was measured up to 10,000 pages.
- Readers search content that changes between builds, or that is private to them.
- The content is not documentation, such as products or records.

[Compare with other libraries](/docs/comparison/) says which one suits these sites.

## Used by

[Sarde](https://github.com/getsarde/sarde) includes Lanterno: every Sarde site has it. For Starlight, the `starlight-lanterno` plugin is in development.
