---
title: Installation
description: "Install Lantern from npm, load it from a content delivery network, or copy its files into a site"
sidebar:
  order: 2
---

Lantern is one npm package, `lantern-search`. Install it with a package manager, or load its files directly when the site has no bundler.

A [Sarde](https://github.com/getsarde/sarde) site has Lantern already and needs none of these steps.

## With a bundler

Add the package to a site built with Vite, Astro, webpack or a similar tool:

::::tabs
== npm

```sh
npm install lantern-search
```

== pnpm

```sh
pnpm add lantern-search
```

== Yarn

```sh
yarn add lantern-search
```
::::

The package has ES modules only, and includes its TypeScript declarations. It has four entry points:

| Import | Contents |
|--------|----------|
| `lantern-search/ui/loader` | A small script that binds a search button and loads the rest on first use |
| `lantern-search/ui` | The search modal and the building blocks |
| `lantern-search/stemmers/<code>` | The stemmer of one language, such as `en` or `fr`: the rules that make `deploying` find "deployed" |
| `lantern-search` | The search library, for your own interface |

## From a CDN

A content delivery network (CDN) serves the files of npm packages, so a site needs no copy of its own. Without a bundler, load them from jsDelivr. This script connects a search button to the modal:

```html
<script type="module">
  import { bindSearch } from 'https://cdn.jsdelivr.net/npm/lantern-search@0.4.0/dist/lantern-ui-loader.min.js';

  bindSearch({
    load: () => import('https://cdn.jsdelivr.net/npm/lantern-search@0.4.0/dist/lantern-ui.min.js'),
  });
</script>
```

Keep the version number in the addresses, so that a new release does not change the site. The modal loads the search library from the same folder.

The [quick start](/docs/getting-started/quick-start/) has a complete page with the button and the modal.

## Copy the files

To serve every file from your own site, download the package. The commands need [Node.js](https://nodejs.org/):

```sh
npm pack lantern-search@0.4.0
tar -xf lantern-search-0.4.0.tgz
```

→ `npm pack` prints the name of the file it downloaded. After the second command, the files are in `package/dist`.

Copy these four into the site:

| File | Needed for |
|------|------------|
| `lantern-ui-loader.min.js` | The search button and the keyboard shortcut |
| `lantern-ui.min.js` | The modal and the building blocks |
| `lantern-search.min.js` | The search itself. Keep it in the same folder as `lantern-ui.min.js`, which imports it by name |
| `stemmers/<code>.js` | The stemmer of one language. Copy one for each language of the site |

For example, a site that has them in `/assets/lantern/` imports `/assets/lantern/lantern-ui-loader.min.js`.

## File sizes

A page loads only the loader. The browser requests the other files when a reader first reaches for search.

| File | Compressed |
|------|------------|
| Loader | 0.7 KB |
| Modal and building blocks | 13.8 KB |
| Search library | 17.8 KB |
| English stemmer | 3.5 KB |

## Browser support

The modal and the building blocks need Chrome or Edge 123, Firefox 120, or Safari 17.5, the first versions with the CSS `light-dark()` function. They are tested in current versions of Chromium, Firefox and WebKit, the engine of Safari, and not in older ones.
