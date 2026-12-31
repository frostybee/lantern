---
title: Hugo
description: "Write the search index of a Hugo site with a template, without Node"
sidebar:
  order: 2
---

This template makes Hugo write the search index when it builds the site. It needs nothing but Hugo.

## Before you start

- Hugo 0.146 or later, which names its templates as this page does. The recipe was tried with Hugo 0.161.
- Headings have an `id`. Hugo gives one to every Markdown heading by default.

## Add the template

Save this file in the `layouts` folder of the site:

```go-html-template title="home.searchindex.json"
{{- /*
  The search index of the site for Lanterno. Each page gives one document for itself and one for
  each h2, h3 and h4 that has an id, which Hugo gives every Markdown heading.

  A page with `search: false` in its front matter is left out.
*/ -}}
{{- $documents := slice -}}
{{- $pages := where site.Pages "Kind" "in" (slice "home" "section" "page") -}}
{{- range where $pages "Params.search" "ne" false -}}
  {{- $url := .RelPermalink -}}
  {{- /* Mark each heading, then cut the content there. */ -}}
  {{- $marked := replaceRE `(?is)<h([2-4])\b[^>]*\bid="([^"]+)"[^>]*>(.*?)</h[2-4]>` "@@heading@@$2@@title@@$3@@text@@" .Content -}}
  {{- $parts := split $marked "@@heading@@" -}}
  {{- $documents = $documents | append (dict
      "id" $url
      "url" $url
      "title" .Title
      "description" .Description
      "content" (partial "inline/lanterno-text.html" (index $parts 0))
      "section" .Section
      "tags" (.Params.tags | default slice)
      "kind" "page"
    ) -}}
  {{- range after 1 $parts -}}
    {{- $id := index (split . "@@title@@") 0 -}}
    {{- $rest := split (index (split . "@@title@@") 1) "@@text@@" -}}
    {{- $documents = $documents | append (dict
        "id" (print $url "#" $id)
        "url" (print $url "#" $id)
        "title" (partial "inline/lanterno-text.html" (index $rest 0))
        "content" (partial "inline/lanterno-text.html" (index $rest 1))
        "kind" "heading"
      ) -}}
  {{- end -}}
{{- end -}}
{{- $documents | jsonify -}}

{{- /* The text of a piece of HTML: no tags, entities decoded, one space between words. */ -}}
{{- define "_partials/inline/lanterno-text.html" -}}
  {{- $spaced := replaceRE `(?i)</?(address|article|aside|blockquote|br|dd|details|div|dl|dt|figcaption|figure|h[1-6]|hr|li|ol|p|pre|section|summary|table|td|th|tr|ul)\b[^>]*>` " " . -}}
  {{- return ($spaced | plainify | htmlUnescape | replaceRE `\s+` " " | strings.TrimSpace) -}}
{{- end -}}
```

Tell Hugo to write the home page in that format too. This is the whole configuration of the example site, and the lines to copy are those from `outputFormats` on:

```toml title="hugo.toml"
baseURL = 'https://example.org/'
title = 'Harbor docs'
locale = 'en'
disableKinds = ['taxonomy', 'term', 'rss', 'sitemap']

# The search index for Lanterno: the home page is also written as search-index.en.json, by the
# template layouts/home.searchindex.json.
[outputFormats.SearchIndex]
mediaType = 'application/json'
baseName = 'search-index.en'
isPlainText = true
notAlternative = true

[outputs]
home = ['html', 'SearchIndex']
```

Build the site:

```sh
hugo
```

→ The `public` folder has a `search-index.en.json` file, with one document for each page and for each of its headings.

Then [add the search modal](/docs/guides/search-modal/) to the base template, with `src="/search-index.en.json"`.

## What goes in the index

The home page, the section pages and the regular pages are in the index, each with its title, description, section and tags. The text comes from `.Content`, so the menus of the layout are not in it.

To leave a page out, set `search` to `false` in its front matter:

```yaml
---
title: Notes for the team
search: false
---
```

→ No search finds the page. It is still built.

## Sites in several languages

Hugo builds each language with its own home page, so each gets its own index with the pages of that language. The file has the same name in the folder of each language: `/search-index.en.json` and `/fr/search-index.en.json`. Give the modal the address of the page's language:

```go-html-template
<lanterno-modal src="{{ "search-index.en.json" | relLangURL }}" lang="{{ site.Language.Lang }}"></lanterno-modal>
```

The name of the file does not matter to Lanterno. To drop the `.en`, change `baseName` in `hugo.toml`.
