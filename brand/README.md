# Lantern brand assets

Master copies of the Lantern logo, favicon, hero images and wordmarks. This folder is the source of
truth. The documentation site uses copies, because Sarde serves static files from `docs/public/` only.

**The idea:** a lamp above a page of text. The words in its beam turn gold, as Lantern marks the words a
search matched.

## Make the exports

The SVG files are drawn by hand. After a change to one, run this from the repository root. It makes
every PNG file and `favicon.ico`, and copies what the site uses:

```sh
node scripts/brand.mjs
```

It draws in Chromium, which `pnpm -F lantern-search exec playwright install chromium` installs.

`hero-light.svg` and the tile of `wordmark-light.svg` repeat the drawing of `lantern-logo.svg`, and
`wordmark-dark.svg` repeats that of `hero-dark.svg`. Change them together.

## Masters

| File | Use |
|------|-----|
| `lantern-logo.svg` | The logo, on its navy tile. For 48 pixels and up: README headers, application icons, profile images. |
| `lantern-favicon.svg` | The favicon and the logo of the site's header, from 16 to 48 pixels. |
| `hero-light.svg`, `hero-dark.svg` | The home page of the documentation, one for each theme. |
| `wordmark-light.svg`, `wordmark-dark.svg` | The logo with the name, for a light and for a dark background. |
| `mark-light.svg`, `mark-dark.svg` | The drawing without its tile, for a light and for a dark background. |
| `monochrome.svg` | One colour, for print and for places that allow no other. It takes the colour of the text around it when its content is inlined in a page. Loaded with `<img>`, it is black. |

## Copies for the documentation site

| Master or export | Copy | Used by |
|------------------|------|---------|
| `lantern-favicon.svg` | `docs/public/favicon.svg` | `site.favicon` and `site.logo` in `docs/sarde.yaml` |
| `favicon.ico` | `docs/public/favicon.ico` | Browsers that ask for it by name |
| `hero-light.svg`, `hero-dark.svg` | `docs/public/images/` | `homepage.hero.image` |
| `social-card-mark.png` | `docs/public/images/` | `social_cards.logo`. Cards take raster images only. It is `mark-dark.svg` at 512 pixels. |

The search modal shows another drawing beside Lantern's name: an L whose foot is lit, `LANTERN` in
`packages/lantern-search/src/ui/icons.ts`. It stays sharp at 16 pixels, beside text. `scripts/brand.mjs`
does not write it.

## Why the favicon differs from the logo

At 16 pixels the logo's lines are about one pixel high, and its navy tile disappears into the tab bar of
a dark browser. The favicon has two thicker lines in place of three, a larger lamp, and an amber tile that
shows on light and on dark tabs. Its colours are turned round: the lit words are navy.

The site's header shows its logo at 28 pixels, so it uses the favicon too.

## Why the dark hero differs from the light one

The navy tile is close to the background of a dark page. `hero-dark.svg` has a lighter tile with an edge,
and a stronger light.

## Palette

| Colour | Hex | Role |
|--------|-----|------|
| Night | `#2A2F55` to `#14172E` | The logo's tile |
| Gold | `#FFD978` | The lit words |
| Bulb | `#FFF3CC` | The bulb |
| Lamp | `#EDEBFA` | The lamp's shade |
| Line | `#565C8A` | The words outside the beam |
| Amber | `#FFC94D` to `#F59E0B` | The favicon's tile |

The letters of the wordmarks are outlines of Inter Bold (SIL Open Font License), so they need no font.
