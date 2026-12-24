# Step C1d (final small fix round for C1): build prompt

Written 16 Dec 2026. Standing order: run /clear before pasting; the builder writes its report to the branch. Works on the existing C1 branch (PR 83).

```
STEP C1d only (final small fix round for step C1: F-223, F-224, F-225, F-226). The owner authorised exactly this and nothing else (docs/records/step-c1d-authorisation.md; if it says "awaiting", STOP).
Read first: docs/records/current-state.md, CLAUDE.md (Non-negotiables), docs/records/builder-standing-rules.md, docs/reviews/2026-12-16-step-c1/c1c-final.md, rows F-223 to F-227 of docs/records/findings-log.md, charter GR-044, GR-049, GR-079, GR-093, GR-095, GR-097, GR-098. Then packages/service/src/batch/{rollback,recovery,ledger,git,batch}.ts and packages/service/test/c1c-fixes.test.ts.
BRANCH: the existing branch claude/step-c1-rollback-failure-paths (git fetch origin; check it out). Add commits and push it; no new branch or pull request; never push to main. Report docs/reports/2026-12-16-step-c1d.md on that branch.
Only these may change: packages/service/src/batch/*, packages/service/test/, docs/records/*.md the items name. Not packages/ui or core, service.ts, the charter, server-copy/, the facts database. If more is needed, STOP. Never run npm run facts.

WHAT TO DO (failing tests committed first; keep every earlier test passing)
1. F-224 (X-12): in the final working-copy check, check the exit codes of git diff and git ls-files (no allowFail that turns a failure into an empty list). A failed check means the rollback is NOT reported verified: fail with a clear message, keep the commit, snapshots and any outside file contents. Test: Codex X-12 (afterTag hook writes "private" to the types file and replaces the index with invalid bytes). Check the same pattern anywhere else in rollback.ts, recovery.ts and batch.ts where an allowFail result is treated as "nothing found" and fix or list each.
2. F-225 (X-13): in readLedger, use the old accumulated lists only when the absence of a Git repository is established (e.g. no .git entry found walking up from the repo root, or rev-parse says "not a git repository"). Any other failure of repository discovery means ledger.unavailable. Test: Codex X-13 (malformed .git/config after two rollbacks) and a control: a plain folder with no Git still uses the old list.
3. F-223 (X-11): before a rollback writes anything, refuse with a clear message when the repository uses sparse-checkout (core.sparseCheckout true or a sparse-checkout file) or when any tracked file under the managed folders has the skip-worktree or assume-unchanged flag (git ls-files -v: lowercase tag or S). Message names the setting or file and how to undo it, never changes the setting itself. Do the same refusal for apply if it is a one-line reuse. Tests: the three Codex variants (sparse-checkout no-cone excluding mods, skip-worktree, assume-unchanged), each also asserts the next operation works after the owner undoes the setting.
4. F-226 (X-14): apply's clean-up scans the managed roots (not only the planned files) for untracked files and names them in the message, as rollback does; automatic restoring stays limited to the planned files; never delete anything. Test: Codex X-14 (desktop.ini created in afterWrite, then throw): the first error names the file; after the owner removes it the next apply works.
NOT in this step: X-10 / F-227 (clean-up restoring over an outside edit made in the same split second; owner-accepted risk), F-222, F-216 beyond what is built, anything else. If you find something else, list it in the report; do not fix it.
Mutation check (one change each, run the C1c test files, revert, empty diff): check exit codes removed (X-12); old-list rule back to "rev-parse failed means no repo"; sparse/flag refusal removed; apply untracked scan limited to planned paths. Show each caught, or say plainly it is equivalent and why.

REPORT
/checkpoint-report: counts before and after (one full run at the end), failing-first output, mutation table, git diff --stat with tier DEEP, could-not-check (Windows not tried), data-safety statement. List any Codex finding not fixed. Then STOP. Do not start C2.

Reminder to the owner (not for the builder): run /clear before pasting this.
```
