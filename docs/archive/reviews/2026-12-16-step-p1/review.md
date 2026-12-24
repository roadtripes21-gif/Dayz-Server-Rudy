# Review of step P1 (docs and process clean-up), LIGHT tier, 16 Dec 2026

Branch `claude/step-p1-docs-process` at e4363b0 (PR 75), against main 0384aaa. Reviewer: Claude (cloud session). Not a Codex review (light tier). Read-only: nothing on the branch was changed.

## Verdict
Accept-ready, with three small notes. CI is green on Ubuntu and Windows. Every P1 item landed; no rule was weakened; nothing outside the allowed files changed except the two files the preflight and report skills create.

## Checked
- Tests: `npm ci`, `npx tsc --noEmit -p .` clean. `npx vitest run`: first run after `npm ci` gave 1 failed, 2255 passed, 2 skipped (I did not capture which test); two reruns gave 71 files passed, 1 skipped, 2256 passed, 0 failed, 2 skipped (builder: 2256 passed, same). Passed count rose by 3 (the new reminder tests); none removed. The one-off failure is recorded as F-192.
- Diff (21 files): allowed files only, plus `docs/records/step-baselines/step-p1.md` (written by /step-preflight, fine) and the report. Nothing under `packages/*/src`, `server-copy/`, the facts database or the charter. `.claude/settings.json`: only the two plugin switches changed (superpowers false, claude-code-setup false); playwright stays true, apify false.
- Decisions of 16 Dec: one read order and D-031 range in CLAUDE.md (yes); two approved subagents named (yes, wording slip F-190); builders stop editing status pages (standing rules, template and skill all say so; yes); one-page current-state (31 lines, facts match plan.md and the decisions file); milestone-plan frozen notice (yes); three builder-rule lines (yes); review text merged to one source (routine has the table, Codex instructions, Codex as fresh second reviewer; I spot-checked "never run npm run facts", four-backtick block, git fetch/exact commit, live server and Steam folder, Windows green: all present once); stale records: A-01 wording corrected, V-003 duplicate renumbered, findings archive 144 + 45 = 189 rows.
- SessionStart reminder: three new tests, failed first (builder's output shown), pass now; reads fail open as before.
- Charter cross-check: no charter rule or approved decision changed. The read-order change (full charter only when a task touches a rule or decision) is the owner's decision of 16 Dec 2026 and CLAUDE.md still says the charter applies in full and wins. GR-007 (no unauthorised step) and GR-046 untouched.
- F-015 re-run by me on this branch with a scratch test (deleted): `POST /api/types/min-preview` with body `null` returns 500 "Something went wrong inside Studio". The builder is right and the deep review (E8) and F-187 were wrong.

## Findings
- **F-190 (note):** CLAUDE.md says builders may start "the approved ones in the next section" but the Approved subagents section comes before it. Say "the section above". Fix in P2.
- **F-191 (note):** F-015 stays open (500 on a `null` body). F-187 said it was closed by P1; corrected in the log. Fix in C4 with F-176 to F-178.
- **F-192 (note):** one unidentified failure in the first vitest run after a fresh `npm ci` (same family as F-139/F-156, timing). Not reproduced in two reruns. Watch in P2's baseline check.
- Deviation 1 (the Superpowers permission deny): the deny is correct but `guard-hooks.test.ts` pins the top-level keys of `settings.json`. Handled in P2 (one-line test change plus the deny; the owner's earlier decision to block that skill covers it).
- Deviation 3 (V-003 and V-004): renumbering is right; deleting a row would lose a deferred check.

## Not checked
- Windows PC not tried. CI for e4363b0: Ubuntu, Windows, records and gitleaks all green (Windows finished green after I wrote the first draft).
- windows-premortem not run: P1 changes one small reminder script that only reads one file; the Windows CI job covers it.
- Codex was not used (light tier).
