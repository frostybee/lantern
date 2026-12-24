# lantern
Client-side search for documentation sites: word forms in 30+ languages, typo tolerance, phrase-aware ranking, and results grouped by page and section. No server, runs in the browser.

The library is published on npm as [`lantern-search`](https://www.npmjs.com/package/lantern-search). The [package README](packages/lantern-search/README.md) describes how to use it.

## Development

The repository is a pnpm workspace, with the library in `packages/lantern-search/`. Run these commands from the repository root:

```sh
pnpm install
pnpm build
pnpm test
```

### Test the search components

The search components are tested with Playwright in Chromium. Install the browser once, then run the tests:

```sh
pnpm -F lantern-search exec playwright install chromium
pnpm test:ui
```

`pnpm test:ui` builds the library first, and runs the browser without a window. To watch the tests, use one of these commands:

```sh
pnpm -F lantern-search exec playwright test --ui       # step through each test, with a snapshot of every action
pnpm -F lantern-search exec playwright test --headed   # run the tests in visible browser windows
```

These two load the files that are already in `dist/`, so run `pnpm build` first after a change to the source.

To try the components yourself, open the demo page:

```sh
pnpm ui:dev
```

The demo page searches a small made-up site. To search a real one, set the `LANTERN_DEMO_INDEX` environment variable to the path of its `search-index.<lang>.json` file before you run the command, then choose "Your own index" on the page.
