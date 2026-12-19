# Step C2b (fix round for C2): build prompt

Written 17 Dec 2026. Authorised 17 Dec 2026. Standing order: run /clear before pasting; the builder writes its report to the branch. Works on the existing C2 branch (PR 97).

```
STEP C2b only (fix round for step C2: F-230, F-231, F-232, F-234, F-235, F-237). The owner authorised exactly this and nothing else (docs/records/step-c2b-authorisation.md; if it says "awaiting", STOP).
Read first: docs/records/current-state.md, CLAUDE.md (Non-negotiables), docs/records/builder-standing-rules.md, docs/reviews/2026-12-17-step-c2/review.md (triage table with the Codex findings X-1 to X-8 and what each needs), charter GR-049, GR-093, GR-097, GR-098, GR-099. Then packages/service/src/batch/{batch,verify,git,recovery}.ts, packages/service/src/api/{service,store}.ts and packages/service/test/c2-*.test.ts.
BRANCH: the existing branch claude/step-c2-performance (PR 97): git fetch origin and check it out; add commits and push it; no new branch or pull request; never push to main. Report docs/reports/2026-12-17-step-c2b.md on that branch.
Only these may change: packages/service/src, packages/service/test, docs/records/*.md the items name. Not packages/ui or core, the charter, server-copy/, the facts database. If more is needed, STOP. Never run npm run facts.

WHAT TO DO (failing tests committed first; keep every earlier test and every pinned result passing)
1. F-230 (X-1): (a) verifySnapshotRestores must fail when an expected path is not in the snapshot (an expected path never met is a mismatch, named). Test: expected { 'server-copy/missing': 'wrong' } gives ok false. (b) In apply, the committed tree must be checked BEFORE the "after" tag is made and INSIDE the clean-up try, so a failure takes the commit back by the existing safe path (undoOwnCommit) and puts everything back, as rollback does since C1b: every planned file in the new commit has exactly the planned bytes, and nothing else changed in the commit except the ledger record. Tests: the working file removed in beforeCommit; a `git rm -f` staged deletion in beforeCommit: the apply fails, no commit is left, files restored, the next apply works.
2. F-231 (X-2): the committed ledger record must equal, byte for byte, the record text that was written (compare the blob). Tests: record deleted in beforeCommit; record replaced in beforeCommit; both fail and clean up, next apply works.
3. F-232 (X-3): History keeps the order of `git tag --list 'studio/*'` including a configured tag.sort (use that list for order, the batched lookup for commit ids). Test: config tag.sort -refname gives the same order as before C2.
4. F-234 (X-5): add the test for a readable wrong object (git replace the types.xml blob with the README.md blob); verify without expected hashes gives ok false, naming types.xml; show the mutation "Git object-id comparison removed" is now caught.
5. F-235 (X-6): markApplied requires exactly one changed row per id; otherwise it rolls the transaction back and throws. Tests: a missing id (P-0002) leaves P-0001 unapplied; the existing SQL-error test still passes.
6. F-237 (X-8): measure.ts removes its temporary database folder in finally, after closing the service.
7. F-233 (X-4, proposed accepted risk): do NOT redesign the index clean-up. Only if cheap and safe, make the "staged-changes" message not claim that staging the file again recovers a partly staged file; say plainly that the staged and working versions may differ and Studio cleared the index. Otherwise leave the wording and say so in the report.
NOT in this step: any F-233 redesign, F-236 (cat-file timeout, note), F-238, anything else. If you find something else, list it; do not fix it.
Mutation check (one change each, run the affected test files, revert, empty diff): missing-expected-path check removed; committed-tree check removed; ledger-bytes check removed; tag order list replaced by for-each-ref order; markApplied row-count check removed; git object-id comparison removed. Show each caught, or say plainly it is equivalent and why.

REPORT
/checkpoint-report: counts before and after (one full run at the end), failing-first output, mutation table, git diff --stat with tier DEEP, could-not-check (Windows not tried), data-safety statement. Re-run the timing script and show apply and verify did not get slower than C2 by more than the extra check costs. Then STOP. Do not start R1.

Reminder to the owner (not for the builder): run /clear before pasting this.
```
