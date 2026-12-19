# Codex deep review of FR1 + FR2 (17-18 Dec 2026)

Reviewed: commit `ffa11fc7c264231a806897ce5154cc4396124b26` (branch `claude/project-thread-baijmu`), diff base main `bdd9f0e`, tier DEEP, 42 files. Relayed by Ed in three parts; this file keeps the verdict, every finding, the original-finding dispositions, the claims table result and the limits. Probe source (Appendix A) and the fixed-seed script (Appendix B) are described, not copied; the findings below say what each probe did, and the FR3 tests in `packages/service/test/fr3-fixes.test.ts` reproduce them.

## Verdict
FIXES NEEDED BEFORE MERGE. Original FR fixes make substantial progress (ten original probes passed with adapted API), but four blockers remain in the new recovery paths. A review recommendation; the owner decides.

## New findings
- **X-18 BLOCKER**: a failed rollback can erase a separately staged owner edit to the restored file. `rollback.ts` `undoFailedRollback` restored with `--staged --worktree` whenever the working file matched the run, replacing the index before `unstageOwned` could check it. Probe: staged draft, working file put back to the restored bytes, rollback fails: the staged draft was gone. Required: judge working file and index separately.
- **X-19 BLOCKER**: a failed apply printed `git restore --source=... --staged --worktree` and `git reset` commands that discard the owner's separately staged draft of a managed file (cleanup itself kept it, but `inspectLeft`/`finishCleanup` treated it as a leftover). Required: name the staged work as kept; limit each command to what really needs repair.
- **X-20 BLOCKER**: startup `reconcileApplied` marked a proposal applied from a batch record on disk that was never committed (record is written before the commit). A damaged parseable record could also throw outside the catch. Required: use only a record that is in the committed history and matches it; skip damaged ones without stopping the rest.
- **X-21 BLOCKER**: "Fix this for me" could delete a different leftover from the one previewed: the confirmation token held paths only, and the fresh look at confirmation accepted changed contents. Required: bind the identities of listed leftovers to the token, keep the final check just before deletion, test both intervals.
- **X-22 SHOULD**: a file introduced by a failed rollback (absent at the starting point) could be left behind if unstaged, and the message called it "not Studio's". Required: check absence on disk and in the index; be truthful.
- **X-23 SHOULD**: the changed c2b-fixes assertions only proved "not the original bytes". Required: exact bytes, removal stays removal, staged deletion stays staged, no unrelated stage.
- **X-24 SHOULD**: `judgeRun` accepted reports with fewer passes than the declared total (875 of 1,000 seeded cases, seed 1712). Required: counts consistent, every individual result a pass.
- **X-25 SHOULD**: an occupied `studio/ledger/B-xxxx.json.tmp` blocks every retry until handled by hand; the Fix preview does not list it. Required: a safe, complete way out and a test that a later batch completes.
- **X-26 NOTE**: the restore token covers the principal Git plan but not the displayed summaries or entry counts, and HEAD is read at several points.
- **X-27 NOTE**: acceptance evidence outstanding (Windows CI on the exact commit, real working-copy suite, browser journey, screenshots, owner click-through).

## Original findings, as judged by Codex
FIXED: X-1, X-2, X-6, X-7, X-10, X-12, X-13, X-15, X-16. PARTLY FIXED: X-3, X-4 (X-18/X-19/X-22), X-5 (X-26), X-8 (X-20), X-9 (X-21), X-11 (X-24). X-14 was outside the fix list and stays open. X-17 remains outstanding evidence.

## Acceptance checklist
MET: exact revision and review-only; normal rollback restores original bytes incl. LF/CRLF; changed later file refused; cancelled preview cannot fill a later dialog; plain fallback alert; unchanged coordinate allowed; register headings. NOT MET: preserving independent work (X-18/19/21); history and applied status correspond to commits (X-20); failed restore explains truthfully (X-18/19/22); confirmation describes the operation carried out (X-21/26); existing tests keep their strength (X-23/24).

## Evidence and limits
tsc clean. Full suite attempt: 7 files failed in the review container because `server-copy` and `studio` were excluded (real-file tests could not collect); focused reruns passed (85 tests). Six independent mutations on FR2 all caught. Not checked: complete suite, browser suite and screenshots, Windows CI and filesystem behaviour, real mod files, full charter audit, offensive testing. Owner Windows checks listed by Codex: service tests three times; apply with an editor holding a file open; occupied ledger temp name; restore preview then second batch in another tab; rapid cancel/reopen; failed-batch fixture repair; click-through with screenshot compare; decide DV wording.
