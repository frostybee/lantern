---
title: Filters and weights
description: "Limit a search to a section or a version, and move pages up or down in the results"
sidebar:
  order: 2
---

A filter keeps part of the site out of a search. A weight keeps a page in, and moves it up or down.

## Filter by section

Give each page a `section`, and the modal shows a filter for every section it finds:

```json
{ "id": "/api/", "url": "/api/", "title": "API", "section": "reference" }
```

→ The modal has two filters, "All" and "Reference". During a search, each shows the number of pages it has.

The first letter is shown in upper case.

## Search one version

On a site with several versions, give each page a `version`, and set the modal's `filters` to the version the reader is on:

```html
<lanterno-modal src="/search-index.en.json" filters='{"version":"2.0"}'></lanterno-modal>
```

→ Only pages of version `2.0` are found, whatever section the reader chooses.

If the current version has no `version` field, filter for an empty string inside a list:

```html
<lanterno-modal src="/search-index.en.json" filters='{"version":[""]}'></lanterno-modal>
```

→ Only pages without a version are found.

The list matters. `{"version":""}` applies no filter.

## Accept several values

With a list, a page needs one of the values. With several fields, it needs to match each one:

```json
{ "version": ["2.0", "2.1"], "section": "guides" }
```

→ Guides of version 2.0 or 2.1 are found.

## Filter by a field of your own

`section` and `version` are the only filter fields by default. Name any other in `filterFields`:

```html
<lanterno-modal
  src="/search-index.en.json"
  options='{"filterFields":["platform"]}'
  filters='{"platform":"windows"}'
></lanterno-modal>
```

→ Only documents whose `platform` is `windows` are found. If the field is a list, one of its values needs to match.

The modal has buttons for sections only. Filters on other fields are set by your page.

## Move a page up or down

A `weight` multiplies the score of a page and of its sections:

```json
{ "id": "/changelog/", "url": "/changelog/", "title": "Changelog", "weight": 0.5 }
```

→ The changelog is listed below other pages that match as well.

| Weight | Use |
|--------|-----|
| Below `1` | Pages that repeat the words of others, such as a changelog, an archive, or a page not yet translated |
| `1` | The default |
| Above `1` | Pages that readers look for most |

Start with `0.5` for a page that comes too high. A weight changes the order among pages that match about as well. For a search of several words, a page with every word still comes before a page with some of them.
