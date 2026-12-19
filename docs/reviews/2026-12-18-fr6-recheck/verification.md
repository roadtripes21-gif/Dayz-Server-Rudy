# FR6 Codex DEEP review - my verification (18 Dec 2026)

Reviewed commit: 5422d0556f3a3c6ca396a3c7fa9384cfe78ecf33. Verdict from Codex: BLOCKED (5 blockers, 10 should-fix, 3 notes).

How I checked: I read the cited code in the pushed commit and followed each reproduction step through it. I changed no source, ran no repairs and did not re-run Codex's probe tests (the owner said the FR6 budget is spent). Nothing is downgraded: classifications below are Codex's, and where I give a view it is a recommendation for the owner to decide.

Result: every finding is confirmed by reading the code. None is a false alarm.

| ID | Codex class | Confirmed in code | Where | My recommendation |
|----|-------------|-------------------|-------|-------------------|
| X-64 | BLOCKER | Yes. The first `git restore` runs over whole managed roots (rollback.ts ~107-110); the clean check happens before the `beforeStart` hook and the plan, so a file written in that gap is overwritten; `restoreVerified` then compares to the chosen point, so it reports true. | rollback.ts | Keep BLOCKER. Restore only the planned files, one by one, each only while it still holds its expected starting bytes (the put-back code already does this for failures). |
| X-65 | BLOCKER | Yes. `reconcileIndex` reads the index once, decides, then `update-index --cacheinfo` writes later; nothing protects the gap (commit.ts 66-100). | commit.ts | Keep BLOCKER. Do the compare and the write under the index lock (or write the new index file and swap it only if the owner's index is unchanged), or stop reconciling and leave the old entries. |
| X-66 | BLOCKER | Yes. Both failure paths `rm` the ledger file by pathname (batch.ts ~209, rollback.ts ~280). | batch.ts, rollback.ts | Keep BLOCKER. Delete only if the file still holds the exact bytes Studio wrote; otherwise keep it and report. |
| X-67 | BLOCKER | Yes. `sweepStale` removes any `.git/studio-index-*` older than 10 minutes, whatever it is. I wrote it. | commit.ts 34-41 | Keep BLOCKER. Only delete files matching the exact generated name (`studio-index-<pid>-<hex>`) that Studio recorded; or drop the sweep and keep the private index in a Studio-owned folder. |
| X-68 | BLOCKER | Yes. Undo checks HEAD, then runs `reset --soft` with no expected old value (batch.ts 103-108, rollback.ts ~270). | batch.ts, rollback.ts | Keep BLOCKER. Use `update-ref HEAD <preHead> <made>` (compare-and-swap) with the branch name; refuse if it moved. |
| X-69 | SHOULD FIX | Yes. `healIndex` trusts the commit subject and parent only. | commit.ts 108-119 | Keep SHOULD FIX, but I would rate it close to blocker for an owner who stages by hand. Heal only when a small note written by Studio says the reconcile did not finish. Never in preview. |
| X-70 | SHOULD FIX | Yes. Heal runs before Fix and Fix assumes the original index. | commit.ts, fix.ts | Fixed together with X-69 (no heal in preview or before Fix). |
| X-71 | SHOULD FIX | Yes, as three cases: `git status` can refresh the real index (git.ts 106); `undoOwnCommit` reconciles on a failure path; the disk-drift case leaves the owner's index already updated. | git.ts, batch.ts | Decision for Ed: say plainly what the guarantee is ("Studio never changes what is staged") instead of "byte-identical". Run observation Git commands with `GIT_OPTIONAL_LOCKS=0`. |
| X-72 | SHOULD FIX | Yes. The final rollback check skips the ledger file. | rollback.ts | Add an on-disk check of the R- ledger file. |
| X-73 | SHOULD FIX | Yes. Cleanup deletes tags by name (recovery.ts ~139-143, `finishCleanup`). | recovery.ts | Delete a tag only if Studio made it (remember it) and it still points where Studio put it. |
| X-74 | SHOULD FIX | Yes. `withRecovery` adds the Fix promise when the record is built; `store.saveFailure` can still throw afterwards and the service swallows it (service.ts ~422). | failure.ts, service.ts | Add the promise only after the save works; otherwise use the "not available" sentence. |
| X-75 | SHOULD FIX | Yes. `currentStatus` maps `applying` to `stale`; the panel says "files changed" and offers Make it again. | service.ts 59-60, ProposalsScreen.tsx | Return a separate status ("save not confirmed") with the right words and no remake button. |
| X-76 | SHOULD FIX | Yes. The matrix uses `server-copy/extra`, `zz/draft` and `B-0002.json`, so it never collides with the path being written; the rollback "no commit left" assertion compares HEAD with itself; `mine !== undefined` is always true. | fr5-fixes.test.ts 76-111 | Rewrite the matrix with real collisions and a real "injection ran" flag. |
| X-77 | SHOULD FIX | Yes, by reading: the new error text starts "Git history moved" for any `update-ref` failure, including a lock, while two tests still expect `/git commit/`. I wrote this and did not run those two tests after the change. | commit.ts 44-50, failure-guards, long-batch | Separate "branch moved" from "could not write". Fix the two tests properly. |
| X-78 | SHOULD FIX | Yes. `reconcileQuietly` returns true for any non-null result and the callers ignore the answer. | commit.ts 94-105 | Return what was left and show a warning when something stayed staged. |
| X-79 | NOTE | Yes (X-61 still open). | c2-speed.test.ts | Add the missing assertions. |
| X-80 | NOTE | Yes. The sparse, skip-worktree and assume-unchanged refusals (git.ts) still print commands; some comments are out of date. | git.ts, fix.ts, recovery.ts, service.ts | Ed to decide the exception (these refuse before anything changes). Fix the comments. |
| X-81 | NOTE | Yes, by reading: path comparisons are case-sensitive. Not testable here (needs Windows). | commit.ts | Windows check by Ed; on any case-only difference, leave the entry alone. |

Other points in the review I did not dispute: the two History tests that fail in Codex's sandbox (no repository there) are not shown to be FR6 regressions; 2976 tests, 10 mutations and 66 click-through checks are my own results and Codex did not reproduce them.

X-77 check run (tests only, no source change): `npx vitest run failure-guards long-batch` passes here (23 of 23). Codex saw both fail with a lock on the branch file. The likely difference is how Git reacts to a held `refs/heads/main.lock` (Git version or platform), which is itself a sign the tests depended on Git's exact behaviour. The wording problem is real either way (a lock failure is described as "Git history moved"), so I keep X-77 as Codex rated it.

## After FR7 (18 Dec 2026)
Fixed in FR7 (commit named in docs/reports/2026-12-18-step-fr7.md): X-64, X-69, X-70, X-71 (contract restated), X-72, X-73, X-74, X-75, X-76, X-77, X-78. Partly: X-68 (undo names the commit). Notes by Ed's decision: X-65, X-66, X-67 (and the rest of X-68); see residual-notes.md. Still open notes: X-79, X-80, X-81.
