---
title: Recipes
description: "Write the search index with Eleventy, with Hugo, or from the built HTML of any site"
sidebar:
  order: 3
  icon: file-code
---

A recipe is a file to copy into a site that writes its [search index](/docs/guides/search-index/). Each one gives a page one document for itself and one for each heading that has an `id`, so a result links to the section that matches.

- [Eleventy](/docs/recipes/eleventy/) is a plugin of one file, added in `eleventy.config.js`.
- [Hugo](/docs/recipes/hugo/) is a template and four lines of configuration. It needs no Node.
- [Any site](/docs/recipes/any-site/) is a Node script that reads a folder of built HTML, whatever built it.

Each recipe is tried on a small site in the [`examples` folder](https://github.com/frostybee/lanterno/tree/main/examples) of the repository: the site is built, and its index searched.

Sarde writes the index itself, and so does the `starlight-lanterno` plugin for Starlight. A site built with one of them needs no recipe.
