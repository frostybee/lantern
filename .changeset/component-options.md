---
'lantern-search': minor
---

`<lantern-modal>` and `<lantern-config>` take the search options, as an `options` attribute (JSON) or property. A site that uses the components can now turn off typos, match whole words only, change the weight of a field, or search and filter on a field of its own:

```html
<lantern-modal src="/search-index.en.json" options='{"typos":false}'></lantern-modal>
```

It takes `match`, `whole`, `typos`, `exactAccents`, `fields` and `filterFields`. An option that is wrong is named in the browser's console.
