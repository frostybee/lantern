---
title: Search index
description: "Write the file that lists the pages of your site: its fields, and how to split a page into documents"
sidebar:
  order: 1
---

The search index is a JSON file that lists the pages of your site and their headings. Your site build writes it, and the browser downloads it the first time a reader searches.

Each entry of the file is a document. A page and its headings are separate documents, so a result links to the section that matches and not only to the page.

Sarde and the `starlight-lanterno` plugin write this file themselves. For Eleventy, Hugo, or the built HTML of any other site, copy a [recipe](/docs/recipes/). This page is for writing the file with your own code.

## Example

This page has one heading, so it gives two documents:

```json title="search-index.en.json"
[
  {
    "id": "/guides/deploy/",
    "url": "/guides/deploy/",
    "title": "Deploy the site",
    "description": "Publish the site to a static host.",
    "content": "The build writes the site to the dist folder.",
    "section": "guides",
    "breadcrumb": "Guides > Publishing",
    "tags": ["hosting"],
    "kind": "page"
  },
  {
    "id": "/guides/deploy/#github-pages",
    "url": "/guides/deploy/#github-pages",
    "title": "GitHub Pages",
    "content": "Push the site to GitHub and turn on Pages in the settings.",
    "kind": "heading"
  }
]
```

→ A search for `settings` lists "Deploy the site", with its section "GitHub Pages" under it.

## Fields

Only `id`, `url` and `title` are required.

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | A unique name for the document. The URL works well. |
| `url` | string | The address of the page. For a heading, the address of its page followed by `#` and the anchor. |
| `title` | string | The title of the page, or the text of the heading. |
| `kind` | `"page"` or `"heading"` | A document without a `kind` is a page. |
| `content` | string | Plain text. For a page, the text before its first heading. For a heading, the text under it. |
| `description` | string | A summary of the page. |
| `tags` | string[] | Labels of the page. |
| `keywords` | string[] | Words that find the page and that its text does not have. See [Keywords and synonyms](/docs/guides/keywords-and-synonyms/). |
| `section` | string | The part of the site the page is in. The modal makes a filter of each section. |
| `version` | string | The version of the documentation the page belongs to. |
| `breadcrumb` | string | The path shown under the title in the modal. Separate its parts with ` > `. |
| `weight` | number | Multiplies the score of the page. Default `1`. |

The title, tags, keywords, description and content are searched. A heading without a `section` or `version` has the value of its page.

A document can have other fields. They come back with the results, and [search options](/docs/reference/search-options/) can make them searchable.

## Split a page at its headings

A page gives one document for itself, and one for each heading that a reader can link to:

- **The page document** has the title of the page, and as `content` the text before its first heading.
- **A heading document** has the text of the heading as its title, and as `content` the text from there to the next heading. Its `url` is the address of the page, `#`, and the `id` of the heading.
- **A heading without an `id`** gets no document: its text stays in the section it is in.

Split at the heading levels that divide your pages into sections, usually `h2` to `h4`. The title of the page, its `h1`, is not part of the content.

A page without headings is one document. A page that is not split still works, but every result for it opens the top of the page.

## Make the documents of a page

This function takes a page that your build has split into sections, and returns its documents:

```js title="documents.js"
export function documentsOf({ url, title, description, section, intro, headings }) {
  return [
    { id: url, url, title, description, section, content: intro, kind: 'page' },
    ...headings.map(({ anchor, text, content }) => ({
      id: `${url}#${anchor}`,
      url: `${url}#${anchor}`,
      title: text,
      content,
      kind: 'heading',
    })),
  ];
}
```

Collect the documents of every page in one array, and write it with `JSON.stringify`.

Three rules keep the results clean:

- **Write plain text:** remove HTML tags and decode entities such as `&amp;`. The modal shows `content` as it is.
- **Leave out what repeats:** menus, footers and "On this page" lists are on every page, so a search for their words would list the whole site.
- **Keep code:** readers search for the names of functions and options.

## One file for each language

Write the pages of each language to a file of their own, such as `search-index.en.json` and `search-index.fr.json`. A search then finds only pages in the reader's language, and words are matched with the rules of that language. [Internationalization](/docs/guides/internationalization/#sites-in-several-languages) shows how a page chooses its file.

## Large sites

The browser downloads the whole file. Serve it compressed, which most hosts do for JSON files. To make it smaller, leave out pages that nobody searches for, such as tag pages.

On a site of thousands of pages, [prepare the index](/docs/guides/large-sites/): a search then fetches a few small files in place of this one.

## Development servers

A server that is still collecting pages can answer with an object in place of the array:

```json
{ "documents": [], "building": true, "revision": 1 }
```

While `building` is `true` and search is open, the components ask again every half second. They read the documents again only when `revision` has changed.
