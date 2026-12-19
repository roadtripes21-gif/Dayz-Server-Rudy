# Step C1c (second fix round for C1): build prompt

Written 16 Dec 2026. Standing order: run /clear before pasting; the builder writes its report to the branch. Works on the existing C1 branch (PR 83).

```
STEP C1c only (second fix round for step C1: F-214, F-215, F-217, F-218, F-219, F-220, F-221, and F-216 only as far as item 7 says). The owner authorised exactly this and nothing else (date in docs/records/step-c1c-authorisation.md; if it says "awaiting", STOP).
Read first: docs/records/current-state.md, CLAUDE.md (Non-negotiables), docs/records/builder-standing-rules.md, docs/reviews/2026-12-16-step-c1/c1b-final.md and codex-c1b-recheck.md (X-1 to X-9 and Appendices with the reproductions), rows F-214 to F-222 of docs/records/findings-log.md, charter GR-049, GR-079, GR-093, GR-095, GR-097, GR-098, D-019. Then packages/service/src/batch/{rollback,recovery,ledger,git,batch}.ts and packages/service/test/c1b-fixes.test.ts.
BRANCH: the existing branch claude/step-c1-rollback-failure-paths (git fetch origin; check it out). Add commits and push it; no new branch or pull request; never push to main. Report docs/reports/2026-12-16-step-c1c.md on that branch.
Only these may change: packages/service/src/batch/*, packages/service/test/, docs/records/*.md the items name. Not packages/ui or core, the service.ts, the charter, server-copy/, the facts database. If more is needed, STOP. Never run npm run facts.

WHAT TO DO (tests first, failing tests committed first; the reproductions are in Codex's appendices; keep every earlier test passing)
1. F-214: after the rollback commit, verify the ledger record is in the commit and its bytes equal the bytes that were written (compare blob to the expected record text); a missing or different record means the commit is taken back (existing safe path) and the rollback fails; never report verified. Tests: both Codex reproductions (record reset out of the index; record replaced by "{}").
2. F-215: before returning success, read back the working copy of the managed folders against the chosen target (git diff --quiet against the new commit plus no untracked files). If a file changed in the window, do NOT overwrite it: fail with a clear message naming the file and tell the owner what is on disk; the commit and snapshot stay as they were made (the owner decides) or are taken back, whichever the existing cleanup design makes safe, and say which. Test: file written in beforeCommit.
3. F-217: cleanup (rollback and apply) must check that HEAD is still where this run left it (preHead before a commit exists, made after) before any reset that moves a ref; if another Git operation moved it, change nothing further, say so in the error and print no commands that would undo the other operation. Test: update-ref in afterStage (Codex X-4).
4. F-218: after a successful tag retry, return the commit that was verified, and re-check HEAD equals it; if HEAD moved, fail with an explicit conflict. Test: Codex X-5.
5. F-219: when the history of an existing Git repository cannot be read (git commands fail, bad targetCommit, invalid tag.sort), History status is "unavailable", never the old accumulated list. The old list may be used only when there is no Git repository at all (a unit-test ledger). Tests: Codex X-6 both variants.
6. F-221: after cleanup, the read-back also lists untracked files under the managed folders; the message names them, says they were not touched, and tells the owner to move or delete them; never delete them. Test: desktop.ini during afterStage; then after the owner removes the file the next apply works.
7. F-216: if `.git/shallow` exists, the missing-tag recovery returns "unavailable" instead of guessing. Test with the Codex shallow repro. Nothing else for F-216.
8. F-220: add the negative tests so these mutations are caught: restoreVerified forced true; the pre-commit managed-index refusal removed; and make the ledger-unstaged, stray-file and recovery tests assert that the next operation works. Re-run the three mutations and show each caught (say plainly if one is equivalent and why). A test must exist for the 500-character target that really resolves or refuses as claimed.
NOT in this step: F-222 and F-216 beyond item 7 (proposed owner-accepted risks).

REPORT
/checkpoint-report: counts before and after (one full run at the end), failing-first output, mutation table, git diff --stat with tier DEEP, could-not-check (Windows not tried), data-safety statement. List any Codex finding not fixed. windows-premortem may run. Then STOP. Do not start C2.

Reminder to the owner (not for the builder): run /clear before pasting this.
```
