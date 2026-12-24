# Step C1: final deep review (Codex deep + Claude verification), 16 Dec 2026

Commit 0fdabad0745a2f053bd2fd2dce7ed17ec5580bcc (PR 83). Codex's full review: `codex-review.md` in this folder (X-1 to X-9). Claude's first pass: `claude-pass.md`.

## Verdict: FIX BEFORE MERGE (one fix round, C1b)
Codex found three blockers my first pass missed. I reproduced two by running them (X-1, X-3 case A) and confirmed the third (X-2) by reading the code: `cant()` throws before the ledger record is removed and the index is cleared. The ordinary cases the builder fixed are right and tested; the gaps are in the paths where the cleanup itself fails, and in two verification claims.

## Comparison
| | Codex | My first pass |
|---|---|---|
| X-1 rollback verified against itself (wrong bytes committed, `restoreVerified` true) | blocker, reproduced | missed; I accepted the M09c survivor as harmless |
| X-2 recovery text leaves ledger staged, Studio blocked | blocker, reproduced | missed; I traced the successful cleanup only |
| X-3 missing snapshot tag gives wrong effective value | blocker, reproduced | missed; I accepted the builder's fallback unproven |
| X-4 failed tag deletion ignored, next apply refused | should fix | missed |
| X-5 message names a snapshot never created | should fix | missed |
| X-6 mutations that survive (always-true verified, ignored restore failure, broken recovery command) | should fix | partly (M09c only) |
| X-7 NUL or very long rollback target gives 500 | should fix | missed |
| X-8 teardown error when fixtures are missing; X-9 report stats and register slips | notes | missed |
| F-198, F-199, F-200, F-201 (performance, windowsHide, retry, 500 status) | covered | mine |
Result: Codex was clearly the better deep reviewer on this step. The exit rule for Codex is not triggered.

## Verified by me (run)
- X-1: with `afterStage` writing and staging "unexpected": `verified=true`, and `git diff studio/B-0001-before HEAD -- server-copy` lists the types file.
- X-3A: delete only `studio/R-0001-after` after a rollback to B-0001-after: file nominal 30, `effectiveValue` 40.
- X-2: read: in `undoFailedRollback`, `cant()` throws before `reset --mixed HEAD` and the ledger `rm`, so a locked index leaves `studio/ledger/R-0001.json` staged and the message tells the owner Studio can work again.
- Tests 2276 pass; CI green (see `claude-pass.md`).

## What C1b must do
X-1, X-2, X-3, X-4, X-5, X-6, X-8 and X-7 (small). X-9 is the reviewer's record fix. See `docs/records/step-c1b-prompt.md`.
