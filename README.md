<p align="center">
  <img src="brand/lantern-logo.svg" alt="Lantern" width="160">
</p>

<h1 align="center">Lantern</h1>

<p align="center">
  <a href="https://www.npmjs.com/package/lantern-search"><img src="https://img.shields.io/npm/v/lantern-search.svg" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://github.com/frostybee/lantern/actions/workflows/ci.yml"><img src="https://github.com/frostybee/lantern/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
</p>

<p align="center">
  <a href="https://frostybee.github.io/lantern/"><strong>Documentation</strong></a> ·
  <a href="https://frostybee.github.io/lantern/docs/getting-started/quick-start/">Quick start</a> ·
  <a href="https://frostybee.github.io/lantern/docs/reference/components/">Components</a> ·
  <a href="https://frostybee.github.io/lantern/docs/reference/search-options/">Search options</a> ·
  <a href="packages/lantern-search/CHANGELOG.md">Changelog</a> ·
  <a href="https://github.com/frostybee/lantern/releases">Releases</a>
</p>

Client-side search for documentation sites: word forms in 30+ languages, typo tolerance, phrase-aware ranking, and results grouped by page and section. No server, runs in the browser.

The library is published on npm as [`lantern-search`](https://www.npmjs.com/package/lantern-search). The [package README](packages/lantern-search/README.md) describes how to use it.

## Development

The repository is a pnpm workspace, with the library in `packages/lantern-search/`. Run these commands from the repository root:

```sh
pnpm install
pnpm build
pnpm test
```

### Build the documentation

The documentation site is in `docs/`. It is built with [Sarde](https://github.com/getsarde/sarde), version 1.10.0 or later. Install the `sarde` command, or set the `SARDE_BIN` environment variable to its path:

```sh
pnpm docs:dev     # serve the site, and rebuild it as files change
pnpm docs:build   # build the library, then the site into docs/dist
pnpm test:docs    # open every page and demo of the built site in Chromium
pnpm check:docs   # fail when an option, attribute, CSS variable or string is not documented
```

### Test the search components

The search components are tested with Playwright in Chromium, Firefox and WebKit. Install the browsers once, then run the tests:

```sh
pnpm -F lantern-search exec playwright install chromium firefox webkit
pnpm test:ui
```

`pnpm test:ui` builds the library first, and runs the browsers without a window. To watch the tests, use one of these commands:

```sh
pnpm -F lantern-search exec playwright test --ui       # step through each test, with a snapshot of every action
pnpm -F lantern-search exec playwright test --headed   # run the tests in visible browser windows
```

These two load the files that are already in `dist/`, so run `pnpm build` first after a change to the source.

The tests in `build.spec.ts` measure time, so `pnpm test:ui` runs them last, one at a time. To run only those, with nothing else at work on the computer:

```sh
pnpm -F lantern-search exec playwright test --config tests/ui/timing.config.ts
```

To try the components yourself, open the demo page:

```sh
pnpm ui:dev
```

The demo page searches a small made-up site. To search a real one, set the `LANTERN_DEMO_INDEX` environment variable to the path of its `search-index.<lang>.json` file before you run the command, then choose "Your own index" on the page.

## License

Copyright (c) 2026 FrostyBee.

Lantern is licensed under the [MIT License](LICENSE). It includes code from other projects under their own licenses: the index scores pages as [MiniSearch](https://github.com/lucaong/minisearch) (MIT) does, which it started as a copy of, and most of the stemmers come from [Snowball](https://snowballstem.org/) (BSD-3-Clause). The [NOTICE](NOTICE) file lists every included source with its license.
