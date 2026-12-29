# Dnevnik: technical notes

Spec: `SPEC.md` (Bulgarian, approved). State: `STATUS.md`.

## Shape
- Plain HTML/CSS/JS PWA, no framework, **no build step**. `docs/` IS the published site (GitHub Pages: branch `main`, folder `/docs`). The repo is public: no real data ever.
- `docs/index.html` (CSP `default-src 'self'`: nothing can be loaded from or sent to other hosts), `app.js` (screens), `vault.js` (encryption and storage, no UI), `styles.css`, `manifest.webmanifest`, `sw.js`, `icons/`.
- All URLs relative (site lives in a subfolder). The manifest has no `id` on purpose (it would resolve against the origin root).
- `tools/make-icons.mjs` (`npm run icons`) draws the PNG icons.

## Lock and storage (`docs/vault.js`)
- IndexedDB `dnevnik-db`, version 1. `meta['lock']` = `{diaryId, kind: 'pin'|'password', secret, question, answer}`; `entries` rows = `{id, iv, data}` (random id; the date is inside the ciphertext).
- A random AES-256-GCM key encrypts entries (AAD `diaryId:id`). That key is stored only wrapped: `secret` by the password/PIN, `answer` by the normalized secret answer (or `null`). Wrapping: PBKDF2-SHA256, `ITERATIONS` (stored per wrap, so it can be raised later) + AES-GCM. The question is plaintext (shown before unlocking). Changing the lock re-wraps the key; entries are untouched.
- All writes are single transactions. `createDiary` refuses if any lock or entry exists. Entry/lock writes check `diaryId`, so an old window cannot write into a wiped/new diary (`DiaryChangedError`).
- API for step 3: `saveEntry(session, entry)` (no `id` = new), `loadEntries(session)` returns `{entries, damaged}` (show `damaged`, never ignore it), `deleteEntry(session, id)`. No entry UI yet.

## Screens (`docs/app.js`)
- Each screen is a `<template>` in `index.html`; `show()` replaces the whole `<main>`. On `visibilitychange` → hidden, every screen except first setup is replaced by the lock screen synchronously. `onSubmit` drops results of a screen that is no longer shown.
- **Step 3 must** save the unfinished text before/at locking (promised to the owner): save while typing, and start a final `saveEntry` with the captured session in the hidden handler.
- Secret fields use `autocomplete="one-time-code"` to keep the browser from offering to save them (not verified on the phone).

## Accepted limitations
- A short PIN can be brute-forced offline if someone extracts the phone data (in `SPEC.md`). The secret answer is a second key (owner's decision, 2026-12-29).
- Android may show a preview of the open diary in the recent-apps list; a web app cannot block it reliably. Check on the phone.

## Offline and updates
- `sw.js` precaches `FILES` and serves cache-first. Cache name `dnevnik-<hash of docs/ except sw.js>`.
- After ANY change in `docs/`: `npm run stamp`, and add new files to `FILES`. Tests fail otherwise.
- No `skipWaiting`: a new version takes over after the app is fully closed and reopened.

## Shared origin (owner's other apps)
`<user>.github.io` is one origin for all of the owner's Pages apps: they share browser storage, and "clear site data" removes all of it. Cache, database and storage names must start with `dnevnik-`; delete only our own.

## Checks
`npm run check` = `node --test` + `eslint .`. The local hook `.git/hooks/pre-commit` runs it (not tracked by git). `test/vault.test.js` uses `fake-indexeddb` (dev only) and invented data.

## Data safety
`.gitignore` blocks `*.txt`, `*.csv`, `*.zip`, `*.json` (except package files), `dnevnik-*`, `*дневник*`, `backups/`, `exports/`. Name exported files (step 4) and backups (step 5) `dnevnik-*`.

## Limits
PIN is digits only. `ITERATIONS` = 1,000,000 (delay per attempt). No limit on attempts, lengths or entries.

## In-app guide
„Ръководство“ in the open diary (template `diary` in `index.html`).
