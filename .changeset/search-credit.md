---
'lantern-search': minor
---

The footer of the search modal has a link to Lantern: its logo and name, with the words "Search by" in full search. It opens in a new tab, does not send the address of the reader's page, and loads nothing from another site.

- **To leave it out,** add the `no-credit` attribute to `<lantern-modal>`, or set its `noCredit` property to `true`.
- **To translate it,** give the new string `searchBy`, such as `Recherche par {name}`.
- **The Ctrl and Space keys** beside "Full Search" are now in the tooltip of the button, where they are shown with or without the link. The footer still shows them in full search, and in both views when the link is left out.

The footer also stays on one line. In a language with long key hints, such as German, they were broken over two lines. A hint that does not fit is now left out.
