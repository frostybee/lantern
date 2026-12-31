---
'lantern-search': patch
---

The copyright notices at the top of the files are written as `/*! */` comments, which bundlers such as esbuild keep in the site they build. Before, they were dropped. Vite removes these comments too, by default: on a site built with it, copy the `NOTICE` file of the package into your site.
