# Examples

The sites that the [recipes](https://frostybee.github.io/lanterno/docs/recipes/) of the documentation are tried on. Each has a recipe that writes its search index for Lanterno.

| Folder | Site | The recipe |
|--------|------|------------|
| `eleventy/` | An Eleventy 3 site | `lanterno-index.js`, a plugin added in `eleventy.config.js` |
| `hugo/` | A Hugo site | `layouts/home.searchindex.json`, with the output format of `hugo.toml` |
| `html/` | Built HTML in `site/`, as any generator writes it | `lanterno-index.mjs`, a Node script |

From the repository root, `pnpm check:recipes` builds each site, searches the index its recipe wrote, and fails when a recipe differs from the copy of it in its documentation page. It needs `pnpm build` first, and Hugo on the path for the Hugo site.

Change a recipe here, then copy it into its page under `docs/content/docs/recipes/`.
