---
title: Theming and styling
description: "Change the colors, sizes and typeface of the search components with CSS variables"
sidebar:
  order: 6
---

The search components take their look from CSS variables. Set one on the element, or on any element around it such as `:root`:

```css title="search.css"
lanterno-modal {
  --lanterno-radius: 0;
  --lanterno-accent: #b45309;
  --lanterno-mark-bg: #fde68a;
}
```

:::demo[Open a modal with these colors] theme="amber"
:::

→ The modal has square corners. Matched words are amber in titles, and have an amber background in excerpts.

Other CSS rules have no effect inside the components. Each one draws in a shadow root, a part of the page with styles of its own.

## Follow the site's theme

If your site has variables for its colors, map them once, and the search follows the theme:

```css
lanterno-modal {
  --lanterno-bg: var(--page-background);
  --lanterno-text: var(--page-text);
  --lanterno-accent: var(--link-color);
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
:root[data-theme='dark'] lanterno-modal {
  --lanterno-mark-bg: #78350f;
}
```

## Variables

Every variable has a default, so set only the ones to change.

### Text

These set the typeface and the text size:

| Variable | Changes | Default |
|---|---|---|
| `--lanterno-font` | The typeface | inherited |
| `--lanterno-font-size` | The size that every other text size follows | `1rem` |

### Colors

Each color has one default for a light page and one for a dark page:

| Variable | Changes | Light | Dark |
|---|---|---|---|
| `--lanterno-bg` | The panel | `#ffffff` | `#1e1e2e` |
| `--lanterno-text` | Titles and typed text | `#18181b` | `#f4f4f5` |
| `--lanterno-text-muted` | Excerpts, breadcrumbs and hints. The lines from a page to its sections are a paler shade of it | `#52525b` | `#b4b4be` |
| `--lanterno-border` | Lines and edges | `#e4e4e7` | `#3f3f50` |
| `--lanterno-surface` | A row, a button or a link of the preview under the pointer, and the keys in the footer | `#f4f4f5` | `#2c2c40` |
| `--lanterno-accent` | Matched words in titles, the chosen section, and the "Show more sections" row | `#1d4ed8` | `#93c5fd` |
| `--lanterno-accent-bg` | The selected row and the chosen section | 6% of `--lanterno-accent` on `--lanterno-bg` | 16% of it |
| `--lanterno-mark-bg` | Behind matched words in excerpts | `oklch(0.97 0.07 99)` | `oklch(0.39 0.07 67)` |
| `--lanterno-mark-text` | Matched words in excerpts | `currentColor` | `oklch(0.97 0.07 102)` |
| `--lanterno-focus-ring` | The line under the search field, and the outline of other focused controls | `--lanterno-accent` | `--lanterno-accent` |

### Modal

These apply to the modal, and the last one also to a search page:

| Variable | Changes | Default |
|---|---|---|
| `--lanterno-backdrop` | The layer over the page | `rgb(255 255 255 / 0.85)`, dark `rgb(0 0 0 / 0.5)` |
| `--lanterno-backdrop-filter` | A filter on the page behind, such as `blur(4px)` | `none` |
| `--lanterno-panel-border` | The edge of the panel | `transparent`, dark `#3f3f50` |
| `--lanterno-shadow` | The shadow of the panel | `0 20px 60px rgb(0 0 0 / 0.2)`, dark `0 20px 60px rgb(0 0 0 / 0.6)` |
| `--lanterno-radius` | The corners of the panel | `0.75rem` |
| `--lanterno-width` | The width of the modal | `36rem` |
| `--lanterno-width-full` | The width in full search | `52rem` |
| `--lanterno-results-height` | The most height the result list takes | `50vh` |

## Style one part

For a change that has no variable, four parts accept CSS rules through `::part()`:

| Part | Element |
|------|---------|
| `panel` | The box of the modal |
| `input` | The search field |
| `result` | A row of the list |
| `mark` | A matched word |

```css
lanterno-modal::part(mark) {
  font-weight: 700;
}
```

→ Matched words are bold.

## Check the contrast

The default colors meet the contrast of the Web Content Accessibility Guidelines (WCAG), level AA. After a change, check these pairs:

- `--lanterno-text-muted` against `--lanterno-bg`, `--lanterno-surface` and `--lanterno-accent-bg`
- `--lanterno-accent` against `--lanterno-bg`, `--lanterno-surface` and `--lanterno-accent-bg`
- `--lanterno-mark-text` against `--lanterno-mark-bg`
