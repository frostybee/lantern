---
title: What is Lantern
description: "What Lantern does, how it works, and which sites it suits"
sidebar:
  order: 1
---

Lantern adds search to a documentation site without a server. The site build writes a list of the site's pages, and the reader's browser downloads the list, indexes it and answers every search.

<p><button type="button" class="demo-button" data-demo="modal" disabled>Search these docs</button></p>

→ The search modal opens on the pages of this site.

## What a search finds

- **Pages, each listed once:** a page is followed by its matching sections, and each section links to its heading.
- **Other forms of a word:** `deploying` finds "deployed". This works through a stemmer, a module of word-form rules, which Lantern has for 37 languages.
- **Words without their accents:** `informacion` finds "información".
- **Several words together:** only the pages that have every word are listed, those with the words closest together first. When no page has every word, the pages with some of them are listed.
- **Names from code:** `box-shadow` and `var_dump` are found whole, or by one of their words.
- **Typos:** when fewer than five pages match as typed, Lantern adds the pages that match with one letter wrong, missing or extra, or with two neighbouring letters swapped. Words of three letters or fewer are not corrected.

## Modal, building blocks and library

Lantern has three parts, which work alone or together:

| Part | What it is |
|------|------------|
| Search modal | A web component with a search field, results, section filters and a preview. Most sites need only this. |
| Building blocks | The parts of the modal as separate components, for a search page of your own. |
| Search library | A JavaScript API that returns pages, sections and the positions to highlight. |

The modal's look follows CSS variables, and its text can be replaced for each language.

## Sites it suits

Lantern is made for documentation: pages of text divided by headings. It works on any host that serves static files, and on a development server.

The browser downloads the whole document list the first time a reader searches. For a site of 142 pages, the documentation of the Sarde static site generator, that list is 1.2 MB, or about 312 KB compressed. The largest site Lantern has been measured on has 1,730 pages, where building the index took about one second on a desktop computer.

Choose another tool in these cases:

- The site has many thousands of pages. The whole list is downloaded.
- Readers search content that changes between builds, or that is private to them.
- The content is not documentation, such as products or records.

## Used by

[Sarde](https://github.com/getsarde/sarde) includes Lantern: every Sarde site has it. For Starlight, the `starlight-lantern` plugin is in development.
