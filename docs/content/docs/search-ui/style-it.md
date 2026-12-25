---
title: Style the search
description: "Change the colors, sizes and typeface of the search components with CSS variables"
sidebar:
  order: 2
  label: Style it
---

The search components take their look from CSS variables. Set one on the element, or on any element around it such as `:root`:

```css title="search.css"
lantern-modal {
  --lantern-radius: 0;
  --lantern-accent: #b45309;
  --lantern-mark-bg: #fde68a;
}
```

<p><button type="button" class="demo-button" data-demo="modal" data-class="demo-amber" disabled>Open a modal with these colors</button></p>

→ The modal has square corners, and the matched words are marked in amber.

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
| `--lantern-text-muted` | Excerpts, paths and hints | `#52525b` | `#b4b4be` |
| `--lantern-border` | Lines and edges | `#e4e4e7` | `#3f3f50` |
| `--lantern-surface` | A row that is selected or under the pointer | `#f4f4f5` | `#2c2c40` |
| `--lantern-accent` | The "Show more sections" row and the bar of the selected row | `#1d4ed8` | `#93c5fd` |
| `--lantern-accent-bg` | The "Show more sections" row when it is selected | `#eff6ff` | `#25324d` |
| `--lantern-mark-bg` | Behind matched words | `oklch(0.96 0.12 99)` | `oklch(0.45 0.1 67)` |
| `--lantern-mark-text` | Matched words | `currentColor` | `oklch(0.97 0.07 102)` |
| `--lantern-focus-ring` | The outline of the focused control | `--lantern-accent` | `--lantern-accent` |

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

The default colors meet the contrast of the Web Content Accessibility Guidelines (WCAG), level AA. After a change, check `--lantern-text-muted` against `--lantern-bg` and `--lantern-surface`, and `--lantern-mark-text` against `--lantern-mark-bg`.
