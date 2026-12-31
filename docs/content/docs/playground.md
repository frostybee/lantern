---
title: Playground
description: "Change the search options and see the score of each result, on the pages of this site"
sidebar:
  order: 5
  icon: sliders-horizontal
---

Try the search options on the pages of this site before you set them on your own. Each change runs the search again.

:::playground
:::

## Read the results

Each result has its score at the end of its line, and under its title the words of the search that the page has. The lines below a result are its matching sections, each with its own score.

- **Scores compare the results of one search:** a score of 40 is not better than a score of 30 from another search, or from the same search with other options.
- **A boost changes scores, and the order only sometimes:** move a slider and watch which results change places.
- **"by a correction"** marks a page found by reading a typo as another word. Search for `stemmer` with its last two letters swapped to see it, then turn `typos` off.

## Try synonyms

The synonyms box takes the value of the [`synonyms` option](/docs/guides/keywords-and-synonyms/#add-synonyms-for-the-site) as JSON. With the table it starts with, search for `i18n`: the first result is "Internationalization", a page that never says "i18n". Lower the synonym boost to `0`, and the pages that say "i18n" themselves come first.

## Copy the options

The box under the controls has what you changed, as the value of the [`options` attribute](/docs/reference/components/#settings) of the modal:

```html
<lanterno-modal src="/search-index.en.json" options='{"boosts":{"title":2}}'></lanterno-modal>
```

In JavaScript, give the same object to `createSearch` or to `query`. [Search options](/docs/reference/search-options/) lists every option, with the ones that have no control here.
