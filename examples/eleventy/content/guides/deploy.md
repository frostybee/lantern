---
title: Deploy the site
description: Publish the site to a static host.
tags: [hosting]
---

The build writes the site to the `dist` folder.

## GitHub Pages

Push the site to GitHub. Turn on Pages in the settings.

```sh
harbor build
harbor deploy --target=pages
```

### Custom domain

- Add a `CNAME` file.
- Point the DNS record to GitHub.

## Netlify

Connect the repository, and set the publish folder.
