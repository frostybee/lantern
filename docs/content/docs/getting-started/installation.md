---
title: Installation
description: "Install Lanterno from npm, load it from a content delivery network, or copy its files into a site"
sidebar:
  order: 2
---

Lanterno is one npm package, `lanterno`. Install it with a package manager, or load its files directly when the site has no bundler.

A [Sarde](https://github.com/getsarde/sarde) site has Lanterno already and needs none of these steps.

## With a bundler

Add the package to a site built with Vite, Astro, webpack or a similar tool:

::::tabs
== npm

```sh
npm install lanterno
```

== pnpm

```sh
pnpm add lanterno
```

== Yarn

```sh
yarn add lanterno
```
::::

The package has ES modules only, and includes its TypeScript declarations. It has four entry points:

| Import | Contents |
|--------|----------|
| `lanterno/ui/loader` | A small script that binds a search button and loads the rest on first use |
| `lanterno/ui` | The search modal and the building blocks |
| `lanterno/stemmers/<code>` | The stemmer of one language, such as `en` or `fr`: the rules that make `deploying` find "deployed" |
| `lanterno` | The search library, for your own interface |

## From a CDN

A content delivery network (CDN) serves the files of npm packages, so a site needs no copy of its own. Without a bundler, load them from jsDelivr. This script connects a search button to the modal:

```html
<script type="module">
  import { bindSearch } from 'https://cdn.jsdelivr.net/npm/lanterno@0.7.1/dist/lanterno-ui-loader.min.js';

  bindSearch({
    load: () => import('https://cdn.jsdelivr.net/npm/lanterno@0.7.1/dist/lanterno-ui.min.js'),
  });
</script>
```

Keep the version number in the addresses, so that a new release does not change the site. The modal loads the search library from the same folder.

The [quick start](/docs/getting-started/quick-start/) has a complete page with the button and the modal.

## Copy the files

To serve every file from your own site, download the package. The commands need [Node.js](https://nodejs.org/):

```sh
npm pack lanterno@0.7.1
tar -xf lanterno-0.7.1.tgz
```

→ `npm pack` prints the name of the file it downloaded. After the second command, the files are in `package/dist`.

Copy these four into the site:

| File | Needed for |
|------|------------|
| `lanterno-ui-loader.min.js` | The search button and the keyboard shortcut |
| `lanterno-ui.min.js` | The modal and the building blocks |
| `lanterno.min.js` | The search itself. Keep it in the same folder as `lanterno-ui.min.js`, which imports it by name |
| `stemmers/<code>.js` | The stemmer of one language. Copy one for each language of the site |

For example, a site that has them in `/assets/lanterno/` imports `/assets/lanterno/lanterno-ui-loader.min.js`.

## File sizes

A page loads only the loader. The browser requests the other files when a reader first reaches for search.

| File | Compressed |
|------|------------|
| Loader | 1.6 KB |
| Modal and building blocks | 16.9 KB |
| Search library | 20.9 KB |
| English stemmer | 3.6 KB |

## Browser support

The modal and the building blocks need Chrome or Edge 123, Firefox 120, or Safari 17.5, the first versions with the CSS `light-dark()` function. They are tested in current versions of Chromium, Firefox and WebKit, the engine of Safari, and not in older ones.
