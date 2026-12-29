# Дневник: status

Last updated: 2026-12-29.

## Where we are
- `SPEC.md` APPROVED by the owner on 2026-12-29, incl. the 5-step plan and the points Claude added (per-answer „Само за мен“ toggle, password/PIN on every opening, fixed questions in v1, public code with no data, real entries only after step 5). Do not re-ask.
- Step 1 (base) built and checked on the computer: empty diary, icons, offline, `npm run check`, git (`main`), pre-commit hook. Committed with the owner's „да“. Uploaded to GitHub; Pages is on (https://pavelv790.github.io/dnevnik/). Phone check (icon, airplane mode) confirmed by the owner.
- Step 2 (lock and encrypted storage) built, checked on the computer and committed with the owner's „да“. Owner's decisions are in `SPEC.md`, section „Решено при стъпка 2“. Do not re-ask. Phone check done by the owner on 2026-12-29: locks on leaving and on screen off (OK); unlocks offline, no noticeable delay difference (OK); FAIL: browser offers to save the PIN (fix in step 3); recent-apps preview shows the open diary (owner's decision pending).

- Step 3 (evening entry) built and checked on the computer (375px), owner's decisions in `SPEC.md`, „Решено при стъпка 3“. Do not re-ask. Committed with the owner's „да“; not uploaded yet. Phone check pending after upload: PIN save prompt gone; recent-apps preview (with and without „Заключи“); dictation; date picker.

## Next
1. Phone check of step 3 (after upload).
2. Plan the owner's new wishes (asked 2026-12-29, wanted, NOT designed yet, no code before planning): (a) change the questions; (b) delete ALL entries at once. Skipping any question already works. Then agree their place relative to step 4 (Claude suggested before it: the question set changes the saved entry shape and the sent file).
3. Step 4: sending a period as a text file (Opus).

## Facts to remember
- Phone: Samsung. Bulgarian dictation via Google voice typing works only online.
- Never ask for real entries, passwords or PINs in chat. Test with invented data only.
- Do not change anything in the `Ментор` folder.
