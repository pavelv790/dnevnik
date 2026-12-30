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
- Owner's phone check of 6f69c40 + f6fcc44 (2026-12-30): everything works.
- Built and checked on the computer (375px), committed with the owner's „да“ on 2026-12-30 (commit "List with scores"); waiting: upload by the owner, phone check: „‹ Назад“ as a real button on all screens, guide as its own screen (both asked by the owner), step 3б (list with scores), a „Махни“ button per list row with confirm, „Всички дни“ as a button (both asked 2026-12-30).
- Open: owner asked whether to add a keyword search that finds the days (opinion given: worth it, on-device only; proposed as a separate step after 3в, before step 4). Not approved, not in `SPEC.md` yet.
1. Step 3в (delete all, Sonnet), approved: `SPEC.md`, „Решено за въпросите и изтриването“ and „Предложено от Claude и одобрено от теб“; do not re-ask.
2. Step 3г (add/remove questions in a past day, Sonnet), after 3в, before step 4. APPROVED: `SPEC.md`, „Въпроси в минал ден“.
3. Step 4: sending a period as a text file (Opus).

Next conversation: ask about the phone check of this commit, then about the search (yes/no), then build 3в.

## Facts to remember
- Phone: Samsung. Bulgarian dictation via Google voice typing works only online.
- Never ask for real entries, passwords or PINs in chat. Test with invented data only.
- Do not change anything in the `Ментор` folder.
