---
title: Build a search page
description: "Place the search field, filters, results and preview on a page of your own"
sidebar:
  order: 5
  label: Search page
---

Four components make up the modal. Place them yourself to build a search page, or to put a search field in a sidebar.

:::demo-search
:::

## Place the components

This markup makes the search above:

```html
<lanterno-config
  src="/search-index.en.json"
  lang="en"
  stemmer="/assets/lanterno/stemmers/en.js"
  mode="full"
></lanterno-config>

<lanterno-input></lanterno-input>
<lanterno-filters></lanterno-filters>
<div class="columns">
  <lanterno-results></lanterno-results>
  <lanterno-preview></lanterno-preview>
</div>
```

| Element | Shows |
|---------|-------|
| `<lanterno-config>` | Nothing. It holds the settings, with the attributes of the modal. |
| `<lanterno-input>` | The search field |
| `<lanterno-filters>` | The section filters |
| `<lanterno-results>` | The recent searches, then the results |
| `<lanterno-preview>` | The page that is selected in the results |

Leave out any that you do not need. Their order on the page is free.

## Load them

Import the components on this page. They are in use as soon as the page opens, so the loader is not needed:

```js
import 'lanterno/ui';
```

## Choose the layout of the results

`mode` on `<lanterno-config>` changes the list:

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

The [CSS variables](/docs/guides/theming/) of the modal apply here too.

## Two searches on one page

Components with the same `instance` share one search. Give each search its own name:

```html
<lanterno-config instance="blog" src="/search-index.en.json" filters='{"section":"blog"}'></lanterno-config>
<lanterno-input instance="blog"></lanterno-input>
<lanterno-results instance="blog"></lanterno-results>
```

→ This field searches the blog only, and does not change the other search on the page.

Components without an `instance` share the default one, and so does a modal without one. If your site has the modal on every page, name the search of the search page.

## Accessibility

The search field tells screen readers which keys to use: "Up and down arrows to navigate, Enter to select, Esc to close". The focus stays in the field while the arrow keys move through the results. In the modal and with `<lanterno-input>`, each result that is selected this way is announced to screen readers: its title, then the page of a section, or the number of matches in full search. Going back to the field, with ::kbd[↑] on the first result or with a click, announces the field and its keys again.

The modal and `<lanterno-results>` announce these messages half a second after the last change:

- the number of pages found, what a query with a typo was read as, and the title of the first result when ::kbd[Enter] opens it
- that nothing was found
- that the query is too short
- that a slow search is loading, or that the search index is not available

In the results, the title of a section is followed by the title of its page, as in "Section of Install". In full search, the number beside a page is read as "7 matches in this page". To translate these texts, see [Strings](/docs/guides/internationalization/#strings).
