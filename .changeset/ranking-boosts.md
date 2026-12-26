---
'lantern-search': minor
---

Four numbers of the ranking are now an option, `boosts`, of `createSearch`, of a single `query`, and of the `options` of the components:

| Part | Default | What it changes |
|------|---------|-----------------|
| `exact` | `2` | What a page gains for having every word of the search as a whole word |
| `title` | `1` | How strongly a title counts for the way it holds the search: `0` is not at all, `2` twice as strongly |
| `parent` | `1.5` | What a page gains over the results filed under its address |
| `synonym` | `0.8` | The share of a score that a page found by a synonym gets |

```js
await search.query('tabs', { boosts: { title: 2, parent: 1 } });
```

A part that is left out keeps its value, and the defaults are the values the ranking is tuned with, so a site that sets nothing gets the same results as before. The new [playground](https://frostybee.github.io/lantern/docs/playground/) of the documentation shows the score of each result while the options change.

The documentation also has [recipes](https://frostybee.github.io/lantern/docs/recipes/) that write the search index for Eleventy, for Hugo, and from the built HTML of any site.
