# Дневник: status

Last updated: 2026-12-30.

## Where we are
- `SPEC.md` APPROVED by the owner on 2026-12-29, incl. the 5-step plan and the points Claude added (per-answer „Само за мен“ toggle, password/PIN on every opening, fixed questions in v1, public code with no data, real entries only after step 5). Do not re-ask.
- Step 1 (base) built and checked on the computer: empty diary, icons, offline, `npm run check`, git (`main`), pre-commit hook. Committed with the owner's „да“. Uploaded to GitHub; Pages is on (https://pavelv790.github.io/dnevnik/). Phone check (icon, airplane mode) confirmed by the owner.
- Step 2 (lock and encrypted storage) built, checked on the computer and committed with the owner's „да“. Owner's decisions are in `SPEC.md`, section „Решено при стъпка 2“. Do not re-ask. Phone check done by the owner on 2026-12-29: locks on leaving and on screen off (OK); unlocks offline, no noticeable delay difference (OK); FAIL: browser offers to save the PIN (fix in step 3); recent-apps preview shows the open diary (owner's decision pending).

- Step 3 (evening entry) built and checked on the computer (375px), owner's decisions in `SPEC.md`, „Решено при стъпка 3“. Do not re-ask. Committed with the owner's „да“ (a30e00c), uploaded, live. Phone check done by the owner on 2026-12-29: no PIN save prompt, dictation, date picker, text kept after lock (all OK); recent-apps preview: text readable without „Заключи“, only the lock screen after „Заключи“.

- Step 3а (editable questions) built and checked on the computer (375px, including entries created with the step 3 version). Committed with the owner's „да“ (commit 8733be0), uploaded, live. Phone check in progress: old test entries open; rename, add, move and remove a question.
- 2026-12-30: phone check of dfe143b by the owner: all OK. Asked for two changes, built and checked on the computer, committed with the owner's „да“; waiting for upload: filled „‹ Назад“ / „Всички дни“ buttons; in the list with scores „Нещо N“ replaced by „Оценка“ above the numbers. After commit: ask about the search (yes/no), then 3в.

## Next
- 2026-12-30: phone check of 83ea1a0 by the owner: all OK.
- Search APPROVED (owner, 2026-12-30): step 3д, after 3г, before step 4; all decisions in `SPEC.md`, „Търсачка“. Do not re-ask. Only open detail: how much text around a match (show the owner an example in 3д).
- Step 3в („Изтрий всички записи“) built and checked on the computer (375px). Committed with the owner's „да“ on 2026-12-30 (commit "Delete all entries"). Uploaded. Phone check by the owner 2026-12-30: button, count and cancel OK; the actual deletion NOT tried on the phone (he has entries there he wants to KEEP; never ask him to delete them).
0. Whole-app review done 2026-12-30 (no code changed), ideas given; owner APPROVED all of them and the new order (`SPEC.md`, „Подобрения след прегледа“ and section 6): 3е -> 5 -> 3г -> 3д -> 4 -> 6. Do not re-ask. 3е DONE and checked on the computer (375 and 320 px, offline): warning in the header, persist on unlock, months, „Версия 1“, „Винаги „Само за мен““ per question, „Пиша за вчера“. Committed with the owner's „да“ on 2026-12-30. Uploaded; phone check by the owner 2026-12-30: „Версия 1“, entries and per-question toggle OK; „Пиша за вчера“ not checkable that day (he had an entry for yesterday). Do not ask the owner to delete entries on the phone. The weaknesses it fixed: (a) `navigator.storage.persist()` is asked only when the lock is created/changed, never on unlock, so a refusal is never retried; (b) `NOT_SAVED` / „Запазено.“ are below the answers, off-screen while typing in the first question (375x812); (c) unlocking after midnight opens the new day; (d) „Само за мен“ starts off every day. Loading 1825 entries takes ~55 ms on the computer: no speed work needed.
- 2026-12-30: two changes asked after that check: „Назад“ without the arrow; months in „Всички дни“ are buttons, collapsed until tapped. Built, checked on the computer (375 and 320 px), committed with the owner's „да“. Waiting: upload by the owner, phone check (expect „Версия 2“).
1. Step 5 (full copy and restore) committed with the owner's „да“ on 2026-12-30, waiting for upload. Damaged entries: delete button under the message (owner chose it over automatic deletion), with steps what to do when there are many; committed with the owner's „да“ on 2026-12-30; „Версия 4“. Built and checked on the computer (375 and 320 px, invented data): copy, restore into a full and an empty diary, broken file, damaged entry, cancel, interrupted write, lock in the middle. All decisions in `SPEC.md`, „Пълно копие и възстановяване“. Do not re-ask. NOT checked: a real download and the real file window on the phone. Phone check waiting (no deleting): „Назад“ without the arrow; months open on tap; make a copy and find the file on the phone and on the computer; restore the same file -> „Всичко от копието вече е в дневника“; „Версия 4“.
2. Step 3г: done (see below).
3. Step 3д (search, Sonnet).
4. Step 4: done (see below).
5. Step 6: done (see below).

## Decided 2026-12-30 (after the phone check of „Версия 4“, all OK incl. copy, restore, file on the computer)
- Rename „Пълно копие“ -> „Копие и възстановяване“ and step 3г: DONE, checked on the computer (375 and 320 px, invented data), „Версия 5“. Committed with the owner's „да“ on 2026-12-30. Waiting: upload by the owner, phone check (in a past day add from own questions / a new one, „Махни въпроса“ empty and answered; do not ask him to delete real entries: use a test question).
- Step 4 offers „За четене (Word)“ (.docx) and „Обикновен текст“; periods and private-answer rule apply to both. Details in `SPEC.md`. Order unchanged: 3г, 3д, 4, 6. Step 4 goes in a new conversation with Opus.

## Sticky „Назад“ / „Всички дни“ (owner, 2026-12-30)
- Phone check of „Версия 5“ by the owner: all OK. He then asked for stuck buttons: DONE in the top header (`SPEC.md`, „Залепени бутони“), checked on the computer (375 and 320 px, invented data), „Версия 6“. Committed with the owner's „да“ on 2026-12-30. Waiting: upload by the owner, phone check of „Версия 6“ (stuck buttons while scrolling, also with the keyboard open).

- Phone check of „Версия 6“ (2026-12-30): all OK except the stuck buttons scroll away when the keyboard is open. Fixed with `interactive-widget=resizes-content`, „Версия 7“; committed with the owner's „да“; waiting: upload by the owner (VS Code), phone check (tap a field, scroll).
- `.git/ORIG_HEAD` was zero-filled and broke VS Code sync; renamed to `ORIG_HEAD.broken` (2026-12-30).

## Search, step 3д (2026-12-30)
- Phone check of „Версия 7“ by the owner: stuck buttons stay with the keyboard open (OK).
- Step 3д DONE: excerpt = about 5 words each side (owner). Checked on the computer (375 and 320 px, offline, 5 years of invented entries), „Версия 8“. Claude's own choices are listed in `SPEC.md`, „Търсачка“. Committed with the owner's „да“, uploaded. Phone check by the owner 2026-12-30: all OK.

## Sending, step 4 (2026-12-30)
- DONE, „Версия 9“, decisions in `SPEC.md`, „Изпращане (30.12.2026)“. Do not re-ask. Checked on the computer with invented data (375 and 320 px, offline; copy and restore re-checked, their code was touched). NOT checked: the real share window, Viber/email, a real download on the phone, opening the .docx in real Word (no Word on the computer; valid zip/XML and opens with python-docx).
- Committed with the owner's approval. Waiting: upload by the owner, phone check (send „Обикновен текст“ and „уеб страница“ to himself; save a Word file and open it on the phone and the computer; a private answer is absent by default). No deleting of real entries.

- Phone check of „Версия 9“ by the owner 2026-12-30: all works; only the title „Изпращане“ was unclear. Renamed to „Изпрати или запази записи“ (his choice), checked on the computer (375 and 320 px), „Версия 10“.

## Step 6 (2026-12-30), the last step of the plan
- „Версия 10“ confirmed on the phone by the owner 2026-12-30.
- DONE, „Версия 11“: one-line date row, „Произволно число“ (copy file is now `format: 2`), „Графика“, picture and all-charts file. Decisions and Claude's own choices are in `SPEC.md`, „Удобства, произволно число и графика“. Do not re-ask. Screen-awake is dropped.
- Checked on the computer with invented data (375 and 320 px, light and dark, offline; copy, restore and sending re-checked with the new type). NOT checked: the phone (calendar, number keyboard, real downloads).
- Waiting: upload by the owner (VS Code), phone check of „Версия 11“: calendar opens from the date and „Смени“; number keyboard, comma and „+/−“; chart; picture and file in „Изтегляния“; a new full copy (old versions of the app cannot read it). No deleting of real entries.

## Step 7 (2026-12-30), „Версия 12“: DONE, committed with the owner's „да“; waiting: upload by the owner, phone check
- Owner approved: merge „Число от 1 до 10“ + „Списък с оценки“ into one type „Оценка (може и на няколко неща)“; examples under the three type names; each question in its own box. Full text: `SPEC.md`, „Един вид за оценките и отделни кутии“. Do not re-ask.
- Owner (2026-12-30, after the first build): scores must look and work the same in ALL days, old ones too. DONE: old answers are converted when read.
- Saved sign „Запазено ✓“ under the header buttons (owner chose the header): DONE, checked on the computer (375 and 320 px, also with a failed write). Phone check: visible with the keyboard open.
- Copy file is now `format: 3`. Checked on the computer with invented old-type data (375 and 320 px, light and dark, offline): old days, today converted, one-off question, chart, search, text file, new copy, restore from an old-format copy. Claude's own choices are in `SPEC.md`.
- NOT checked: the phone. Phone check of „Версия 12“: his own questions became „Оценка“, old days open with their answers, add a thing with a score, boxes, chart continues, a new full copy. No deleting of real entries.
- Phone check of „Версия 12“ in progress (2026-12-30; upload confirmed with git). Confirmed by the owner: 1) „Версия 12“ shown in „Настройки“; 2) old day opens as expected (boxes, answers, score buttons, add-a-thing). Asked after point 2 (being discussed, no code yet): a) is the old-record note still needed; b) boxes alternating between two slightly different backgrounds; c) higher-contrast background for „Запазено ✓“. Decided by the owner: a) REMOVE the old-record note (not built yet); b) dark theme: blue-grey alternate box (#1c2b37 / edge #415a6e); light theme DECIDED „Сиво и синьо“: page #f5f6f7, box #e9ebed / edge #cbd0d5, alternate #dfe9f0 / #b0c4d4 (no beige anywhere); c) DECIDED green (light #2e6b3f + white text, dark #9fd6a8 + #10200f). All 3 decided, NOT built; owner: build AFTER phone points 3–8. Point 3 (score with added thing) CONFIRMED. Raised after it (under discussion, no code): d) no „Махни въпроса“ in today's entry (by design of 3г: past days only) — should there be?; e) big score vs things' scores unclear to a newcomer. d) DECIDED: stays as it is (no „Махни въпроса“ for today). e) DECIDED: short captions „Обща оценка“ above the big score, „Отделни неща (по желание)“ above the things (only when there are any), button „+ Добави отделно нещо с оценка“; not built (after points 3–8, update the guide too). Point 4 („Запазено ✓“ with keyboard) CONFIRMED. Point 5 (calendar from the date and „Смени“) CONFIRMED. Point 6 (number keyboard, comma, „+/−“) CONFIRMED. Point 7 (chart, picture, all-charts file open from downloads) CONFIRMED. Point 8 (new full copy; restoring the same file says all is already in the diary) CONFIRMED: phone check of „Версия 12“ and of „Версия 11“ items (calendar, number keyboard, chart picture/file) is complete. f) asked: why „Възстанови от копие“ looks different from other buttons. Not yet confirmed: score with an added thing, „Запазено ✓“ with keyboard, calendar, number keyboard, chart and its files, new full copy.
- The „Версия 11“ items were confirmed later, during the „Версия 12“ phone check above (points 5-8, 2026-12-30).
- „Версия 13“ BUILT (visual only: a, b, c, e, f above; owner also asked for ALL action buttons filled, choice buttons stay light). `npm run check` OK (74 tests), checked in the browser with invented data (375 px light and dark, 320 px light). NOT checked: the phone, the downloaded chart picture/page with the new paper colour. Committed with the owner's „да“; waiting: upload by the owner (VS Code), phone check of „Версия 13".
- Phone check of „Версия 13“ (2026-12-30): point 1 (version number) CONFIRMED. Point 2: box difference too weak in both themes; owner chose variant „В“ (stronger blue + coloured left stripe), built as „Версия 14“, committed with the owner's „да“; waiting: upload by the owner. Then on the phone: „Версия 14“, points 2-6 (boxes incl. dark theme, „Запазено ✓“, score captions, buttons, saved chart picture), one at a time; record only what he confirms.
- Phone check of „Версия 14“: upload confirmed with git. Point 1 (version number „Версия 14“) CONFIRMED by the owner. Point 2: clearly different, but the colours clashed; owner chose variant „А“ (two blue tints), built as „Версия 15“, committed with the owner's approval; waiting: upload by the owner, phone check of the boxes (light and dark), then points 3-6.
- Phone check of „Версия 15“ (2026-12-30; upload confirmed with git). Confirmed by the owner: 1) „Версия 15“ shown in „Настройки“; 2) alternating boxes, light and dark theme; 3) „Запазено ✓“ with the keyboard open; 4) score captions („Обща оценка“, „Отделни неща (по желание)“, the add button); 5) buttons; 6) saved chart picture (light paper, readable). The phone check of „Версия 13“-„Версия 15“ is COMPLETE; nothing is waiting from the owner.

## File names (owner, 2026-12-30), „Версия 16“
- DONE: downloaded files have new names, no dashes, no time, dates YYYY.MM.DD (`SPEC.md`, „Имена на свалените файлове“). `npm run check` OK, names checked in the browser. NOT checked: a real download on the phone, the share window with a Cyrillic name. Committed with the owner's „да“. Waiting: upload by the owner, phone check (make a copy and save one picture, look at the names in „Изтегляния“).

## Phone check of „Версия 16“ (2026-12-30), COMPLETE
- Confirmed later: 4) names of the saved .docx and .html; 5) name of the copy before restore (restore NOT finished). A test question „Проба“ was added and removed for point 5, so the newest ordinary copy made then still contains it.
- Confirmed by the owner (browser on the phone: Brave): 1) „Версия 16“ shown; 2) new copy name; 3) picture and all-charts file names (the all-charts file did not download on the first tries, later did); 4, part) „Изпрати“ of the web page works with the right name.
- SOLVED on the phone (owner confirmed), no code changed: further downloads were silently dropped (screen still said „Файлът е …“) because Chrome had the site under „Блокирани“ in „Автоматични изтегляния“; after „Разрешаване“ Word and web page both save. The diary runs in Chrome (installed from it), although Brave is his main browser. To raise after point 5: should the guide / screen tell how to fix this (the app cannot detect a blocked download; it affects copies too).
- Owner chose (2026-12-30): guide paragraph + short line on screen, general wording (`SPEC.md`, „Спряно сваляне“), „Версия 17“. Committed with the owner's „да“. Waiting: upload by the owner, phone check of „Версия 17“ (the line under „Файлът е …“, the guide paragraph).
- Still open (separate topic, owner's choice): the buttons without background.
- Owner's style wish: menu steps written with arrows (Chrome → ⋮ → Настройки), not commas.

## Next
- The approved plan (incl. step 7) is finished. Later ideas (not planned, `SPEC.md` section 3): short weekly review, link with `Ментор`.

## Facts to remember
- Phone: Samsung. Bulgarian dictation via Google voice typing works only online.
- Never ask for real entries, passwords or PINs in chat. Test with invented data only.
- Do not change anything in the `Ментор` folder.
