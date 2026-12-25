---
title: Quick start
description: "Put a working search modal on a page in three steps"
sidebar:
  order: 3
---

The result of these steps is a page with a search button. The button, or ::kbd[Ctrl+K] (::kbd[Cmd+K] on a Mac), opens a modal that searches three sample documents.

The last step starts a web server with `npx`, which comes with [Node.js](https://nodejs.org/). Any other web server works too.

## 1. Write the document list

Lantern searches a JSON list. Each page of the site is one entry, and so is each heading with the text under it. Save this list as `search-index.en.json`:

```json title="search-index.en.json"
[
  {
    "id": "/install/",
    "url": "/install/",
    "title": "Install the app",
    "content": "Download the app and open it. It runs on Windows, macOS and Linux.",
    "section": "guides",
    "kind": "page"
  },
  {
    "id": "/install/#update",
    "url": "/install/#update",
    "title": "Update to a new version",
    "content": "The app looks for updates each time it starts.",
    "kind": "heading"
  },
  {
    "id": "/shortcuts/",
    "url": "/shortcuts/",
    "title": "Keyboard shortcuts",
    "content": "Every command has a shortcut. Change them in the settings.",
    "section": "reference",
    "kind": "page"
  }
]
```

A real site writes this file during its build. Only `id`, `url` and `title` are required.

## 2. Add the modal and a button

The page needs a button with the `data-lantern-trigger` attribute, one `<lantern-modal>`, and a script that connects them.

::::tabs
== Without a bundler

Save this page next to the document list:

```html title="index.html"
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Search test</title>
  </head>
  <body>
    <button type="button" data-lantern-trigger>Search</button>

    <lantern-modal
      src="search-index.en.json"
      stemmer="https://cdn.jsdelivr.net/npm/lantern-search@0.3.0/dist/stemmers/en.js"
    ></lantern-modal>

    <script type="module">
      import { bindSearch } from 'https://cdn.jsdelivr.net/npm/lantern-search@0.3.0/dist/lantern-ui-loader.min.js';

      bindSearch({
        load: () => import('https://cdn.jsdelivr.net/npm/lantern-search@0.3.0/dist/lantern-ui.min.js'),
      });
    </script>
  </body>
</html>
```

== With a bundler

[Install the package](/docs/getting-started/installation/), and put `search-index.en.json` in the folder of files that are copied as they are, such as `public/`. Add the markup to the page:

```html title="index.html"
<button type="button" data-lantern-trigger>Search</button>

<lantern-modal src="/search-index.en.json" lang="en"></lantern-modal>

<script type="module" src="/search.js"></script>
```

Then load the modal and the English stemmer when a reader first uses the search:

```js title="search.js"
import { bindSearch } from 'lantern-search/ui/loader';

bindSearch({
  load: async () => {
    const [english] = await Promise.all([
      import('lantern-search/stemmers/en'),
      import('lantern-search/ui'),
    ]);
    document.querySelector('lantern-modal').languageData = english;
  },
});
```
::::

## 3. Open the page

The browser reads the document list over HTTP, so opening the file directly does not work. With a bundler, start its development server. Without one, run this command in the folder of the page:

```sh
npx serve
```

Open the address it prints and press ::kbd[Ctrl+K]. Type `updating`.

→ "Install the app" is listed, with its section "Update to a new version" under it. The English stemmer matched `updating` with "Update" and "updates".

The links of the sample documents lead nowhere, since their pages do not exist. To change the language, the look, or the way words match, continue with [Configuration](/docs/getting-started/configuration/).
