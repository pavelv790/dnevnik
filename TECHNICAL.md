# Dnevnik: technical notes

Spec: `SPEC.md` (Bulgarian, approved). State: `STATUS.md`.

## Shape
- Plain HTML/CSS/JS PWA, no framework, **no build step**. `docs/` IS the published site (GitHub Pages: branch `main`, folder `/docs`). The repo is public: no real data ever.
- `docs/index.html` (CSP `default-src 'self'`: nothing can be loaded from or sent to other hosts), `app.js` (screens), `search.js` (search, no UI), `send.js` (export files, no UI), `chart.js` (number charts, no UI), `backup.js` (full copy: file format, comparison, restore plan; no UI, no storage), `vault.js` (encryption and storage, no UI), `styles.css`, `manifest.webmanifest`, `sw.js`, `icons/`.
- All URLs relative (site lives in a subfolder). The manifest has no `id` on purpose (it would resolve against the origin root).
- Icon (owner, 2026-12-30: brown leather diary, gold moon and lock; not childish, no characters): sources `tools/icon.svg` and `tools/icon-maskable.svg` (same drawing, book at 84% so the phone's mask cuts nothing). `npm run icons` renders them to `docs/icons/wood-*.png` with the installed Edge (path can be overridden with the env variable `EDGE`). A new drawing needs NEW PNG names (manifest, `index.html`, `sw.js`): Chrome 144+ ignores changed bytes under an unchanged URL. Never change the manifest's name, place, `start_url` or `scope`. Background since 2027-01-01 (owner): light wood desk, book unchanged. Old icons: `archive/old-icon/` (with its script, not run) and `archive/old-icon-2/` (brown desk).

## Lock and storage (`docs/vault.js`)
- IndexedDB `dnevnik-db`, version 1. `meta['lock']` = `{diaryId, kind: 'pin'|'password', secret, question, answer}`; `entries` rows = `{id, iv, data}` (random id; the date is inside the ciphertext).
- A random AES-256-GCM key encrypts entries (AAD `diaryId:id`). That key is stored only wrapped: `secret` by the password/PIN, `answer` by the normalized secret answer (or `null`). Wrapping: PBKDF2-SHA256, `ITERATIONS` (stored per wrap, so it can be raised later) + AES-GCM. The question is plaintext (shown before unlocking). Changing the lock re-wraps the key; entries are untouched.
- All writes are single transactions. `createDiary` refuses if any lock or entry exists. Entry/lock writes check `diaryId`, so an old window cannot write into a wiped/new diary (`DiaryChangedError`).
- `saveEntry(session, entry)` (no `id` = new), `loadEntries(session)` returns `{entries, damaged}` (show `damaged`, never ignore it; `offerCleanup` puts a delete button under the message on „Всички дни“, a day and „Пълно копие“; never delete them automatically: a bug could make healthy entries look damaged), `deleteEntry(session, id)`.

## Evening entry (`docs/draft.js`, `docs/app.js`)
- Entry: `{id, date: 'YYYY-MM-DD' (local), answers: [{question: <question id>, title, type: 'text'|'score'|'amount' (old stored rows also 'number'|'list'), text | value: 1..10|null + items: [{text, value: 1..10|null}] (score) | value: decimal string|null (amount), private}]}`. See „Scores (step 7)“. The full copy uses this shape (a change needs a new `FORMAT` in `backup.js`; now 3, since `score`; 1 and 2 are still read); `send.js` reads it too. The title is stored in the entry, so later question changes never touch old entries.
- Entries from step 3 (`{gave, took, mood}`) are converted in memory by `upgradeEntry` (in `readEntries`) and rewritten only when edited. Keep it: such rows may exist in storage and must stay readable.
- One entry per date (owner). Not enforced by storage; the UI opens the existing one. A damaged row has an unreadable date, so a new entry for that date is possible; the damaged row stays.
- `createSaver`: every input is saved at once, one write at a time, latest wins; a failed write stays in memory (also while locked) and is retried. Delete goes through `saver.drop` first. All reads go through `readEntries` (flush + merge unsaved).
- Failed writes: `showUnsaved()` puts `NOT_SAVED` in the sticky header (`#not-saved`, outside `main`), on every screen incl. the lock screen, until nothing is waiting in either saver (owner, 2026-12-30; it used to be below the answers, off-screen).
- Saved sign (owner, 2026-12-30): `autosave` -> `showSaved()` puts „Запазено ✓“ in `#saved` (hangs under the sticky header, moves nothing) 600 ms after the last successful write, for 2 s. Not shown while anything is unsaved or the focused field holds refused text. It replaced „Запазено.“ below the answers.
- „Пиша за вчера“ (owner, 2026-12-30): shown on today's entry only while neither today nor yesterday has an entry, at any hour; hidden at the first saved change or when the date is changed.
- `keepStorage()` (`storage.persist()`) runs on every unlock and on create/change; the browser may refuse.
- „Всички дни“ is grouped by month: `.days` holds an `h2` with a button + a `ul` per month; collapsed until tapped (owner, 2026-12-30). `openMonths` remembers the open ones until locking. „Назад“ has no arrow (owner, 2026-12-30).
- A never-saved untouched day is not stored (`isEmpty`).
- After unlock: always today's entry (owner, 2026-12-29; reopening the last old day looked like missing questions). The old-record note on past days was removed (owner, version 13).
- Only whitespace is not an answer (`isAnswered`, `isFilled`; version 31).
- An answer = an entry, no answer = no entry (owner, version 31; `isRecord` in `draft.js`). A day with only „Лично“ ticks, added questions or erased text stays stored (so the ticks survive locking), but it is NOT an entry. `readEntries` returns such rows apart, in `blank`; `entries` never holds them, so lists, counts, search, chart, sending, copies and „Пиша за вчера“ ignore them. Any new code that reads rows must keep using `readEntries`. „Изтрий записа“ is hidden on a blank day. Changing the date of a blank day asks nothing; its ticks stay with it. A blank row may remain beside a real entry of the same date (restored or moved there); it is ignored while that entry exists. „Винаги „Лично““ is applied to blank days of any date. `readBackup` drops blank days of older copies (not counted as bad). „Изтрий всички записи“ clears them too.
- Changing the date: an existing entry for it is opened; otherwise, if something is written, a dialog asks move / new empty / cancel. No limit on dates (past or future).

- Delete all entries (step 3в): button at the bottom of „Всички дни“ (hidden when there are none) -> dialog `delete-all` with the count (incl. damaged); enabled only after „ИЗТРИЙ“ (`isConfirmed`, shared with „Започни отначало“, whose button is disabled the same way since version 31). `vault.deleteAllEntries` clears only the `entries` store. `saver.dropAll` first (waits for a running write) and returns a restore used if the delete fails.

## Any number and the date row (step 6)
- Type `amount` („Произволно число“): `value` is a canonical decimal STRING (`-7.5`, `isAmount`) or `null`, so size and precision have no limit; shown with a comma (`showAmount`). `parseAmount` accepts comma or dot, minus signs, groups like „12 500“. `isNumeric` = number or amount: use it instead of checking `type === 'number'`.
- `amountField`: while the text is not a number the value goes back to what it was before the edit (never loses a stored number) and „Напиши само число“ is shown; for an unfinished text („-“, „12 5“) only on blur. „+/−“ exists because decimal phone keyboards may lack a minus.
- Date fields (version 30, owner: always 30.12.2026): a native date input shows the browser locale's order and cannot be formatted, so each one sits invisible inside `.datebox` over a `numericDate` label; click -> `showPicker()` (default prevented so it opens once). Set values ONLY with `setDate(input, value)` (else the label goes stale); `readyDates()` in `show()` wires every `.datebox` of a screen. A new date field needs the same wrapper.
- Date row: weekday + date field + „Смени“ (same `openCalendar`). `#today` is hidden on the entry screen only.
- „Въпроси“ rows (`.questions li`) share the box styles of `.answers section` (owner, version 30).

## Scores (step 7)
- `score` („Оценка (може и на няколко неща)“) replaced `number` and `list`. `value` = the big score, chosen by the owner, never computed; `items` = optional things. Either one makes it answered. `hasNumber` = there is a number to show (a score with only things has none): use it before reading `value`.
- `number` and `list` exist ONLY in old stored rows and old copies. `upgradeEntry` / `upgradeQuestion` turn them into `score` in memory (lossless) on every read, in `readEntries` and `readBackup`, so no other code sees them and all days look the same (owner, 2026-12-30). A row is rewritten only when edited. Never remove the upgrade or their `VALUES`.
- Things: no row until „+ Добави нещо с оценка“. Each question is a box (`.answers section`), every second one in `--box-alt` / `--edge-alt`, each with a 7px left stripe `--stripe` / `--stripe-alt` (owner, version 14: the version 13 colours differed only 1.03 light / 1.10 dark in contrast and looked the same on the phone). Version 15 (owner, variant A): both boxes are blue tints of the accent family (`--box`/`--box-alt`, own stripes in light and dark), since grey + saturated blue looked unrelated. `--box-muted` replaces `--muted` inside boxes to stay readable on the stronger blue. Captions „Обща оценка“ / „Отделни неща (по желание)“ (the latter hidden by CSS while there are no rows).
- Buttons (owner, version 19; replaces the underlined `.link` style, which is gone): every action button is filled; everything that removes or deletes has `.danger` = 1px red frame (version 20; the red `--danger` since version 25 is the owner's choice per theme: #862626 light, #ad3545 dark (readability in dark is low, owner's choice), also the error texts), field background (also the dialog confirm buttons; give any new destructive button this class). Only choices (score numbers, chart chips and periods) and list rows (days, search hits) are light. `.date` is compacted under 400px so „понеделник“, the date and the filled „Смени“ fit one row (extra under 340px). `#saved` is the stripe blue (`--saved` = `--stripe-alt` in both themes; owner, version 31).
- Chart: an answer with only private things sets `private` on its group, so `exportOf` still hides a title it could reveal.

## Chart (step 6, `docs/chart.js`)
- `chartsOf(entries, questions)`: one chart per numeric question; grouped by id + type (rename keeps the chart), then merged by title + type. Two CURRENT questions merge only when their current titles are equal. A day may hold two numbers of one chart (rename after answering): both are drawn.
- `exportOf` is the ONLY place that decides what leaves in the picture/page: private points are dropped, a chart left empty disappears, and the title falls back to that of an exported point if the current one could reveal a private question. Charts with private numbers are marked „(с лични числа)“: `Ментор` must never send those to an AI.
- Same text, different type (version 31): `kindMark` adds „(оценка)“ / „(число)“ on screen and in exports. In `exportOf` it is computed only among charts that may leave, so a hidden private twin leaves no trace; pass all charts and choose with `only`.
- `layout()` returns plain shapes used by three outputs: `toSvg` (screen and web page) and `toPicture` (canvas -> PNG). The picture is drawn on canvas because the CSP blocks `blob:`/`data:` images. No inline styles in the SVG for the same reason.
- Nothing is stored; the screen opens on the current month with the private tick off (cleared on every change and save).
- Values above 1e300 cannot be drawn (`tooBig` says so under the chart).

## Questions (step 3а)
- List of `{id, title, type, private?}`; the order is the display order. Stored encrypted in `meta['questions']` as `{iv, data}` (AAD `diaryId:questions`); no DB version change. Missing = `DEFAULT_QUESTIONS`; unreadable = defaults plus a visible warning. `wipeDiary` („Започни отначало“) removes them too.
- `applyQuestions(entry, questions)` runs when TODAY's stored entry is opened (in memory; stored on the next edit): answered stay with their old title, unanswered are replaced, answered ones of removed questions go last. A replaced question inherits `private`. New entries for any date use the current questions; other stored days are never changed.
- `private: true` = „Винаги „Лично““ (owner, 2026-12-30): new answers start with the toggle on; a manual change is for that day only. Turning it on also marks today's stored answer and saves it at once (`makePrivate`), so „Изпращане“ sees it; turning it off removes nothing. `isEmpty(entry, questions)` ignores a toggle that comes from the question.
- Same id + changed title = renamed. The type cannot be changed (remove and add; owner approved).
- Titles are saved while typing through `questionSaver` (same `createSaver`). While the field is blank the previous title is kept and it is restored on blur. Text typed in „Нов въпрос“ is added automatically on leaving the screen and on locking (`onLeave`; a question already in the list, `isListed` = same title and type, is refused everywhere: on leaving, by „Добави въпроса“, on renaming (the previous title stays, like a blank one) and in a past day; same title with another type is allowed (owner, version 31); owner, 2026-12-30); „Добави въпроса“ is for adding several in a row.
- A new type needs: `newAnswer`, `isAnswered`, `TYPES`, a template `answer-<type>` and its branch in `answerSection`, a radio in the template `questions`.
- Things with scores (3б, 7): `items` holds only rows with text or a score (`isFilled`); `listRows` keeps the blank rows on screen only, so an emptied row disappears on the next opening. „Махни“ per row (owner, 2026-12-30) asks only if the row is filled (dialog `remove-row`). No limit on rows.

## Questions in a past day (step 3г)
- Past = `entry.date < today()` (also an unsaved „Пиша за вчера“ day). Only there: „Добави въпрос към този ден“ (current questions not in the day by title + type, or a new one-off) and „Махни въпроса“ under each answer (dialog `drop-answer` only if answered). The permanent list is never touched. `missingFrom` / `addQuestionTo` in `draft.js`; a one-off question has a random id that exists only in that entry.
- Saved through the normal `keep()`: an unsaved day with nothing answered is not stored. A stored day may have `answers: []` (then it is blank, not an entry).
- Typed one-off question is added on lock/leave (`onLeave`).

## Search (step 3д, `docs/search.js`)
- Field on „Всички дни“, hidden with no entries. Searches text answers and list item texts (also private ones); never titles, numbers or scores. NFC, case-insensitive regex, query is literal; words are matched as a phrase. No limit on matches or query length.
- Excerpt: `AROUND` = 5 words each side (owner), „…“ where cut; every occurrence gets its own.
- While searching the month list and „Изтрий всички записи“ are hidden. `searched` is kept until locking (like `openMonths`).
- Results are appended in ~30 ms slices (`round` cancels a stale run): with 5 years of invented entries one letter froze the page for 10 s when rendered at once. `.found li` uses `content-visibility: auto`.

## Full copy and restore (step 5, `docs/backup.js`)
- File: plain JSON `{app: 'dnevnik', format: 3, created, damaged, questions, entries}`, incl. private answers, never the lock. Raise `FORMAT` if the shape changes; a newer format is refused. `questions: null` = unreadable on the phone. `readBackup` throws `BackupError` for a foreign/broken file and counts invalid entries/questions.
- `compare(backup, phone)` -> `{missing, different, questions, untouched}`. Same day = same date; equal = same ANSWERED content (blank questions ignored). `planRestore` gives exactly what is written. Missing days always get a NEW id (the old id may be on another date in the phone); a replaced day keeps the phone's id. Nothing is ever removed from the entries.
- Questions are matched by id, then by title (same type). `questions: null` in the diff = the copy brings nothing new (extra questions only in the phone do not count). `untouched` (questions never changed) = the copy's order and versions win by default.
- `vault.restore`: everything sealed first, then ONE transaction. Refused while something is unsaved.
- The phone's file window hides the page, so the diary locks. `restoring = {file, choice, safety, atSafety}` survives the lock (no diary text in it); the file and the diary are read again on every screen. Unlocking continues the restore; any other screen cancels it (`show`).
- Before writing: a copy of the present state (skipped only for an empty diary with untouched questions). `state` = SHA-256 of entries + questions; if the diary changed since that copy, it is asked for again. `meta['copy']` is not set by a copy with 0 entries, and no file is made when `hasNothing` (no entries and the default questions, or none; version 31). The browser cannot tell whether a download was saved, hence „Файлът е запазен, продължи“.
- `meta['copy']` = sealed date of the last copy (not set by the safety copy or by a restore). `copyReminder`: quiet row on today's entry after `REMIND_AFTER` = 7 days (owner), hidden with no entries.

## Sending (step 4, `docs/send.js`)
- The button and screen title are „Изпрати или запази записи“ (owner, 2026-12-30; „Изпращане“ was unclear). „Изпращане“ elsewhere in these notes means this screen.
- `selectDays(entries, chosen)` is the ONLY place that decides what leaves the diary; the three makers (`FORMATS`: word, html, text) receive only its result. `chosen` = Set of answer objects ticked by the owner. Omitted private answers leave no trace (no title, no empty day; the file name and title come from the days in the file). Included ones get „(лично)“ after the title: `Ментор` must never send those to an AI.
- `showSend`: nothing is stored; ticks are cleared on period change, after every send/save and by locking. With ticks, dialog `send-private` shows the full text again before the file is given.
- `exposedIn`: old answers not marked private to a question that is now „Винаги „Лично““ do go into the file (old days are never changed, owner), so the screen warns.
- Web Share: Chromium shares only whitelisted extensions (`.txt`, `.html` yes, `.docx` no), hence `direct`. `navigator.share` needs the user's tap, so the file is built before it from data already read. The share window may hide the page and lock the diary; harmless. If sharing fails: message to use „Запази в телефона“.
- `.docx` is written by hand (stored zip + 5 XML parts); control characters are stripped because Word rejects the whole file. `.txt` starts with a BOM. No limits.

## Downloads can be dropped silently (owner's phone, 2026-12-30)
- Chrome „Automatic downloads“ blocked for the site: only the first download went through, `download()` cannot detect it. Hence `NOT_THERE` after every „Файлът е …“ (and in `restore-safety`) plus a guide paragraph. Keep the wording general, not tied to one phone's download popup.

## Screens (`docs/app.js`)
- Owner (2026-12-30, version 29): the toggle „Само за мен“ is now „Лично“ (it read as greed). UI texts only; the stored field is still `private`. Files made before say „(само за мен)“ / „(с числа „само за мен“)“, newer ones „(лично)“ / „(с лични числа)“: `Ментор` must treat BOTH as never-to-AI. The header „Настройки“ button is hidden on the settings screen itself.
- Sticky header (owner, 2026-12-30; `z-index: 1` since version 27: disabled buttons have `opacity` and were painted over it): `show()` moves the template's „Назад“ / „Всички дни“ button (`[data-action="back"|"days"]`) out of `main` into `header #nav` and hides the `h1` (`setNav`). `onAction` looks in `main`, then `nav`. Code that needs that button must query `nav`. Destructive buttons and the restore „Продължи“ stay in the page on purpose. `@media (max-width: 359px)` shrinks header buttons to keep one row.
- On-screen keyboard (owner's phone check of „Версия 6“): by default Android shrinks only the visual viewport, so the sticky header scrolled off screen. The viewport meta has `interactive-widget=resizes-content`. Desktop browsers ignore it, so only the phone can confirm it. Samsung Internet support not verified; fallback if it fails: offset the header with `visualViewport`.
- Each screen is a `<template>` in `index.html`; `show()` replaces the whole `<main>` and bumps `screen`, so late async results are dropped. `show(name, { session })`: „Настройки“ and „Заключи“ (header) are shown only when a session is passed. „Всички дни“ on today's entry uses the same button style (owner, 2026-12-30). „Назад“ (owner, 2026-12-30) is a filled button like the main ones (owner, 2026-12-30; `button.back`, same place on every screen incl. „Забравих“) with fixed targets: guide -> settings; forgot -> lock screen; questions and lock change -> settings; backup -> `backupBack` (the entry, when opened from its reminder row) or settings; settings -> `settingsBack` (last day or list; cleared by `show` when locked); a day other than today -> „Всички дни“ (same button as „Всички дни“ on today's entry); „Всички дни“ -> today. In `lock-form` it is outside the `<form>`, because `onSubmit` takes the form's first button. The phone's own Back is not handled. Leaving „Въпроси“ goes through `leave()`, which runs `onLeave` BEFORE the next screen reads the data; `showLocked` runs it too; `show` resets it. „Настройки“ (template `settings`) holds the buttons „Въпроси“, „Смяна на заключването“, „Ръководство“. On `visibilitychange` → hidden, every screen except first setup is replaced by the lock screen synchronously. `onSubmit` drops results of a screen that is no longer shown.
- Unfinished text survives the automatic lock (promised to the owner): it is saved while typing.
- Secret fields are `type="text"` + class `secret` (`-webkit-text-security`; falls back to `type=password`). With `type=password` the owner's phone browser offered to save the PIN despite `autocomplete="one-time-code"`. Verified on the phone (2026-12-29): no save prompt. Trade-off: the keyboard may learn a letter password.

## Accepted limitations
- A short PIN can be brute-forced offline if someone extracts the phone data (in `SPEC.md`). The secret answer is a second key (owner's decision, 2026-12-29).
- Android shows a preview of the open diary in the recent-apps list (confirmed by the owner). Mitigations: „Заключи“ button (reliable); `.veiled` on window `blur` (opacity 0; does NOT help on the owner's phone, checked 2026-12-29: the text is readable in the preview).

## Offline and updates
- `sw.js` precaches `FILES` and serves cache-first. Cache name `dnevnik-<hash of docs/ except sw.js>`.
- After ANY change in `docs/`: `npm run stamp`, and add new files to `FILES`. Tests fail otherwise.
- `release.js` holds the number shown in „Настройки“ („Версия N“). `npm run stamp` writes it: last committed number + 1, once per commit; it does nothing when `docs/` is unchanged. Tell the owner the number to expect before a phone check.
- No `skipWaiting`: a new version takes over after the app is fully closed and reopened.

## Shared origin (owner's other apps)
`<user>.github.io` is one origin for all of the owner's Pages apps: they share browser storage, and "clear site data" removes all of it. Cache, database and storage names must start with `dnevnik-`; delete only our own.

## Checks
`npm run check` = `node --test` + `eslint .`. The local hook `.git/hooks/pre-commit` runs it (not tracked by git). `test/vault.test.js` uses `fake-indexeddb` (dev only) and invented data.

## Data safety
`.gitignore` blocks `*.txt`, `*.csv`, `*.zip`, `*.json` (except package files), `dnevnik-*`, `*дневник*`, `backups/`, `exports/`. Exported files and backups are named „Дневник …“ (no dashes, dates YYYY.MM.DD via `dotted`, no time, so a second copy the same day gets the browser's „(1)“; „Backup“ in English by the owner's choice; 2026-12-30), covered by `*Дневник*`; older downloads are `dnevnik-*`. Restore never looks at the file name. Internal names (DB, cache) stay `dnevnik-`.

## Limits
PIN is digits only. Scores (big and per thing) are 1..10 (owner); `amount` has no limit (only drawing stops at 1e300). A question without text is not stored (owner approved). No limit on the number or length of questions. `ITERATIONS` = 1,000,000 (delay per attempt). No limit on attempts, lengths or entries.

## In-app guide
„Ръководство“ is its own screen (template `guide` in `index.html`), opened from „Настройки“.

Version 18 (owner): the text is grouped into native `<details class="topic">` sections (all closed on every opening, styled like the day rows). Put new guide text inside the matching section. The download paragraph has its own section and quotes the copy screen message in full (owner's wording): keep it in step with `app.js`.
