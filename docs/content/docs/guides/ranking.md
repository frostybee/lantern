---
title: How results are ranked
description: "Which pages a search lists, in which order, and how to change it"
sidebar:
  order: 8
  label: Ranking
---

A page comes first when it is about the words of the search, and not only when it contains them many times. This page explains how that is decided, so that you can tell why a result is where it is.

## One result for each page

Lantern scores every document, then groups the page and its headings into one result. The score of a page is its best match plus 30% of its other matches. A match in the page's own document counts double.

A page with many matching sections therefore ranks above a similar page with one, and does not push down the page that matches best.

## Which field matches

A word counts more in some fields than in others:

| Field | Counts |
|-------|--------|
| Title | 5 times |
| Tags | 2.5 times |
| Description | 2 times |
| Content | 1 time |

A rare word counts more than a common one. This uses BM25, a standard formula of text search.

## How well the title matches

The title of a page raises its score by how it holds the search. The best case that applies is used:

| The title | Score | For the search `tabs` |
|-----------|-------|---------------------|
| is the search | × 4 | "Tabs" |
| contains the search as typed | × 3 | "Tabs and panels" |
| has every word, for a search of several words | × 2 | |
| has a word that begins with the search | × 1.5 | |

Common words such as "the" do not count here, so `the sidebar` is the title "Sidebar". A title with the word as typed comes before one with another form of it, so for `tabs`, "Tabs" comes before "Tab".

The title of a heading gets a quarter of this effect.

## Whole words before parts of words

A search also finds the beginning of a word: `inst` finds "install" while the reader is still typing. Such a match counts 30% of a whole word. A page that has every word of the search as a whole word scores twice as high.

## Several words

For a search of several words, the pages with every word are the whole result when there are any. They are ordered by how close together the words are:

1. The words as typed, or next to each other
2. The words within 120 characters, about the length of an excerpt
3. The words further apart, in one section
4. The words spread over the page and its sections

→ For `box shadow`, a page that says "set the box shadow" comes before one that mentions a box in one section and a shadow in another.

When no page has every word, the pages with the most words come first.

### Common words

A search such as `the sidebar` has one word left without its common words. Pages that contain the whole search as typed come first, and then the other pages with that word. This is how `one is` finds the page that says "the last one is missing".

## A guide before the pages under it

A page whose title has every word of the search scores 1.5 times as high when another result is filed under its address. For `cors`, the guide at `/guides/cors/` comes before `/guides/cors/errors/`.

## Typos and other late additions

When fewer than five pages match, Lantern looks further and adds what it finds at the end of the list:

1. Pages whose title or text contains the search as typed
2. Pages with the search inside a word of a title, such as `leiste` in "Seitenleiste"
3. Pages that match with one letter wrong, missing or extra
4. Pages that match with two neighbouring letters swapped

The last two are typo matches. They apply to words of four letters or more, and the modal marks them with `~` in full search.

## Change the order

- **One page comes too high or too low:** give it a [weight](/docs/guides/filters-and-weights/#move-a-page-up-or-down).
- **A page is missing for a word it does not contain:** add the word to its `tags` or `description`.
- **A field counts too much or too little:** change its weight with the [`fields` option](/docs/reference/search-options/#options-of-createsearch).
- **Typo matches are not wanted:** set `typos` to `false`.

The multipliers on this page are not options. They are tuned together on test searches over three documentation sites, all in English and about software.
