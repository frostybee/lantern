---
title: Theming and styling
description: "Change the colors, sizes and typeface of the search components with CSS variables"
sidebar:
  order: 6
---

The search components take their look from CSS variables. Set one on the element, or on any element around it such as `:root`:

```css title="search.css"
lantern-modal {
  --lantern-radius: 0;
  --lantern-accent: #b45309;
  --lantern-mark-bg: #fde68a;
}
```

:::demo[Open a modal with these colors] theme="amber"
:::

→ The modal has square corners. Matched words are amber in titles, and have an amber background in excerpts.

Other CSS rules have no effect inside the components. Each one draws in a shadow root, a part of the page with styles of its own.

## Follow the site's theme

If your site has variables for its colors, map them once, and the search follows the theme:

```css
lantern-modal {
  --lantern-bg: var(--page-background);
  --lantern-text: var(--page-text);
  --lantern-accent: var(--link-color);
}
```

## Light and dark

The defaults follow the `color-scheme` of the page. If your site changes theme with an attribute, set `color-scheme` with it:

```css
:root {
  color-scheme: light;
}
:root[data-theme='dark'] {
  color-scheme: dark;
}
```

→ The components are dark whenever the page is, without any variable.

A variable that you set applies to both. Give it a second value for the dark theme:

```css
:root[data-theme='dark'] lantern-modal {
  --lantern-mark-bg: #78350f;
}
```

## Variables

Every variable has a default, so set only the ones to change.

### Text

These set the typeface and the text size:

| Variable | Changes | Default |
|---|---|---|
| `--lantern-font` | The typeface | inherited |
| `--lantern-font-size` | The size that every other text size follows | `1rem` |

### Colors

Each color has one default for a light page and one for a dark page:

| Variable | Changes | Light | Dark |
|---|---|---|---|
| `--lantern-bg` | The panel | `#ffffff` | `#1e1e2e` |
| `--lantern-text` | Titles and typed text | `#18181b` | `#f4f4f5` |
| `--lantern-text-muted` | Excerpts, breadcrumbs and hints | `#52525b` | `#b4b4be` |
| `--lantern-border` | Lines and edges | `#e4e4e7` | `#3f3f50` |
| `--lantern-surface` | A row or a button under the pointer, and the keys in the footer | `#f4f4f5` | `#2c2c40` |
| `--lantern-accent` | Matched words in titles, the chosen section, the "Show more sections" row, and the edge of a preview card under the pointer | `#1d4ed8` | `#93c5fd` |
| `--lantern-accent-bg` | The selected row and the chosen section | 6% of `--lantern-accent` on `--lantern-bg` | 16% of it |
| `--lantern-mark-bg` | Behind matched words in excerpts | `oklch(0.97 0.07 99)` | `oklch(0.39 0.07 67)` |
| `--lantern-mark-text` | Matched words in excerpts | `currentColor` | `oklch(0.97 0.07 102)` |
| `--lantern-focus-ring` | The line under the search field, and the outline of other focused controls | `--lantern-accent` | `--lantern-accent` |

### Modal

These apply to the modal, and the last one also to a search page:

| Variable | Changes | Default |
|---|---|---|
| `--lantern-backdrop` | The layer over the page | `rgb(255 255 255 / 0.85)`, dark `rgb(0 0 0 / 0.5)` |
| `--lantern-backdrop-filter` | A filter on the page behind, such as `blur(4px)` | `none` |
| `--lantern-panel-border` | The edge of the panel | `transparent`, dark `#3f3f50` |
| `--lantern-shadow` | The shadow of the panel | `0 20px 60px rgb(0 0 0 / 0.2)`, dark `0 20px 60px rgb(0 0 0 / 0.6)` |
| `--lantern-radius` | The corners of the panel | `0.75rem` |
| `--lantern-width` | The width of the modal | `36rem` |
| `--lantern-width-full` | The width in full search | `52rem` |
| `--lantern-results-height` | The most height the result list takes | `50vh` |

## Style one part

For a change that has no variable, four parts accept CSS rules through `::part()`:

| Part | Element |
|------|---------|
| `panel` | The box of the modal |
| `input` | The search field |
| `result` | A row of the list |
| `mark` | A matched word |

```css
lantern-modal::part(mark) {
  font-weight: 700;
}
```

→ Matched words are bold.

## Check the contrast

The default colors meet the contrast of the Web Content Accessibility Guidelines (WCAG), level AA. After a change, check these pairs:

- `--lantern-text-muted` against `--lantern-bg`, `--lantern-surface` and `--lantern-accent-bg`
- `--lantern-accent` against `--lantern-bg`, `--lantern-surface` and `--lantern-accent-bg`
- `--lantern-mark-text` against `--lantern-mark-bg`
