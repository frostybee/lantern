---
title: How results are ranked
description: "Which pages a search lists, in which order, and how to change it"
sidebar:
  order: 9
  label: Ranking
---

A page comes first when it is about the words of the search, and not only when it contains them many times. This page explains how that is decided, so that you can tell why a result is where it is.

## One result for each page

Lanterno scores every document, then groups the page and its headings into one result. The score of a page is its best match plus 30% of its other matches. A match in the page's own document counts double.

A page with many matching sections therefore ranks above a similar page with one, and does not push down the page that matches best.

## Which field matches

A word counts more in some fields than in others:

| Field | Counts |
|-------|--------|
| Title | 5 times |
| Tags | 2.5 times |
| Keywords | 2.5 times |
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

Common words such as "the" do not count here, so `the sidebar` is the title "Sidebar".

Among the titles of one case, the form of the word decides:

1. A title with the word as typed comes first. For `tabs`, "Tabs" comes before "Tab".
2. A title with a close form comes next: a word that begins with the typed word, or that the typed word begins with. For `attribute`, "Attributes" comes before "Attribution".
3. A title with another word of the same stem comes last.

A plural that changes the end of a word is not a close form. For `policy`, "Policies" is ranked like any other word of the stem.

The title of a heading gets a quarter of this effect.

## Whole words before parts of words

A search also finds the beginning of a word: `inst` finds "install" while the reader is still typing. Such a match counts 30% of a whole word. A page that has every word of the search as a whole word scores twice as high.

## Several words

For a search of several words, the pages with every word are the whole result when there are any. They are ordered by how close together the words are:

1. The words as typed, one after the other
2. The words next to each other, in any order or in another form, with at most two other words in each gap
3. The words within a stretch of 20 words, about the length of an excerpt
4. The words further apart, in one section
5. The words spread over the page and its sections

→ For `box shadow`, a page that says "set the box shadow" comes before one that mentions a box in one section and a shadow in another.

When no page has every word, the pages with the most words come first.

### Exact phrases

Quotation marks around words limit a search to the pages that contain exactly those words, in that order. Letter case and accents do not count, but the form of a word does:

| Search | Finds | Does not find |
|--------|-------|---------------|
| `"strict type"` | "A Strict Type" | "strict types", "the type is strict" |
| `"cafe noir"` | "café noir" | "cafés noirs" |
| `"it is"` | "so it is" | "is it" |

Common words count inside quotation marks. The phrase can be in any searched field, and words outside the marks are searched as usual: `"strict type" checked` finds the pages that have the phrase and a form of "checked".

Typos inside the marks are not corrected, and the late additions below do not apply. When no page has the phrase, the search finds nothing. While the closing mark is missing, the last word can still be the beginning of a longer one.

The curved marks “ ” and „ “ and the angle marks « » work too.

### Common words

A search such as `the sidebar` has one word left without its common words. Pages that contain the whole search as typed come first, and then the other pages with that word. This is how `one is` finds the page that says "the last one is missing".

## A guide before the pages under it

A page whose title has every word of the search scores 1.5 times as high when another result is filed under its address. For `cors`, the guide at `/guides/cors/` comes before `/guides/cors/errors/`.

## Typos

A word that is nowhere on the site is read as the word that was most likely meant, and the search runs with that word. For `positon`, the modal lists the pages about "position" and says "Showing results for 'position'".

The word most likely meant is common on the site and one slip away:

| Slip | Typed | Read as |
|------|-------|---------|
| Two neighbouring letters swapped | `functoin` | function |
| A letter left out | `positon` | position |
| A letter typed twice | `possition` | position |
| One vowel for another | `seperate` | separate |
| Another letter wrong or too many | `pozition` | position |
| No space between two words | `boxshadow` | box shadow |

The last two rows have conditions. A wrong or extra letter counts 30% of the other slips, so a commoner word can win with a likelier slip. Two words are only read from one when they are next to each other somewhere on the site.

Words of three letters or fewer, words with a digit, and words in scripts without spaces, such as Japanese, are not corrected. Neither is the last word of a search while it is the beginning of a word on the site, because the reader may still be typing it.

A last word that is unfinished and has a slip is read as the beginning of a word. For `attrbut`, no word of the site begins with it and no whole word is one slip away, so the search runs with "attribut" and finds the pages with "attribute" and "attributes". This applies from six typed letters, and only when no other reading fits.

### Typos that are words

A mistyped word can be on the site too. Lanterno reads it as another word in two cases:

- **The other word is far commoner:** when fewer than five pages match, a word one slip away that is in at least 20 times as many documents is searched too. Its pages come after the pages with the word as typed.
- **Two words are never together:** for `viod operator`, when no page has both words, the pages with "void operator" come first. The pages with one of the typed words follow.

In full search, the modal marks the pages found by a correction with `~`.

## Synonyms

With [synonyms](/docs/guides/keywords-and-synonyms/#add-synonyms-for-the-site), a search also runs with the other terms of the table in the place of its own, and the lists are merged into one.

A page found by a synonym scores 80% of what the same match on the typed word scores. With `['k8s', 'kubernetes']`, the search `k8s` still lists the page titled "Kubernetes" before a page that mentions "k8s" once, because a title counts for much more than that difference.

For a search of several words, a synonym counts as its word: for `k8s cluster`, a page with "kubernetes" and "cluster" has every word.

## Late additions

When fewer than five pages match, Lanterno looks further and adds what it finds at the end of the list:

1. Pages whose title or text contains the search as typed
2. Pages with the search inside a word of a title or a heading
3. For a search of one word, pages with it inside a word of their text, such as `leiste` in "Seitenleiste"

When such a search can also be a typo, the commoner of the two words comes first.

## Change the order

- **One page comes too high or too low:** give it a [weight](/docs/guides/filters-and-weights/#move-a-page-up-or-down).
- **A page is missing for a word it does not contain:** add the word to its [keywords](/docs/guides/keywords-and-synonyms/#add-keywords-to-a-page).
- **Readers use another name for a term of the site:** add both to the [synonyms](/docs/guides/keywords-and-synonyms/#add-synonyms-for-the-site).
- **A field counts too much or too little:** change its weight with the [`fields` option](/docs/reference/search-options/#options-of-createsearch).
- **Typos are not to be corrected:** set `typos` to `false`.
- **Titles, whole words, parent pages or synonyms count too much or too little:** change their part of the [`boosts` option](/docs/reference/search-options/#boosts).

The other multipliers on this page are not options. All of them are tuned together on test searches over three documentation sites, all in English and about software, so try a change in the [playground](/docs/playground/) before you keep it.
