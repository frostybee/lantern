---
title: Eleventy
description: "Write the search index of an Eleventy site with a plugin of one file"
sidebar:
  order: 1
---

This plugin writes the search index of an Eleventy site at the end of each build. It reads the pages as they are written, so a result links to the same heading `id` that the browser has.

## Before you start

- Eleventy 3, with an `eleventy.config.js` written as an ES module.
- The layout puts the content of a page inside `<main>`.
- Headings have an `id`. Eleventy's `IdAttributePlugin` adds one to every heading, and so does `markdown-it-anchor`.

## Add the plugin

Save this file next to `eleventy.config.js`:

```js title="lanterno-index.js"
// An Eleventy plugin that writes the search index of the site for Lanterno, after each build. It
// reads the pages as they are written, so the headings have the ids that the reader's browser
// sees, whichever plugin gave them. Each page gives one document for itself and one for each h2,
// h3 and h4 that has an id.
//
//   eleventyConfig.addPlugin(lanternoIndex);
//   eleventyConfig.addPlugin(lanternoIndex, { file: 'search-index.fr.json', content: 'article' });
//
// file     the name of the index in the output folder
// content  the element that holds the text of a page, by its tag name (default: main)
// filter   says which pages are in the index, from an item of collections.all
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const BLOCK =
  /<\/?(address|article|aside|blockquote|br|dd|details|div|dl|dt|figcaption|figure|h[1-6]|hr|li|ol|p|pre|section|summary|table|td|th|tr|ul)\b[^>]*>/gi;
const HEADING = /<h([2-4])\b[^>]*\bid="([^"]+)"[^>]*>([^]*?)<\/h\1>/gi;
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

// The text of a piece of HTML: no tags, entities decoded, one space between words.
function textOf(html) {
  return html
    .replace(/<(script|style|nav)\b[^]*?<\/\1>/gi, ' ')
    .replace(BLOCK, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (entity, name) => {
      if (name[0] !== '#') return NAMED[name.toLowerCase()] ?? entity;
      return String.fromCodePoint(
        name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1)),
      );
    })
    .replace(/\s+/g, ' ')
    .trim();
}

// The documents of one page, from its HTML and its data.
function documentsOf(url, html, data) {
  const documents = [];
  let from = 0;
  let current = {
    id: url,
    url,
    title: data.title,
    description: data.description,
    tags: data.tags,
    kind: 'page',
  };
  for (const heading of html.matchAll(HEADING)) {
    documents.push({ ...current, content: textOf(html.slice(from, heading.index)) });
    const id = `${url}#${heading[2]}`;
    current = { id, url: id, title: textOf(heading[3]), kind: 'heading' };
    from = heading.index + heading[0].length;
  }
  documents.push({ ...current, content: textOf(html.slice(from)) });
  return documents;
}

export default function lanternoIndex(eleventyConfig, options = {}) {
  const { file = 'search-index.en.json', content = 'main' } = options;
  const filter = options.filter ?? (({ data }) => data.title && data.search !== false);
  const inside = new RegExp(`<${content}\\b[^>]*>([^]*)</${content}>`, 'i');

  // The data of every page, by its address. The collection is made before the pages are written.
  const pages = new Map();
  eleventyConfig.addCollection(`lanternoIndex:${file}`, (collections) => {
    pages.clear();
    for (const item of collections.getAll())
      if (item.url && filter(item)) pages.set(item.url, item);
    return [...pages.values()];
  });

  eleventyConfig.on('eleventy.after', ({ directories, results }) => {
    const documents = [];
    for (const { url, content: html } of results) {
      const page = pages.get(url);
      if (!page || typeof html !== 'string') continue;
      // The title of the page is an h1, which is not part of its text.
      const text = (inside.exec(html)?.[1] ?? html).replace(/<h1\b[^]*?<\/h1>/gi, ' ');
      documents.push(...documentsOf(url, text, page.data));
    }
    const path = join(directories.output, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(documents));
  });
}
```

Add it in the configuration:

```js title="eleventy.config.js"
import { IdAttributePlugin } from '@11ty/eleventy';

import lanternoIndex from './lanterno-index.js';

export default function (eleventyConfig) {
  // Gives every heading an id. The search index has a document for each heading with one.
  eleventyConfig.addPlugin(IdAttributePlugin);
  eleventyConfig.addPlugin(lanternoIndex);
}

export const config = {
  dir: { input: 'content', includes: '../_includes', output: '_site' },
};
```

Build the site:

```sh
npx @11ty/eleventy
```

→ The output folder has a `search-index.en.json` file, with one document for each page and for each of its headings.

Then [add the search modal](/docs/guides/search-modal/) to the layout, with `src="/search-index.en.json"`.

## What goes in the index

A page is in the index when it has a `title` in its front matter. Its `description` and `tags` go to its document. The `<h1>` of a page is left out of its text, since it is the title.

To leave a page out, set `search` to `false`:

```yaml
---
title: Notes for the team
search: false
---
```

→ No search finds the page. It is still built.

## Options

| Option | Default | Description |
|--------|---------|-------------|
| `file` | `search-index.en.json` | The name of the index in the output folder. |
| `content` | `main` | The tag name of the element with the text of a page. Without such an element, the whole page is read. |
| `filter` | pages with a title and without `search: false` | A function that takes an item of `collections.all` and returns whether it is in the index. |

For a site in several languages, add the plugin once for each language, with a `file` for it and a `filter` that keeps its pages. This site has French under `/fr/`:

```js
eleventyConfig.addPlugin(lanternoIndex, {
  filter: ({ url, data }) => data.title && !url.startsWith('/fr/'),
});
eleventyConfig.addPlugin(lanternoIndex, {
  file: 'search-index.fr.json',
  filter: ({ url, data }) => data.title && url.startsWith('/fr/'),
});
```

→ `search-index.en.json` has every page outside `/fr/`, and `search-index.fr.json` the French ones.

The plugin does not set `section` or `weight`. Add them in `documentsOf`, from `data`.
