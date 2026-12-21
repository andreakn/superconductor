# The product site

The site at <https://andreakn.github.io/superconductor/>: what Superconductor is, why, how to get started and how to set up the advanced parts. Astro + Starlight, its own package (like `ether/`), deployed to GitHub Pages by `.github/workflows/site.yml` on every push to `main` that touches `site/`.

```sh
cd site
npm ci
npm run dev      # http://localhost:4321/superconductor/
npm run build    # site/dist
```

## Where things are

- `src/content/docs/`: the pages, Markdown (MDX for the landing page). The sidebar is in `astro.config.mjs`.
- `src/assets/screenshots/`: the screenshots, referenced from the pages (Astro resizes and converts them at build time).
- `src/styles/custom.css`: the accent (Superconductor's red) and the gallery, flow and screenshot styles.
- `public/`: the favicon.

## Keeping it current

**A change to the app that a user sees changes the site in the same PR.** A new view, button, setting, config key, `.devtools/` file, shortcut or agent tool gets its line on the page it belongs to; a removed one loses it; a renamed one is renamed. New screenshots go to `src/assets/screenshots/` and replace the ones they supersede. README's table and the site say the same things; when they drift, the site is the one visitors read, the README the one the repo's agents read, so fix both.

Links between pages are relative (`../first-feature/`, `../../reference/configuration/`), never `/superconductor/…`, so the base path can change (a custom domain sets `SITE_URL` and `SITE_BASE=/` in the workflow).

## Screenshots

Taken from the real app with a throwaway data folder and demo repos (nothing real), at about 1600×1000 window size, dark theme unless the page shows light. See the repo's `CLAUDE.md` for starting the app with `SUPERCONDUCTOR_DATA` and driving it with `scripts/drive.ts`.
