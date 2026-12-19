# Step C1b (fix round for C1): build prompt

Written 16 Dec 2026. Standing order: run /clear before pasting; the builder writes its report to the branch. Works on the existing C1 branch (PR 83); no new branch or pull request.

```
STEP C1b only (fix round for step C1: F-202 to F-209). The owner authorised exactly this and nothing else (date in docs/records/step-c1b-authorisation.md; if it says "awaiting", STOP).
Read first: docs/records/current-state.md, CLAUDE.md (Non-negotiables), docs/records/builder-standing-rules.md, docs/reviews/2026-12-16-step-c1/review.md and codex-review.md (findings X-1 to X-9 and the appendices with the reproduction scripts), claude-pass.md, rows F-202 to F-209 of docs/records/findings-log.md, the charter rows GR-044, GR-049, GR-079, GR-093, GR-097, GR-098, D-019. Then packages/service/src/batch/{batch,rollback,ledger,verify,git}.ts and packages/service/test/rollback-failure.test.ts, failure-guards.test.ts, api-real.test.ts.
BRANCH: the existing branch claude/step-c1-rollback-failure-paths (git fetch origin; git checkout it). Add commits and push it. No new branch or pull request, never push to main, never merge. Report: docs/reports/2026-12-16-step-c1b.md on that branch.
Only these may change: packages/service/src/batch/*, packages/service/src/api/service.ts (only the input check for item 7 and nothing else), packages/service/test/, docs/records/*.md the items name. Not packages/ui or core, the charter, server-copy/, the facts database. If more is needed, STOP and report. Never run npm run facts.

WHAT TO DO (tests first; commit the failing tests on their own; show failing output; one reproduction per finding taken from the Codex appendices)
1. F-202 (X-1): after staging, rollback must verify that the exact managed tree in the index equals the target's tree (git write-tree / ls-tree compare, or equivalent) and that the commit contains only the managed changes plus the ledger record; anything else is a failure that is cleaned up and never reported as verified. `restoreVerified` must compare the new commit's managed tree with the chosen target, not the snapshot with itself. Test with the afterStage hook that stages a changed types file and one that stages an unrelated file.
2. F-203 (X-2) and F-205 (X-4): make both cleanup functions (rollback and apply) one clear sequence that inspects every step's result. Order: unstage and remove the ledger record first wherever the files are not yet restored only if that cannot lose the recovery point; the "before" tag stays until recovery is verified. If any cleanup step fails, the error says exactly which state is left (files, staged ledger, commit, tags) and gives instructions that, followed literally, return Studio to a usable state (including unstaging and removing the ledger record when it is left). A failed tag deletion is reported, not ignored. Add tests for X-2 case A (index lock during cleanup) and case B (commit exists, after-tag and soft reset fail), and one for the failed tag delete in apply and in rollback; each test then EXECUTES the commands printed in the message and proves the next apply works.
3. F-204 (X-3): when a snapshot tag the ancestry needs is missing, recover the commit from reliable history where possible (the ledger records keep the target commit and ids); otherwise mark the status "unavailable" and refuse to build a rollback preview, never a wrong value. Tests: both Codex cases (missing R after-tag; missing B after-tag across a rollback).
4. F-206 (X-5): the message names a kept snapshot only if the before-tag was really created; if the before tag could not be made, no files had changed, so skip the restore and say so.
5. F-207 (X-6): add the negative tests so these mutations are caught: restoreVerified forced true; the cleanup restore failure check disabled; the recovery command text broken. Re-run all three mutations and the builder's M-table rows and show each caught.
6. F-209 (X-8): guard the teardown in api-real.test.ts so a missing fixture shows only the fixture error.
7. F-208 (X-7): a rollback target containing NUL, or longer than a safe limit (say 500 characters), or an empty one, is refused with a clear 400 before any Git call (in rollback.ts and the service input check). Tests for both endpoints.

REPORT
/checkpoint-report: counts before and after (one full run at the end; browser suite not needed unless packages/ui changes), failing-first output, mutation table, the git diff --stat with tier (DEEP), a could-not-check list (Windows not tried), the data-safety statement; list any Codex finding you did not fix. windows-premortem may run. Then STOP. Do not start C2.

Reminder to the owner (not for the builder): run /clear before pasting this.
```
