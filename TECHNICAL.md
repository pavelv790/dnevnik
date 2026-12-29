# Dnevnik: technical notes

Spec: `SPEC.md` (Bulgarian, approved). State: `STATUS.md`.

## Shape
- Plain HTML/CSS/JS PWA, no framework, **no build step**. `docs/` IS the published site (GitHub Pages: branch `main`, folder `/docs`). The repo is public: no real data ever.
- `docs/index.html` (CSP `default-src 'self'`: nothing can be loaded from or sent to other hosts), `app.js`, `styles.css`, `manifest.webmanifest`, `sw.js`, `icons/`.
- All URLs relative (site lives in a subfolder). The manifest has no `id` on purpose (it would resolve against the origin root).
- `tools/make-icons.mjs` (`npm run icons`) draws the PNG icons.

## Offline and updates
- `sw.js` precaches `FILES` and serves cache-first. Cache name `dnevnik-<hash of docs/ except sw.js>`.
- After ANY change in `docs/`: `npm run stamp`, and add new files to `FILES`. Tests fail otherwise.
- No `skipWaiting`: a new version takes over after the app is fully closed and reopened.

## Shared origin (matters for step 2)
`<user>.github.io` is one origin for all of the owner's Pages apps: they share browser storage, and "clear site data" removes all of it. Cache, database and storage names must start with `dnevnik-`; delete only our own.

## Checks
`npm run check` = `node --test` + `eslint .`. The local hook `.git/hooks/pre-commit` runs it (not tracked by git).

## Data safety
`.gitignore` blocks `*.txt`, `*.csv`, `*.zip`, `*.json` (except package files), `dnevnik-*`, `*дневник*`, `backups/`, `exports/`. Name exported files (step 4) and backups (step 5) `dnevnik-*`.

## Limits
None in the code.

## In-app guide
None yet (not part of step 1).
