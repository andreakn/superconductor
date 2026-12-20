---
title: About this site
description: How this site is built and kept current.
---

This site lives in the Superconductor repository, in the `site/` folder, and is published by GitHub Pages from the `main` branch. It is built with [Astro](https://astro.build) and [Starlight](https://starlight.astro.build); the pages are Markdown in `site/src/content/docs/`, the screenshots are in `site/src/assets/screenshots/`.

## Keeping it current

The site is part of the product: a change to Superconductor that adds, removes or changes something a user sees also changes the page that describes it, in the same pull request. The repository's working notes for its agents say so, so a feature that forgets it is a feature that is not done. The **Edit page** link at the bottom of every page opens that page on GitHub.

## Working on it

```sh
cd site
npm ci
npm run dev      # http://localhost:4321/superconductor/
npm run build    # the static site in site/dist/
```

The build runs on every pull request that touches `site/`, and `main` is deployed to GitHub Pages by `.github/workflows/site.yml`.
