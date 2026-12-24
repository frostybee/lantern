---
'lantern-search': minor
---

Adds the search components, a second entry point: `lantern-search/ui`.

- `<lantern-modal>` is a search modal with a simple mode and a full mode that previews the selected page. It has section chips with the number of pages in each, recent searches, and keyboard navigation.
- `<lantern-input>`, `<lantern-filters>`, `<lantern-results>` and `<lantern-preview>` are the blocks it is made of, for a site that lays out its own search page, with `<lantern-config>` for their settings.
- `lantern-search/ui/loader` exports `bindSearch`, which binds a button and Ctrl+K to the modal and loads the components on first use.

The components draw in a shadow root and are themed with `--lantern-` CSS variables. Their text is English unless the site passes its own strings. The package README lists the attributes, the variables and the string keys.

A site that does not import `lantern-search/ui` is not affected.
