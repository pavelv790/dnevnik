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
- Step 3в („Изтрий всички записи“) built and checked on the computer (375px). Committed with the owner's „да“ on 2026-12-30 (commit "Delete all entries"). Waiting: upload by the owner, phone check.
0. Owner asked (2026-12-30): review the whole app and suggest practical additions / optimisations. Ideas only, no code; in a new conversation (Opus), before 3г.
1. Step 3г (add/remove questions in a past day, Sonnet). APPROVED: `SPEC.md`, „Въпроси в минал ден“.
2. Step 3д (search, Sonnet).
3. Step 4: sending a period as a text file (Opus).

## Facts to remember
- Phone: Samsung. Bulgarian dictation via Google voice typing works only online.
- Never ask for real entries, passwords or PINs in chat. Test with invented data only.
- Do not change anything in the `Ментор` folder.
