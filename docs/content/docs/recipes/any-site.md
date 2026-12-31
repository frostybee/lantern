---
title: Any site
description: "Write the search index from a folder of built HTML with a Node script, whatever built the site"
sidebar:
  order: 3
---

This Node script reads the HTML files of a built site and writes its search index. It works after any site generator, because it reads what the browser gets.

## Before you start

- Node 20 or later.
- The text of each page is inside one element, `<main>` by default.
- Each heading that a result links to has an `id`.

## Add the script

Install the HTML parser it uses:

```sh
npm install --save-dev node-html-parser
```

Save this file next to your `package.json`:

```js title="lanterno-index.mjs"
// Writes the search index of a built site for Lanterno: one search-index.<lang>.json for each
// language, in the folder of the site. It reads every HTML file of the folder, whatever built it.
//
//   node lanterno-index.mjs <folder> [--base=/docs] [--content=main] [--ignore=".toc, .edit-link"]
//
// --base     what the site's addresses begin with, when it is not served from the root
// --content  the element that holds the text of a page (default: main, or else the body)
// --ignore   elements to leave out, next to nav, header, footer and [data-search-ignore]
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { parse } from 'node-html-parser';

const args = process.argv.slice(2);
const folder = args.find((arg) => !arg.startsWith('--'));
const flag = (name, fallback) =>
  args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
if (!folder)
  throw new Error('usage: node lanterno-index.mjs <folder> [--base=] [--content=] [--ignore=]');

const base = flag('base', '').replace(/\/$/, '');
const content = flag('content', 'main');
const ignored = ['script', 'style', 'template', 'nav', 'header', 'footer', '[data-search-ignore]']
  .concat(flag('ignore', '') || [])
  .join(', ');

// The elements that end a line: without a space there, "…the end.</p><p>Next…" gives "end.Next".
const BLOCKS = new Set(
  'address article aside blockquote br dd details div dl dt figcaption figure h1 h2 h3 h4 h5 h6 hr li ol p pre section summary table td th tr ul'.split(
    ' ',
  ),
);
const clean = (text) => text.replace(/\s+/g, ' ').trim();

/** The address of a file of the site: guides/deploy/index.html is /guides/deploy/. */
function urlOf(file) {
  const path = relative(folder, file).split(sep).join('/');
  return `${base}/${path.replace(/(^|\/)index\.html$/, '$1')}`;
}

/** The documents of one page: the page, then one for each h2, h3 and h4 that has an id. */
function documentsOf(file) {
  // Without this option the parser keeps the inside of a <pre> as it is written, tags included.
  const root = parse(readFileSync(file, 'utf8'), {
    blockTextElements: { script: true, style: true },
  });
  const body = root.querySelector(content) ?? root.querySelector('body');
  if (!body) return null;
  for (const element of body.querySelectorAll(ignored)) element.remove();

  const url = urlOf(file);
  const title = clean(body.querySelector('h1')?.text ?? root.querySelector('title')?.text ?? '');
  if (!title) return null;
  const description = root.querySelector('meta[name="description"]')?.getAttribute('content');
  const page = { id: url, url, title, description, content: '', kind: 'page' };
  const documents = [page];

  // Text goes to the document of the last heading passed, and before the first one to the page.
  let current = page;
  (function read(node) {
    if (node.nodeType === 3) {
      current.content += node.text;
      return;
    }
    const tag = node.rawTagName?.toLowerCase();
    if (tag === 'h1') return;
    const id = node.getAttribute?.('id');
    if (/^h[2-4]$/.test(tag) && id) {
      current = {
        id: `${url}#${id}`,
        url: `${url}#${id}`,
        title: clean(node.text),
        content: '',
        kind: 'heading',
      };
      documents.push(current);
      return;
    }
    if (BLOCKS.has(tag)) current.content += ' ';
    node.childNodes.forEach(read);
    if (BLOCKS.has(tag)) current.content += ' ';
  })(body);

  for (const document of documents) document.content = clean(document.content);
  const lang = (root.querySelector('html')?.getAttribute('lang') || 'en').split('-')[0];
  return { lang, documents };
}

function htmlFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return htmlFiles(path);
    return entry.name.endsWith('.html') && entry.name !== '404.html' ? [path] : [];
  });
}

const byLanguage = new Map();
for (const file of htmlFiles(folder).sort()) {
  const page = documentsOf(file);
  if (!page) continue;
  byLanguage.set(page.lang, [...(byLanguage.get(page.lang) ?? []), ...page.documents]);
}
for (const [lang, documents] of byLanguage) {
  writeFileSync(join(folder, `search-index.${lang}.json`), JSON.stringify(documents));
  const pages = documents.filter(({ kind }) => kind === 'page').length;
  console.log(`search-index.${lang}.json: ${pages} pages, ${documents.length} documents`);
}
```

## Run it after the build

Give the script the folder that the build writes:

```sh
node lanterno-index.mjs dist
```

→ The script prints one line for each language, such as `search-index.en.json: 3 pages, 8 documents`, and writes that file in `dist`.

Run it after every build, for example from the `build` script of `package.json`:

```json title="package.json"
{
  "scripts": {
    "build": "your-build-command && node lanterno-index.mjs dist"
  }
}
```

Then [add the search modal](/docs/guides/search-modal/) to the pages, with `src="/search-index.en.json"`.

## What goes in the index

| Part of a page | In the index |
|----------------|--------------|
| `<h1>`, or else `<title>` | The title of the page. A page without either is left out. |
| `<meta name="description">` | The description of the page |
| `<h2>`, `<h3>` and `<h4>` with an `id` | A document of its own, with the text up to the next such heading |
| A heading without an `id` | Part of the text of the section it is in |
| `<nav>`, `<header>`, `<footer>`, scripts and styles | Left out |
| An element with `data-search-ignore` | Left out |
| `404.html` | Left out |

The language of a page is the `lang` of its `<html>` element, and each language gets its own file. `fr-CA` goes to `search-index.fr.json`.

## Options

| Option | Default | Description |
|--------|---------|-------------|
| `--content=<selector>` | `main` | The element with the text of a page. Without such an element, the whole `<body>` is read. |
| `--ignore=<selectors>` | none | More elements to leave out, such as `".toc, .edit-link"`. |
| `--base=<path>` | none | What the addresses of the site begin with, such as `/docs`, when it is not served from the root. |

The script does not set `section`, `tags` or `weight`. Add them to the `page` object in `documentsOf` from what your pages have, for example the first folder of the address as the section.
