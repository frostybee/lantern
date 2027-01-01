# Lanterno brand assets

Master copies of the Lanterno logo, favicon, hero images and wordmarks. This folder is the source of
truth. The documentation site uses copies, because Sarde serves static files from `docs/public/` only.

**The idea:** the foot of the L is its light. It falls on the line as a highlighter marks a word, and as
Lanterno marks the words that a search matched.

## Make the exports

The SVG files are drawn by hand. After a change to one, run this from the repository root. It makes
every PNG file and `favicon.ico`, and copies what the site uses:

```sh
node scripts/brand.mjs
```

It draws in Chromium, which `pnpm -F lanterno exec playwright install chromium` installs.

The L has one shape in every file but the favicon, with a height of 14 units. Change the files together,
and `LANTERNO` in `packages/lanterno/src/ui/icons.ts` with them: the search modal shows the name of
`wordmark-light.svg`, and `scripts/brand.mjs` does not write it there.

## Masters

| File | Use |
|------|-----|
| `lanterno-logo.svg` | The logo, on its navy tile. For 48 pixels and up: README headers, application icons, profile images. |
| `lanterno-favicon.svg` | The favicon and the logo of the site's header, from 16 to 48 pixels. |
| `hero-light.svg`, `hero-dark.svg` | The home page of the documentation, one for each theme. |
| `wordmark-light.svg`, `wordmark-dark.svg` | The name, whose first letter is the logo, for a light and for a dark background. |
| `mark-light.svg`, `mark-dark.svg` | The L without its tile, for a light and for a dark background. |
| `monochrome.svg` | One colour, for print and for places that allow no other. It takes the colour of the text around it when its content is inlined in a page. Loaded with `<img>`, it is black. |

`screenshots/` has the search modal in light and dark, for the README of the package. The README loads them
and the logo from the `main` branch on GitHub, because npm shows it outside the repository.

## Copies for the documentation site

| Master or export | Copy | Used by |
|------------------|------|---------|
| `lanterno-favicon.svg` | `docs/public/favicon.svg` | `site.favicon` and `site.logo` in `docs/sarde.yaml` |
| `favicon.ico` | `docs/public/favicon.ico` | Browsers that ask for it by name |
| `hero-light.svg`, `hero-dark.svg` | `docs/public/images/` | `homepage.hero.image` |
| `social-card-mark.png` | `docs/public/images/` | `social_cards.logo`. Cards take raster images only. It is `mark-dark.svg` at 512 pixels. |

## Why the favicon differs from the logo

The logo's edges fall between pixels at small sizes, and look soft. The favicon has a slightly wider stem
and a shorter light, so that its straight edges are on a pixel at 16, 32 and 48 pixels.

The site's header shows its logo at 28 pixels, so it uses the favicon too.

## Why the dark hero differs from the light one

The navy tile is close to the background of a dark page. `hero-dark.svg` has a lighter tile with an edge.

## Palette

| Colour | Hex | Role |
|--------|-----|------|
| Night | `#14172E` | The tile, and the letters on a light background |
| Amber | `#FFB020` | The light |
| Dusk | `#23284A`, edge `#454B78` | The tile of `hero-dark.svg` |
| White | `#FFFFFF` | The letters on the tile and on a dark background |

The letters of the name are drawn for it, as strokes of one width, so they need no font.
