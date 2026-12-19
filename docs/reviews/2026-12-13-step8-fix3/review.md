# Review: step 8 fix3 (F-135, after tag fails), 13 Dec 2026

Branch `claude/step8-fix3` (head 7c2fe04, from main cc1dcba). DEEP review (batch code). Recommend only; the owner accepts.

## Verdict
Recommend ACCEPT. F-135 is fixed and reproduced fixed on real files. The one changed old test is legitimate. The Windows 51 of 52 browser result is test noise, not a product bug.

## Checks and results (Linux)
- `npx tsc --noEmit -p .` clean. `npx vitest run`: 2144 passed, 2 skipped, 0 failed (builder: 2143/3 on Windows; fix2 was 2138).
- My F-135 reproduction (lock file on the "after" tag, real market files): before fix3 HEAD moved, ledger deleted, files modified, retry 409. Now: plain sentence "The changes could not be saved to Git. Nothing was written or changed.", HEAD unchanged, no tags, status clean, proposals still approved, retry after removing the lock applies as B-0001.
- Regression on real data: 991-price batch applied in 12.7 s, short commit message, only price lines changed, rollback restored the exact `server-copy` tree hash.
- Mutations on the new code (6): no HEAD check, no retry, no undo, no unstage, skip the clean path after a commit, remove the service-side state check. All caught.
- The code: the commit is recorded, the retry runs once, the undo happens only when HEAD is exactly the commit this run made and its parent is the pre-batch commit (`git reset --mixed`, never `--hard`). If that fails it changes nothing more and says plainly what state Git is in. The "after" tag now goes on the recorded commit, not "HEAD". Everything before the commit behaves as before.
- Changed existing test ("never says nothing was written when the commit was already made"): the old setup relied on the F-135 behaviour (commit stays). The new setup moves HEAD after the commit with a post-commit hook so the commit is genuinely not Studio's. Assertions unchanged. It still guards the rule: mutation N6 (remove the service state check) fails it. Not loosened.
- Browser suite: 52/52, 52/52 and once 51/52 (a different test, 7c "slow send"). Builder's Windows run: Economy "no console errors" (aborted requests) and EPERM on temp-folder clean-up. Those tests record every failed request, so a request in flight when the page closes counts. Timing-sensitive, unrelated to batch code (F-139).
- Nothing in the diff touches `server-copy/` or the facts DB; the service route is unchanged.

## Findings
F-135 closed. New notes: F-139 (noisy browser tests), F-140 (rare cases the clean-up does not cover). F-136, F-137, F-138 still open.

## Not checked
Screens driven by hand on Windows; CI for this branch (no PR yet); a real crash between commit and tag.

## Owner decisions
1. Accept fix3 (including the changed old test) and merge `claude/step8-fix3`.
2. Optional later: tidy the noisy browser tests (F-139) with F-136..F-138.
