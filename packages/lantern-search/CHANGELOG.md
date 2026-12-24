# lantern-search

## 0.1.1

### Patch Changes

- 37309d0: A stretch that `snippet` or `snippetWindows` returns no longer begins or ends inside a part that `highlight` marks. Before, the padding around the quoted place could cut another match in two, so an excerpt ended with a highlighted `instal` in place of "install". Such a stretch now stops before that match, and is never longer than the length asked for.

## 0.1.0

### Minor Changes

- c995ae1: First release on npm. The package has the search library (`createSearch`, with `query`, `highlight` and `snippet`), its TypeScript declarations, and one stemmer module per language as `lantern-search/stemmers/<code>`.
  
  The API is unstable: it can change in any `0.x` release until version 1.0.
