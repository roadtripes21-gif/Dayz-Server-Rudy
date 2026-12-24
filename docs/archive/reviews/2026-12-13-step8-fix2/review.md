# Review: step 8 fix2 (F-131 long batches, F-132 percentage box), 13 Dec 2026

Branch `claude/step8-fix2` (head 56a113a, from main 091cc6f). DEEP review (touches batch code). Recommend only; the owner accepts.

## Verdict
Recommend ACCEPT. Both fixes work on real data. One real gap (F-135) existed before this step and is now confirmed; the owner decides whether to fix it.

## Checks and results (Linux)
- `npx tsc --noEmit -p .` clean. `npx vitest run`: 2138 passed, 2 skipped, 0 failed (builder: 2137/3 on Windows; main was 2121). Browser suite: 52 of 52 passed (builder had 51 of 52 on Windows from aborted requests and EPERM clean-up; not reproduced here). CI not seen for this branch (no PR yet).
- Real-file batch, 991 real prices in one batch on a copy of the real market files: applied (9.7 s), commit message `Studio B-0001: 991 changes in 65 files: ...; and 988 more`, both tags, snapshots verified, 1,961 ledger entries, History returns all 1,961 (about 900 KB). Only Min/Max price lines differ (no other line). Rollback restored the exact `server-copy` tree hash.
- CRLF: five market files converted to CRLF, price batch applied: every line stays CRLF (388 of 388 before and after); rollback restored identical hashes.
- Odd summaries: multi-line with quotes, `$()` and backticks (kept literally), 400 emoji (cut), a single space (empty message), a number instead of text (falls back to the built summary). All applied and rolled back cleanly.
- Forced Git failure: lock on the "after" tag after the commit: see F-135. Builder's tests cover index lock, branch lock and temp-file failure; all pass.
- 9 mutations on the new code: 8 caught; M5 (drop `read-back-failed` from the plain-message condition) survived (F-137).
- Percentage box: tests for 0, 1, 100, 1000, 1001, 99999 pass; boundary and styling mutations caught. The 0 line uses the soft-red `badtext` colour (the report says grey; harmless).
- Nothing in the diff touches `server-copy/` or the facts DB; only the commit-message line in batch.ts changed in the write path.

## Findings
F-131, F-132 closed. New: F-135 (should fix, rare), F-136, F-137, F-138 (notes). Details in `docs/records/findings-log.md`. No misses of mine this round.

## Not checked
Screens driven by hand on Windows; a big batch through the real Proposals screen; the game loading the result; the F-136 path (from reading only).

## Owner decisions
1. Fix F-135 (after-tag failure leaves a mixed state)? Recommended yes, a small step.
2. Approve DV-052 (0 refused, above 1000 warned)? Recommended yes.
3. Accept fix2, then merge `claude/step8-fix2` to main.
