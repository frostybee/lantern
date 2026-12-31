---
'lanterno': minor
---

The library has a new name: Lantern is now Lanterno. The old package, `lantern-search`, gets no more versions. The search works as before, and only names change:

- **The package:** install `lanterno` in place of `lantern-search`. Its imports are `lanterno`, `lanterno/ui`, `lanterno/ui/loader`, `lanterno/prepare` and `lanterno/stemmers/<code>`.
- **The files,** for a site without a bundler: `lanterno.js`, `lanterno-ui.js` and `lanterno-ui-loader.js`, each also as `.min.js`.
- **The elements:** `<lanterno-modal>` in place of `<lantern-modal>`, and the same for the other five.
- **CSS variables** begin with `--lanterno-`, and **data attributes** with `data-lanterno-`, such as `data-lanterno-trigger`.
- **Recent searches** of readers start empty, unless your site sets `storage-key`.

The old names do not work any more. To update a site, replace `lantern-search` with `lanterno` first, and then every other `lantern-` with `lanterno-`.
