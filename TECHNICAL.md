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
- `saveEntry(session, entry)` (no `id` = new), `loadEntries(session)` returns `{entries, damaged}` (show `damaged`, never ignore it), `deleteEntry(session, id)`.

## Evening entry (`docs/draft.js`, `docs/app.js`)
- Entry: `{id, date: 'YYYY-MM-DD' (local), gave: {text, private}, took: {text, private}, mood: {value: 1..10|null, private}}`. Steps 4/5 use this shape.
- One entry per date (owner). Not enforced by storage; the UI opens the existing one. A damaged row has an unreadable date, so a new entry for that date is possible; the damaged row stays.
- `createSaver`: every input is saved at once, one write at a time, latest wins; a failed write stays in memory (also while locked) and is retried. Delete goes through `saver.drop` first. All reads go through `readEntries` (flush + merge unsaved).
- A never-saved empty entry is not stored. Erasing all text of a saved one keeps it (only „Изтрий записа“ deletes).
- After unlock: today's entry; or the entry that was open when it locked, if that was the same calendar day.
- Changing the date: an existing entry for it is opened; otherwise, if something is written, a dialog asks move / new empty / cancel. No limit on dates (past or future).

## Screens (`docs/app.js`)
- Each screen is a `<template>` in `index.html`; `show()` replaces the whole `<main>` and bumps `screen`, so late async results are dropped. „Заключи“ (header) is shown on unlocked screens. On `visibilitychange` → hidden, every screen except first setup is replaced by the lock screen synchronously. `onSubmit` drops results of a screen that is no longer shown.
- Unfinished text survives the automatic lock (promised to the owner): it is saved while typing.
- Secret fields are `type="text"` + class `secret` (`-webkit-text-security`; falls back to `type=password`). With `type=password` the owner's phone browser offered to save the PIN despite `autocomplete="one-time-code"`. Not yet verified on the phone. Trade-off: the keyboard may learn a letter password.

## Accepted limitations
- A short PIN can be brute-forced offline if someone extracts the phone data (in `SPEC.md`). The secret answer is a second key (owner's decision, 2026-12-29).
- Android shows a preview of the open diary in the recent-apps list (confirmed by the owner). Mitigations: „Заключи“ button (reliable); `.veiled` on window `blur` (opacity 0; may not run before the snapshot, not verified on the phone).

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
„Ръководство“ on the „Всички дни“ screen (template `diary` in `index.html`).
