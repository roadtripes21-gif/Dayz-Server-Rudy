# Step C2 (performance, apply commit isolation): build prompt

Written 17 Dec 2026. Standing order: run /clear before pasting; the builder writes its report to the branch. New branch for this step.

```
STEP C2 only (performance F-171, F-172, F-173, F-183, F-198; apply commit isolation F-222; HTTP status F-212). The owner authorised exactly this and nothing else (docs/records/step-c2-authorisation.md).
Read first: docs/records/current-state.md, CLAUDE.md (Non-negotiables), docs/records/builder-standing-rules.md, rows F-171, F-172, F-173, F-183, F-198, F-212, F-222 of docs/records/findings-log.md, the "Deep code review" performance numbers in docs/reviews/2026-12-16/ (review E3, E5, E7, E9), the C1 reviews in docs/reviews/2026-12-16-step-c1/ (the failure and clean-up behaviour that C1 to C1e fixed must not change), charter GR-044, GR-049, GR-079, GR-093, GR-097, GR-098, GR-099. Then packages/service/src (batch/, proposals, history, service.ts) and the tests.
BRANCH: create claude/step-c2-performance from origin/main (no other branch; never push to main). Open one pull request. Report docs/reports/2026-12-17-step-c2.md on the branch.
Only these may change: packages/service/src, packages/service/test, packages/core only if a measured hot spot is there (say so), docs/records/*.md the items name. Not packages/ui, the charter, server-copy/ (tests may use temporary copies of it), the facts database. If more is needed, STOP. Never run npm run facts.

RULE FOR EVERY SPEED CHANGE: results must be identical. Before changing anything, add a test that records the current outputs (snapshot verify result, history list with statuses, proposal approve results, effective values) on a fixed fixture, then make the change and show the same test passes. Speed alone never justifies a changed result or a weaker check; if a check (GR-098 snapshot verification, the C1 read-backs) cannot be kept, STOP and ask.
MEASURE FIRST: write a repeatable timing script or test that builds a copy with about 411 files and 250 proposals and 30 batches in a temp folder (never the real server-copy), record before and after numbers in the report (Linux; say Windows was not measured). Do not claim a speed-up you did not measure.

WHAT TO DO (failing tests first where a behaviour changes; keep every earlier test passing)
1. F-171: snapshot verify and apply verification read the managed files with batched Git calls (for example one `git cat-file --batch` or one `git ls-tree` plus one hash pass) instead of one spawn per file. The comparison must stay byte-exact against the snapshot; tests: the existing wrong-bytes and missing-file cases still fail verification.
2. F-172: approving proposals no longer re-reads and re-hashes per call; the conflict check is not quadratic in pending proposals. Same accept/reject decisions as before (test with the 250-proposal fixture and with real conflicts).
3. F-173: `computeStatuses` (and `batchesInEffectAt` use) is no longer O(entries x batches x entries); same statuses (test on a fixture with rollbacks in the middle).
4. F-183: proposals marked applied after an apply are written in one SQLite transaction; `/api/history` does not spawn one `git rev-parse` per tag (one `git for-each-ref` or equivalent). Same list, same order.
5. F-198: the ledger and its Git ancestry result are read once per request or per rollback plan, not three times and not twice per call; the F-219 and F-225 rules (unreadable history = unavailable, old list only with no repository) stay exactly as they are.
6. F-222: apply's commit step commits only the files the batch changed plus its ledger record, even if another program stages an unrelated file between the check and the commit (use a pathspec commit or verify the staged tree exactly, as rollback does since C1b). If the staged tree is not exactly the batch, take the commit back by the existing safe path and fail with a plain message; never commit the other file. Test: Codex's reproduction (a hook stages README.md after the write); then the next apply works.
7. F-212: `restore-failed` and `history-unavailable` return a suitable HTTP status (propose 409 for the first and 503 for the second, or say why not) in the service status table, with a test; no wording change.
NOT in this step: the "Fix this for me" button (R1), F-199, F-200, F-201 wording, any UI change.
Mutation check (one change each, run the affected test files, revert, empty diff): batched verify returns "ok" without comparing bytes; conflict check skipped; statuses fixture result changed; F-222 pathspec removed; status code removed. Show each caught or say plainly it is equivalent and why.

REPORT
/checkpoint-report: counts before and after (one full run at the end), the timing table before and after, failing-first output, mutation table, git diff --stat with tier DEEP, could-not-check (Windows not tried), data-safety statement. List anything you found but did not fix. windows-premortem may run. Then STOP. Do not start R1.

Reminder to the owner (not for the builder): run /clear before pasting this.
```
