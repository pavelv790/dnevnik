# Дневник: status

Last updated: 2026-12-29.

## Where we are
- `SPEC.md` APPROVED by the owner on 2026-12-29, incl. the 5-step plan and the points Claude added (per-answer „Само за мен“ toggle, password/PIN on every opening, fixed questions in v1, public code with no data, real entries only after step 5). Do not re-ask.
- Step 1 (base) built and checked on the computer: empty diary, icons, offline, `npm run check`, git (`main`), pre-commit hook. Committed with the owner's „да“. Uploaded to GitHub; Pages is on (https://pavelv790.github.io/dnevnik/). Phone check (icon, airplane mode) confirmed by the owner.
- Step 2 (lock and encrypted storage) built, checked on the computer and committed with the owner's „да“. Owner's decisions are in `SPEC.md`, section „Решено при стъпка 2“. Do not re-ask. Phone check done by the owner on 2026-12-29: locks on leaving and on screen off (OK); unlocks offline, no noticeable delay difference (OK); FAIL: browser offers to save the PIN (fix in step 3); recent-apps preview shows the open diary (owner's decision pending).

- Step 3 (evening entry) built and checked on the computer (375px), owner's decisions in `SPEC.md`, „Решено при стъпка 3“. Do not re-ask. Committed with the owner's „да“ (a30e00c), uploaded, live. Phone check done by the owner on 2026-12-29: no PIN save prompt, dictation, date picker, text kept after lock (all OK); recent-apps preview: text readable without „Заключи“, only the lock screen after „Заключи“.

- Step 3а (editable questions) built and checked on the computer (375px, including entries created with the step 3 version). Committed with the owner's „да“ (commit 8733be0), uploaded, live. Phone check in progress: old test entries open; rename, add, move and remove a question.

## Next
1. Owner's phone report on 3а (2026-12-29): questions „do not always appear“, one „vanished“ without „Махни“, „Запис за днес“ „does not always work“. Findings (1300+ random UI actions: storage is correct): (a) REPRODUCED: text typed in „Нов въпрос“ is silently lost when leaving the screen without „Добави въпроса“; (b) REPRODUCED: after unlocking, the last open OLD day is reopened, so new questions seem missing. „Запис за днес“ itself always opened today's entry. Fixes for (a), (b) and the new „Настройки“ screen: approved by the owner („Решено след проверката на стъпка 3а“ in `SPEC.md`), built, checked on the computer and committed with the owner's „да“ (a8e7f24). Waiting: upload by the owner, phone check (also: does „Запис за днес“ ever fail on the phone; not reproduced on the computer), then 3б.
   Follow-up of 2026-12-30 (typed question is added by itself, „Към днешния ден“, guide as a button): built, checked on the computer and committed with the owner's „да“ (6f69c40); not uploaded yet.
   „‹ Назад“ button inside the app: approved by the owner on 2026-12-30 (instead of handling the phone's own Back, which probably still leaves the app): built, checked on the computer and committed with the owner's „да“ (commit "Back button"). Waiting: upload by the owner (6f69c40 and this one), phone check, then 3б.
2. Step 3б (list with scores, Sonnet), then 3в (delete all, Sonnet), both BEFORE step 4. Both steps and all decisions are APPROVED: `SPEC.md`, „Решено за въпросите и изтриването“ and „Предложено от Claude и одобрено от теб“; do not re-ask.
3. Step 4: sending a period as a text file (Opus).

## Facts to remember
- Phone: Samsung. Bulgarian dictation via Google voice typing works only online.
- Never ask for real entries, passwords or PINs in chat. Test with invented data only.
- Do not change anything in the `Ментор` folder.
