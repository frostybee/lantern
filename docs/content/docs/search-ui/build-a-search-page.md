---
title: Build a search page
description: "Place the search field, filters, results and preview on a page of your own"
sidebar:
  order: 4
---

Four components make up the modal. Place them yourself to build a search page, or to put a search field in a sidebar.

<div class="demo-blocks" data-demo="blocks"></div>

## Place the components

This markup makes the search above:

```html
<lantern-config
  src="/search-index.en.json"
  lang="en"
  stemmer="/assets/lantern/stemmers/en.js"
  mode="full"
></lantern-config>

<lantern-input></lantern-input>
<lantern-filters></lantern-filters>
<div class="columns">
  <lantern-results></lantern-results>
  <lantern-preview></lantern-preview>
</div>
```

| Element | Shows |
|---------|-------|
| `<lantern-config>` | Nothing. It holds the settings, with the attributes of the modal. |
| `<lantern-input>` | The search field |
| `<lantern-filters>` | The section filters |
| `<lantern-results>` | The recent searches, then the results |
| `<lantern-preview>` | The page that is selected in the results |

Leave out any that you do not need. Their order on the page is free.

## Load them

Import the components on this page. They are in use as soon as the page opens, so the loader is not needed:

```js
import 'lantern-search/ui';
```

## Choose the layout of the results

`mode` on `<lantern-config>` changes the list:

| Value | The list shows |
|-------|----------------|
| `normal` (the default) | Each page with up to three matching sections, and excerpts |
| `full` | One short row for each page. The first one is selected. |

Use `full` with a preview, and `normal` without one.

## Set the size

The components take the width of the element around them. Lay them out with your own CSS:

```css
.columns {
  display: grid;
  grid-template-columns: 2fr 3fr;
  gap: 1rem;
}
```

The [CSS variables](/docs/search-ui/style-it/) of the modal apply here too.

## Two searches on one page

Components with the same `instance` share one search. Give each search its own name:

```html
<lantern-config instance="blog" src="/search-index.en.json" filters='{"section":"blog"}'></lantern-config>
<lantern-input instance="blog"></lantern-input>
<lantern-results instance="blog"></lantern-results>
```

→ This field searches the blog only, and does not change the other search on the page.

Components without an `instance` share the default one, and so does a modal without one. If your site has the modal on every page, name the search of the search page.

## Accessibility

In the modal, the field tells a screen reader which result is selected. Separate components cannot do that, because an element cannot refer to one in another shadow root. `<lantern-input>` announces the title of the selected result instead. Prefer the modal when a page has room for only one search.
