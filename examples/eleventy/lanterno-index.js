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
