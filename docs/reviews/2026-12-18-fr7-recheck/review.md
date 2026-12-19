# FR7 - Codex DEEP re-check (as pasted by the owner)

Saved from the owner's paste of 18 Dec 2026. Reviewed commit 4b5d9a2fd65656b27235583dea44843acc0a8b56. Verdict: BLOCKED (X-82 to X-95). My check of each finding is in `verification.md` next to this file.

Note: the paste ended with "The appendix continues in the following block. It belongs to Part 3." That final block (the rest of the probe scripts and anything after them) had not been pasted when this was saved. The text below is everything received.

---

PART 1 of 3
FR7 — CODEX DEEP RE-CHECK
18 December 2026

This review has three parts.
Part 1 contains the verdict, complete findings list, acceptance checklist and retained risks.
Part 2 contains the reproductions, recommendations and claims table.
Part 3 contains the test evidence, mutations, reproducible scripts and outstanding checks.

VERDICT

BLOCKED. I recommend another focused fix round before acceptance or merge.

FR7 fixes several of the precise FR6 reproductions. The new proposal state is substantially better, the recovery matrix now exercises genuine index collisions, and the correction to automatic Git undo protects a branch that moves during recovery.

However, I reproduced a rollback that overwrote an outside edit and reported success. I also reproduced deletion of another operation's snapshot tag through Fix this for me, deletion of a replacement tag during automatic cleanup, and loss of an intentionally staged reversal during restore preview.

The unfinished-staging mechanism introduces additional failure cases. It can replay an old change over a later Git reversal, discard its recovery information after a failed Git query, and leave a repaired rollback staged.

Both existing X-77 tests still fail. Neither of those two test files was changed by FR7.

I have retained all four owner-designated notes X-65 to X-68, with their original technical severity and a separate assessment of what FR7 changes.

REVISION AND TIER

Requested and confirmed HEAD
4b5d9a2fd65656b27235583dea44843acc0a8b56

Branch named by owner
claude/project-thread-baijmu

Initial checkout
f71701541b2bb8ea6711c0eeaac850385fc52065

The locally cached origin/main initially predated the current instructions. The requested object was missing. The sandbox blocked the first fetch. The authorised fetch succeeded. I read the refreshed main instructions before detached checkout.

git merge-base origin/main HEAD
f71701541b2bb8ea6711c0eeaac850385fc52065

The whole comparison covers 84 files on the stacked branch. The scoped FR7 comparison uses the immediate FR6 parent
5422d0556f3a3c6ca396a3c7fa9384cfe78ecf33

git diff --stat 5422d05 HEAD
28 files changed, 1339 insertions, 92 deletions.

DEEP applies. Production service code, save and rollback, recovery, Git staging, proposal handling and UI code changed.

I reviewed the requested commit even though the fetched branch had advanced beyond it. I have not reviewed or included those later changes.

FINDINGS — COMPLETE LIST

X-82 BLOCKER — Rollback still overwrites an outside edit made between its final group check and Git restore, then reports the restore verified.
X-83 BLOCKER — Failed rollback cleanup overwrites an outside edit matching the target bytes even when Studio never attempted to replace that file.
X-84 BLOCKER — Fix this for me deletes a foreign after-tag that automatic cleanup correctly recognised as belonging to another operation.
X-85 BLOCKER — Automatic cleanup deletes a replacement snapshot tag when it moves between the ownership check and the unconditional deletion.
X-86 BLOCKER — A failed pending-staging ref deletion is silently ignored, allowing a later restore preview to discard an intentionally staged reversal.
X-87 BLOCKER — Healing an old pending commit can stage its changes again after the owner has committed a reversal of that change.
X-88 SHOULD FIX — Failure to clear the rollback staging note recreates X-70 and leaves the failed rollback staged after Fix this for me reports success.
X-89 SHOULD FIX — A missing owner index or a failed Git comparison can be reported as a completed staging update and lose the pending record.
X-90 SHOULD FIX — Rollback can return an external-change failure after it has already changed the owner's index.
X-91 SHOULD FIX — Rollback can report verified after its on-disk ledger has been replaced during reconciliation.
X-92 SHOULD FIX — Both existing X-77 commit-failure tests still fail, contrary to the report's statement that they were updated.
X-93 SHOULD FIX — The committed-but-not-recorded API message still tells the owner that proposals may be stale because their files changed.
X-94 NOTE — The staging reconciliation test labelled as a failure test performs no update and explicitly expects success.
X-95 NOTE — The report's claim that every Git call disables optional locks is broader than the implementation.

RETAINED OWNER NOTES — ORIGINAL TECHNICAL SEVERITY PRESERVED

X-65 BLOCKER, retained as owner's note — Concurrent staging can still lose a distinct staged draft during reconciliation.
X-66 BLOCKER, retained as owner's note — Automatic cleanup still deletes replacement ledger files on both save and rollback.
X-67 BLOCKER, retained as owner's note — Private-index sweeping still deletes unrelated old files with the Studio prefix.
X-68 BLOCKER, retained as owner's note — Conditional branch undo now protects the moved branch, but working-file put-back still precedes that protection.

X-79, X-80 and X-81 remain open as previously recorded. FR7 did not set out to close them.

ACCEPTANCE CHECKLIST

I established the following criteria from the owner's scope, the FR6 review and verification, the applicable records and the charter before assessing the FR7 implementation.

1. X-64. Restore only the approved files and preserve intervening outside edits. D-019, D-026, R-007, GR-042, GR-046, GR-096, GR-098 and GR-099.
NOT MET. The earlier planned-file and unplanned-file reproductions pass. X-82 and X-83 remain.

2. X-69. A completed save cannot cause a deliberate reversal to be mistaken for unfinished staging. FR6 X-69, GR-046 and GR-096.
NOT MET. Normal completed-save case passes. X-86 and X-87 remain.

3. X-70. Repair cannot report completion while leaving the unsuccessful rollback staged. FR6 X-70, D-019 and GR-049.
NOT MET. The ordinary repair case passes. X-88 remains.

4. X-71. Failure handling preserves the owner's staging state, including failures after commit. FR6 X-71 and the stated FR7 guarantee.
NOT MET. Metadata-only changes and the tested apply failures are improved. X-90 remains. X-65 is separately retained.

5. X-72. Verify the rollback's actual ledger record as well as the commit and managed files. GR-049, GR-093, GR-097 and GR-098.
NOT MET. Replacement at afterTag is caught. Replacement during reconciliation is missed, X-91.

6. X-73. Delete only a snapshot tag this operation created, while it still identifies that same snapshot. GR-043, GR-046 and GR-098.
NOT MET. The ordinary collision tests pass. X-84 and X-85 remain.

7. X-74. Promise the repair button only after its record has actually been stored. GR-027, GR-079 and DV-072.
MET for the tested service success and failure paths. Both FR7 cases pass.

8. X-75. An uncertain save has an accurate status and cannot be approved, applied or remade through the locked proposal. GR-041, GR-079, GR-100 and DV-072.
PARTLY MET, recorded as NOT MET overall. The list, advisor and service restrictions pass. X-93 remains in the originating failure message.

9. X-76. Recovery tests create actual collisions and compare HEAD with its correct pre-operation value. GR-050 and GR-051.
MET. I ran all 66 matrix cases and checked the setup, injection flag, index hash and HEAD comparison.

10. X-77. Distinguish a held branch lock from moved history and repair the two failing tests. GR-050, GR-051 and GR-079.
NOT MET. The distinction is implemented. The two existing tests still fail, X-92.

11. X-78. Incomplete staging is visible, recoverable and never silently certified complete. GR-027, GR-049, GR-079 and GR-093.
NOT MET. Ordinary index-lock recovery works. X-86 to X-89 remain.

12. Preserve the owner-designated residual notes and identify any change in likelihood. Owner's 18 December scope and residual-notes.md.
MET as a records check. All four risks remain documented. See assessment below.

13. No new data-loss path, unapproved write, live-server operation or facts-database operation. D-026, GR-045, GR-048, GR-093 and GR-096.
NOT MET overall because of the new recovery failure paths. I found no new live-server or facts-database operation in the scoped production diff.

14. Byte preservation, including LF and CRLF and an interrupted batch. GR-098 and GR-099.
MET on the synthetic round trips and interrupted batch. NOT CHECKED on the owner's protected files.

15. Proposed design changes remain proposed pending the owner's decision. GR-009, GR-022 and design register.
MET. DV-073 is PROPOSED and the owner-action list asks for a decision. DV-071 and DV-072 also remain proposed.

16. Full regression evidence, Windows and visual verification. GR-016, GR-050 to GR-054 and the review routine.
NOT MET overall. Two relevant existing tests fail. Windows, CI, approved browser comparisons and protected real-file tests remain outstanding.

WHAT CHANGED FOR THE FOUR OWNER NOTES

X-65 — Still reproducible. Likelihood reduced for speculative healing after an ordinary completed save. No demonstrated reduction in the underlying race during a successful save or restore.

FR7 still reconciles the owner's index after successful saves and restores. The note determines whether a subsequent operation should heal. It does not make the index read and write atomic.

I injected a distinct draft after Git returned the index contents and restored the working bytes before reconciliation continued. The staged draft disappeared.

The statement that owner-index updates happen only when an unfinished update is recorded needs qualification. Successful operations still perform them routinely.

X-66 — Still reproducible on both paths. Likelihood essentially unchanged.

Replacing B-0001.json and R-0001.json with the text "owner" during beforeCommit, then throwing, left neither replacement on disk.

FR7's successful rollback ledger check does not protect the automatic failure cleanup.

X-67 — Still reproducible. Likelihood essentially unchanged.

An old .git/studio-index-backup containing "owner" was deleted by the next ordinary save. The prefix and age checks are unchanged.

X-68 — Partly fixed. Likelihood of losing a concurrent branch advance is materially reduced.

I moved HEAD immediately before Studio's undo update-ref. The concurrent commit survived and Studio reported restore-failed.

The working file had already been put back to nominal 30 while the surviving HEAD held nominal 15. The remaining working-tree inconsistency is real. Another writer during the preceding put-back can still be affected.

I have not downgraded, closed or accepted any of these four risks. The owner decides how the retained notes are handled after seeing this result.

OWNER DECISIONS

1. I recommend withholding acceptance and merge pending the blockers.
2. Keep the four residual notes visible for the owner's separate decision.
3. DV-073 remains a design decision. Its core presentation worked in the component tests.
4. The existing private-index write-site and sparse-command wording decisions remain outstanding.
5. Repeat the Windows checks in Part 3 after the fixes.

PART 2 of 3
FR7 — FINDINGS, REPRODUCTIONS AND CLAIM CHECK

All service paths below are relative to packages/service unless otherwise specified. Tests used throwaway Git repositories and synthetic files. The probe scripts and recorded outputs are in Part 3.

X-82 — BLOCKER — A late edit is still destroyed

src/batch/rollback.ts:129-150.

Reproduced twice.

1. Save AlphaItem from nominal 15 to 30.
2. Begin rollback to studio/B-0001-before.
3. Allow both changedMeanwhile checks to finish.
4. Intercept the first real Git restore invocation, write "draft" into TYPES_PATH and then allow that invocation to run normally.
5. Read the result and working file.

Output
late true true false

The first true is restoreVerified. The second confirms the injection ran. The false means the draft was gone.

The group check reduces the vulnerable interval. It does not bind the checked bytes to the subsequent replacement. Up to 39 other files can also be inspected before Git starts replacing a file that was checked first.

This is the surviving planned-file part of X-64. The earlier change at beforeStart and the unplanned-file case now pass.

Consequence: The only copy of an outside edit can be destroyed while Studio reports verified.

Recommendation: Make replacement conditional on ownership of the actual version being replaced. Preserve the displaced version until its identity and bytes have been checked. Refuse or retain it for recovery when ownership cannot be proved. A further ordinary pre-read merely moves the race.

X-83 — BLOCKER — Cleanup changes files it never attempted

src/batch/rollback.ts:147-150 and 273-295.

Reproduced.

1. Remember the original AlphaItem XML.
2. Save nominal 30.
3. While creating R-0001-before, have another program put the original XML back.
4. Allow the per-group check to detect that change.
5. Read the file after Studio returns external-change.

Output
unattempted external-change false

The final false means the outside version was not preserved.

The group failed before Git restore ran. Cleanup nevertheless iterates every planned file. An outside version equal to runOid is interpreted as evidence that Studio wrote it.

The same ownership mistake applies to a file at a planned addition or deletion boundary. Planning a change does not establish that Studio performed it.

Consequence: Even the new refusal path can undo somebody else's work. The error says the file was left exactly as it was.

Recommendation: Track which replacements were attempted and which actually completed. Do not restore an untouched path merely because its observed content matches the proposed destination.

X-84 — BLOCKER — Manual repair deletes a foreign after-tag

src/batch/recovery.ts:72-80, failure.ts:58-65 and fix.ts:206-213.

Reproduced.

1. Save B-0001.
2. During rollback beforeCommit, create studio/R-0001-after at HEAD^ using the temporary repository's own Git.
3. Make the branch unavailable for the automatic undo during beforeTagRetry.
4. Release the branch lock.
5. Inspect the recovery record. Run previewFix and fixFromSnapshot.
6. List the tags again.

Before repair
studio/B-0001-after
studio/B-0001-before
studio/R-0001-after
studio/R-0001-before

After repair
studio/B-0001-after
studio/B-0001-before

The foreign tag was deleted.

The new created flags reach automatic cleanup. They are not retained in the failure record. withRecovery records whichever tag exists at that name. The manual fix subsequently treats the recorded object ID as evidence of ownership.

A conditional deletion protects against changes since recording. It cannot establish that the original operation created the recorded tag.

Recommendation: Carry actual creation evidence into recovery. A tag known to be foreign must never enter the set of tags the fix is permitted to delete.

X-85 — BLOCKER — Automatic deletion is still unconditional

src/batch/recovery.ts:72-80 and 149-154.

Reproduced.

1. Make a second temporary commit so another snapshot target exists.
2. Start a save and throw during beforeCommit.
3. Let inspectLeft confirm Studio's before-tag.
4. Immediately before git tag -d, move that tag to HEAD^.
5. Allow the deletion and inspect the tags.

Output
swap []

The replacement tag disappeared.

FR7 checks the target before deletion but deletes by name. It already uses a conditional ref operation elsewhere.

Recommendation: Delete the exact ref with its expected original object ID in the deletion operation itself. Preserve and report a replacement. Apply the same principle to both tags.

X-86 — BLOCKER — A stale completion note discards a deliberate reversal

src/batch/commit.ts:45-57, 139-142 and 150-159.
src/batch/rollback.ts:87-89.

Reproduced twice.

1. During a normal save, make .git/refs/studio/pending-staging.lock unavailable immediately before removal of the pending ref.
2. Let the save finish and release the lock.
3. Stage the previous version of TYPES_PATH deliberately using git restore --staged --source=HEAD^.
4. Open the rollback preview.
5. Compare git diff --cached --name-only before and after.

Output
stale undefined true server-copy/mpmissions/empty.deerisle/db/types.xml
after preview ""

The save returned no stagingNote. The pending ref remained. The user's staged reversal disappeared merely from opening preview.

clearPending ignores both deletion failure and exceptions. finishStaging returns the reconcile result without establishing that the completion record was removed.

This is a new route to X-69. A temporary lock during the save is sufficient. The owner can stage their reversal much later.

Recommendation: Verify ref removal and persist an unambiguous completed state. A preview should not rewrite staging on the strength of a possibly stale marker. Refuse with an accurate recovery message when completion cannot be established.

X-87 — BLOCKER — Old staging is replayed across a later committed reversal

src/batch/commit.ts:150-159.

Reproduced.

1. Save B-0001.
2. Commit a normal Git reversal of that save.
3. Recreate the stale pending marker for B-0001, equivalent to the deletion failure in X-86.
4. Confirm that no files are staged.
5. Run healIndex.

Output
ancestor "" true server-copy/mpmissions/empty.deerisle/db/types.xml
studio/ledger/B-0001.json

The clean index now stages the old managed change and its ledger record again.

The pending commit remains an ancestor of HEAD. healIndex compares the index with that historical commit's parent. The later deliberate reversal happens to have returned the entries to those same bytes.

FR6 examined the current HEAD. FR7's ancestor test allows an old operation to change the present index after intervening commits.

Consequence: Studio can silently prepare the reversal of a later owner decision for the next Git commit. The owner's working copy and index become inconsistent.

Recommendation: Establish that the pending operation still owns each affected entry at the current HEAD. Stop and ask for recovery when subsequent history changed that path. Do not replay a historical parent-to-child delta solely because ancestry holds.

X-88 — SHOULD FIX — Failed marker deletion recreates X-70

src/batch/rollback.ts:274.
src/batch/commit.ts:51-56 and 150-159.
src/batch/fix.ts:170-215.

Reproduced twice.

1. Save B-0001.
2. Lock R-0001-after.
3. At beforeTagRetry, lock both the branch and pending-staging ref.
4. After rollback fails, release all three locks.
5. Open rollback preview.
6. Run previewFix and fixFromSnapshot.
7. Inspect staged paths.

Output
unfinished server-copy/mpmissions/empty.deerisle/db/types.xml
studio/ledger/R-0001.json

Fix returned successfully with the failed operation still staged.

The ordinary FR7 test passes because removal of the pending ref succeeds. It does not exercise removal failure.

Recommendation: Treat failure to invalidate the rollback marker as an unresolved recovery condition. Prevent healing while the corresponding rollback is awaiting repair. Verify staging at the end of repair.

X-89 — SHOULD FIX — Reconciliation can still silently lose unfinished work

src/batch/commit.ts:89-92, 131-142 and 150-159.

Reproduced in two different ways.

A. Remove the temporary owner's index during beforeCommit of a successful apply.

Output
missing true undefined null README.md
server-copy/mods/DayZ-Expansion-Bundle/Market/Test_Category.json
server-copy/mpmissions/empty.deerisle/db/types.xml
studio/ledger/B-0001.json

The save said snapshotsVerified true, supplied no stagingNote and left no pending ref. Git showed the entire tracked set as staged for deletion.

reconcileIndex explicitly returns every path in left when the index is absent. reconcileQuietly treats that return as ok. finishStaging throws away left and clears the note.

B. Save with index.lock held, release it, then make the Git diff used by healIndex return code 128 with empty stdout.

Output
diff true null server-copy/mpmissions/empty.deerisle/db/types.xml
studio/ledger/B-0001.json

healIndex returned true and removed the note although the old entries were still staged.

The code also treats failed history queries as reasons to clear pending work. A query failure is not proof that the work is obsolete.

Recommendation: Distinguish intentional owner entries from missing or unreadable staging, failed comparisons and genuine completion. Preserve unresolved state and warn visibly. Check Git exit codes before interpreting empty output.

X-90 — SHOULD FIX — Failed rollback changes the owner's index

src/batch/rollback.ts:188-213.

Reproduced twice.

1. Save B-0001 and hash .git/index.
2. Restore to the before-tag.
3. In afterTag write "draft" to TYPES_PATH.
4. Catch the error and compare the index hash.

Output
drift external-change false draft

The draft survives. The false means the index hash changed.

FR7 checks the ledger before reconciliation. It checks managed working files afterwards. The failure therefore arrives after finishStaging.

The commit is retained, so aligning its entries may be defensible under a narrower committed-save contract. It contradicts the stated blanket failure guarantee and the commit.ts header.

Recommendation: Perform required failure checks before reconciliation, or describe the committed-but-unverified state accurately and demonstrate its consequences. The owner needs an explicit contract.

X-91 — SHOULD FIX — The ledger verification is premature

src/batch/rollback.ts:188-213.

Reproduced twice.

1. Save B-0001 and begin restore.
2. Allow the new ledger check to pass.
3. When the owner's update-index begins, replace studio/ledger/R-0001.json with "bad".
4. Finish the restore and inspect its return value and ledger.

Output
ledger true true

The restore was reported verified. The ledger contained "bad".

The remaining checks examine the Git snapshot, the committed ledger and managed working files. They do not revisit the working ledger.

Recommendation: Include the actual ledger in the final working-file verification group and clearly distinguish verified committed snapshots from verified on-disk state.

X-92 — SHOULD FIX — The two X-77 tests still fail

test/failure-guards.test.ts:60.
test/long-batch.test.ts:171 and 187.
src/batch/commit.ts:68-77.

Run
npx --no-install vitest run failure-guards.test.ts long-batch.test.ts

Both expect /git commit/. The new result begins "Git could not make the commit".

Observed in the full run and the targeted rerun. Git 2.56.1.

git diff 5422d05 HEAD -- packages/service/test/failure-guards.test.ts packages/service/test/long-batch.test.ts
No changes.

The two new FR7 tests for a held branch lock and a moved branch pass. They do not repair the existing assertions.

Recommendation: Update the existing assertions to check the correct error category and the plain distinction while retaining their cleanup and retry checks. Re-run all four relevant tests.

X-93 — SHOULD FIX — The originating API error contradicts the new state

src/api/service.ts:296-300.

Read only, backed by the existing simulated markApplied database failure.

The committed-not-recorded response still says the proposals may show as stale because the files changed. currentStatus now returns unconfirmed. The Advisor correctly says Save not confirmed.

Recommendation: Use the same explanation in the originating response, the locked-proposal API errors and the list. Retain the instruction to inspect History before creating another proposal.

X-94 — NOTE — A failure test proves only a no-op

test/fr7-fixes.test.ts:137-145.

Read only. The test named "a reconcile that fails does not say it succeeded" passes the same commit as oldHead and made. No update is required. It explicitly expects ok true.

Other tests exercise a real index lock, but this named test cannot detect the missing-index and failed-comparison cases.

X-95 — NOTE — Optional-lock claim

src/batch/git.ts:19,29,33,41-43.

Read only. The ordinary async wrapper and both synchronous wrappers set GIT_OPTIONAL_LOCKS=0. gitCatBlobs starts git cat-file --batch without it. This is a read operation. I found no index refresh caused by it. The report's universal wording needs qualification.

SECOND PASS

I made a separate fault-finding pass as the same reviewer using the production diff, CLAUDE.md and the charter. No additional agent was used.

The first pass concentrated on the original FR6 hooks, pending markers and uncertainty after Git failure. The second pass concentrated on the boundary between inspection and mutation, whether automatic cleanup ownership survives into manual repair, the historical ancestor condition and the return values discarded during healing.

The additional findings from that approach were X-83, X-84, X-85, X-87 and the failed-comparison case of X-89.

Repeated-findings rule: check proposed. Add permanent negative tests for each of those boundaries, including a failed marker deletion, and deliberately break each guard once to prove the test catches it.

PART 3 of 3
FR7 — EVIDENCE, CLAIMS, SCRIPTS AND OUTSTANDING CHECKS

CLAIMS TABLE

Report claim | Independent evidence | Result
FR7 commit 4122b92 followed by report commit | git log and detached HEAD | Confirmed
X-64 planned paths and groups of 40 | rollback.ts:129-150, three FR7 tests | Confirmed mechanism, incomplete protection, X-82/83
Late edits never overwritten | Late replacement and unattempted-file probes | Contradicted
X-72 on-disk ledger check | FR7 afterTag test and later replacement probe | Partial, X-91
X-69 explicit pending ref | commit.ts:45-77, ordinary reversal test | Confirmed mechanism, X-86/87
X-70 failed rollback clears note | Ordinary repair test and ref-lock probe | Partial, X-88
X-78 stagingNote and next-operation recovery | Index-lock tests, UI banner test, missing-index and diff probes | Partial, X-89
X-71 failure preserves index | Six-phase matrix, metadata and drift probes | Partial, X-90
Optional locks disabled on every call | git.ts wrappers and cat-file spawn | Overstated, X-95
X-73 delete only owned tags | Three FR7 collision tests and two additional probes | Partial, X-84/85
X-74 promise follows database write | FR7 service tests, service.ts:425-429 | Confirmed
X-75 Save not confirmed and Discard only | FR7 API, model and component tests | Confirmed in list and advisor, X-93 in error text
DV-073 proposed | Design register and owner-actions | Confirmed
X-77 correct lock wording | FR7 lock and moved-history tests | Confirmed
Two existing tests updated | Scoped git diff, targeted run | Contradicted, X-92
Conditional update-ref undo | Both source paths and concurrent HEAD probe | Confirmed, residual X-68
X-76 recovery matrix 66 cases | 11 index states x 6 phases, verbose test output | Confirmed
22 new service tests | FR7 test collection and execution | Confirmed
Three new UI tests | Model and screen diff, targeted execution | Confirmed
3026 baseline in 104 files | test-baseline.json | Confirmed as a recorded baseline
3024 passed, two skipped | Independent run constrained by protected files, plus two reproducible failures | Not confirmed
Type check clean | Independent tsc exit 0 | Confirmed
66 click-through checks | No independent browser run | Unverified
11 builder mutations caught | Independent six mutations below | Builder's exact eleven unverified
Transient send-lock failure and three reruns | No same builder environment | Unverified
Windows pre-mortem and antivirus behaviour | Retry and chunking exist in code | Windows result unverified
CI billing or quota explanation | No access to the head's CI result | Unverified
X-65 to X-68 remain notes | residual-notes.md and independent probes | Confirmed with qualifications in Part 1
X-79 to X-81 untouched | Scoped diff | Remain open
No step after FR7 started | No unrelated feature implementation in FR7 delta | Consistent with scope

TEST COMMANDS AND RESULTS

Environment
Linux, Node v24.22.3, Git 2.56.1, Vitest 5.1.2.
Approximately six minutes of review and execution.

The project's standard Vitest global setup hashes the protected project paths. To obey the owner's stricter instruction I exported a disposable source tree without server-copy or the project facts database. Tests needing Git used the project's own mkdtemp helpers. The exported source had the existing installed dependencies available.

No npm ci, dependency installation, npm run facts, live-server activity, project commit, named-branch creation, push or pull request.

npx --no-install tsc --noEmit -p .
Exit 0, no diagnostics.

Initial sandbox Vitest attempt
spawnSync git EPERM.
The blocked run was stopped. Authorised execution of the tests in temporary repositories succeeded.

An initial incomplete scratch export also lacked .gitignore, reference and some guard scripts. I corrected the scratch export and repeated the full suite.

npx --no-install vitest run --maxWorkers=8

Test Files  9 failed | 94 passed | 1 skipped (104)
Tests       4 failed | 1995 passed | 15 skipped (2014)

The count guard correctly rejected that run. Five suites could not use the protected real files or collect all their generated cases. The four actual assertion failures were the two X-77 cases and the two previously reported no-repository History controls in c1c-fixes and c1d-fixes. I did not establish that either History failure was introduced by FR7.

Targeted run of failure-guards, long-batch and six initial observational probes
Test Files  2 failed | 1 passed (3)
Tests       2 failed | 27 passed (29)
This gives 21/23 passing in the two existing files. Both failures are X-92.

Targeted run of fr7-fixes, fr5-fixes, proposals-screen, proposals-model and the ten main probes
Test Files  5 passed (5)
Tests       137 passed (137)

Separate main and supplementary probes
Test Files  2 passed (2)
Tests       13 passed (13)

Separate residual-note probes
Test Files  1 passed (1)
Tests       3 passed (3)

These probe counts overlap. They must not be added to the project baseline. Observational probes log unsafe results deliberately. A passing probe indicates it completed, not that the observed behaviour was safe.

MUTATION TABLE

All changes were made in a second scratch copy. The initial mutation export was missing scripts/checks/no-write.mjs. I supplied the existing project scripts and reran the mutations. Import failures were not counted as kills.

Mutation | Test selector | Outcome
M1 Disable early rollback check | a planned | Killed, 1 failed
M2 Disable group check | between the first | Killed, 1 failed
M3 Disable ledger check | another program replaces | Killed, 1 failed
M4 Return stale for applying | committed-but-not-recorded | Killed, 1 failed
M5 Treat after-tag as created | a tag named like | Survived that selector
M5 Same mutation | Studio.*own retry | Killed, 1 failed
M6 Skip pending cleanup on success | after a finished save | Killed, 1 failed

M5's first test uses a different target, so the target comparison still protects it. The second test checks the important same-commit collision.

diff -qr packages/service/src /tmp/m7/packages/service/src
No differences after restoration.

git diff --exit-code -- packages docs
Exit 0.

git diff --check 5422d05..HEAD
No output.

Earlier test integrity
The matrix was strengthened. The repair-message assertions moved to the service boundary. The after-tag and c1b tests now explicitly allow delayed staging after retained commits. That changes the old immediate-clean-index expectation and relies on subsequent healing. X-86 to X-89 demonstrate why its failure cases need additional coverage. I found no newly skipped test in the scoped diff. The two X-77 files remain unchanged.

RECORDS AND GOVERNANCE

node scripts/checks/records.mjs
records check: ok

Additional cross-reference command

for id in DV-071 DV-072 DV-073 R-007 D-019 D-026; do
  echo "$id $(grep -l "$id" docs/{charter,design/design-register,records/{requirements-register,milestone-plan,current-state,owner-actions},reports/*step-fr7}.md | xargs)"
done

Output by document, shortened only to document names
DV-071 design-register, owner-actions, FR7 report
DV-072 design-register, owner-actions, FR7 report
DV-073 design-register, owner-actions, FR7 report
R-007 charter, requirements-register, milestone-plan, current-state, owner-actions
D-019 charter, design-register, requirements-register, milestone-plan
D-026 charter, design-register, requirements-register, milestone-plan, current-state

The script verifies the occurrence of the references. The manual check distinguishes proposed design from owner approval. current-state is an earlier continuity summary and does not establish FR7 acceptance.

The source diff contains no new mod or map hard-coding, nominal or minimum rule, paid connector, live-server destination or project facts rebuild. No new gameplay input limit was introduced. The 40-path chunks are implementation limits. The checkout's protected real maxima were not examined.

The principal charter concerns are GR-046, GR-049, GR-093 and GR-096 to GR-099. The review-only instruction prevents editing the findings log. This report records the findings for the owner.

LIFECYCLE AND PARKED ITEMS

Proposals
Run: unconfirmed rows cannot be selected, approved or applied, offer Discard and point to History. The existing selection, conflict and error component tests passed.
Read only: working.current prevents a second apply. Failure reloads the list. Navigating away or reloading can lose transient selection and confirmation state. The applying reservation persists in the database. The stale explanation in the initial response remains X-93.

History
Run at service level: ordinary preview, late file changes, restore failures, manual repair and repeated staging recovery. X-86 shows that opening a preview can itself change staging.
Read only: dialog busy state, request sequencing and token revalidation remain. Reload, close, Back and leaving the screen do not undo an already committed restore. A local result banner can disappear.

Economy and Traders
Read only: FR7 adds unconfirmed to the existing open-proposal lookup. The busy and unsent-edit guards are unchanged. File switching, screen switching, reload, tab close, Back, stale files and double-send protections were not independently exercised in a browser.

A-01 and P-01 to P-03 remain recorded. A-01's stale-data concern is relevant to X-82. P-01 and P-02 have no new guard implementation in FR7. P-03 remains a Windows check. I did not reproduce the original browser journeys by hand.

The scoped review did not repeat unrelated reader, mod-content, gameplay-value or earlier visual acceptance work. The old misses concerning stale data, partial failure, inadequate ownership proof, environment-dependent Git behaviour, weak tests, misleading failure text and unsupported report claims were directly relevant here.

REPRODUCTION APPENDIX

The scripts below are for disposable test copies only. They use the existing FR7 test helpers. This avoids reproducing the project's fixture code and keeps everything independent of the protected checkout.

Create each of probe.test.ts, more.test.ts and notes.test.ts in the scratch packages/service/test directory using this existing preamble command, substituting the filename.

sed '/^describe/,$d' packages/service/test/fr7-fixes.test.ts > packages/service/test/probe.test.ts

Append the following to probe.test.ts.

```ts
const ref='refs/studio/pending-staging'
it('probe late',async()=>{
 const r=fresh();await save(r);const real=G.git;let hit=false
 vi.spyOn(G,'git').mockImplementation(async(a,b,c)=>{
 if(!hit&&b[0]==='restore'){hit=true;r.write(TYPES_PATH,'draft')}
 return real(a,b,c)})
 console.log('late',(await back(r)).restoreVerified,hit,text(r,TYPES_PATH)==='draft')
})
it('probe stale',async()=>{
 const r=fresh();const real=G.git
 vi.spyOn(G,'git').mockImplementation(async(a,b,c)=>{
 if(b[0]==='update-ref'&&b[1]==='-d'&&b[2]===ref)lock(r,'.git/'+ref+'.lock')
 return real(a,b,c)})
 const s=await save(r);vi.restoreAllMocks();unlock(r,'.git/'+ref+'.lock')
 r.git('restore','--staged','--source=HEAD^',TYPES_PATH)
 console.log('stale',s.stagingNote,!!await pendingStaging(r.root),staged(r))
 await previewRollback({repoRoot:r.root,managedRoots:MANAGED,target:'studio/B-0001-before'})
 console.log('after preview',JSON.stringify(staged(r)))
})
it('probe repair',async()=>{
 const r=fresh();await save(r)
 const t='studio/R-0001-after',l='.git/refs/heads/main.lock'
 const e=await caught(back(r,{beforeCommit:()=>r.git('tag',t,'HEAD^'),beforeTagRetry:()=>lock(r,l)}))
 unlock(r,l);const o={repoRoot:r.root,managedRoots:MANAGED}
 console.log('repair',tagList(r),e.recovery?.tagOids)
 const v=await previewFix(o,e.recovery);await fixFromSnapshot(o,e.recovery,v.token)
 console.log('fixed',tagList(r))
})
it('probe drift',async()=>{
 const r=fresh();await save(r);const p=join(r.root,'.git/index'),h=sha(p)
 const e=await caught(back(r,{afterTag:()=>r.write(TYPES_PATH,'draft')}))
 console.log('drift',e.code,h===sha(p),text(r,TYPES_PATH))
})
it('probe ledger',async()=>{
 const r=fresh();await save(r);const real=G.git,p='studio/ledger/R-0001.json'
 vi.spyOn(G,'git').mockImplementation(async(a,b,c)=>{
 if(b[0]==='update-index')r.write(p,'bad')
 return real(a,b,c)})
 console.log('ledger',(await back(r)).restoreVerified,text(r,p)==='bad')
})
it('probe cleanup',async()=>{
 const r=fresh();await save(r)
 const e=await caught(back(r,{beforeCommit:()=>{throw Error('stop')}}))
 console.log('cleanup',e.code)
})
import {priceChange} from './helpers'
it('bytes',async()=>{
 const r=fresh(),paths=[TYPES_PATH,MARKET_PATH],hashes=()=>paths.map(p=>sha(join(r.root,p)))
 const h=hashes(),go=(testHooks={})=>applyBatch({repoRoot:r.root,managedRoots:MANAGED,summary:'s',changes:[typesChange(r,'AlphaItem',30,20),priceChange(r,'fal',9000)],testHooks})
 await caught(go({afterWrite:()=>{throw Error('stop')}}));expect(hashes()).toEqual(h)
 const old=paths.map(p=>text(r,p));await go()
 expect(text(r,TYPES_PATH)).toBe(old[0].replace('>15<','>30<').replace('>10<','>20<'))
 expect(text(r,MARKET_PATH)).toBe(old[1].replace('10030','9000').replace('6020','9000'))
 await back(r);expect(hashes()).toEqual(h)
})
it('fuzz',async()=>{
 const r=fresh();await save(r);let seed=78
 for(const target of ['', '-', '1.2','a\0','2147483648','x'.repeat(140000),...Array.from({length:30},()=>String(seed=seed*16807%2147483647))]){
 const h=head(r);const e=await caught(rollbackTo({repoRoot:r.root,managedRoots:MANAGED,target}))
 expect(e.code).toBeTruthy();expect(head(r)).toBe(h)
 }
})
it('probe unfinished',async()=>{
 const r=fresh();await save(r)
 const a='.git/refs/tags/studio/R-0001-after.lock',b='.git/refs/heads/main.lock',c='.git/'+ref+'.lock'
 lock(r,a)
 const e=await caught(back(r,{beforeTagRetry:()=>{lock(r,b);lock(r,c)}}))
 for(const l of [a,b,c])unlock(r,l)
 const o={repoRoot:r.root,managedRoots:MANAGED}
 await previewRollback({...o,target:'studio/B-0001-before'})
 const v=await previewFix(o,e.recovery);await fixFromSnapshot(o,e.recovery,v.token)
 console.log('unfinished',staged(r))
})
it('probe tag swap',async()=>{
 const r=fresh(),t='studio/B-0001-before',real=G.git
 r.write('README.md','new');r.git('commit','-am','second')
 vi.spyOn(G,'git').mockImplementation(async(a,b,c)=>{
 if(b[0]==='tag'&&b[1]==='-d')r.git('tag','-f',t,'HEAD^')
 return real(a,b,c)})
 await caught(save(r,{beforeCommit:()=>{throw Error('stop')}}))
 console.log('swap',tagList(r))
})
```

The appendix continues in the following block. It belongs to Part 3.

(END OF WHAT WAS RECEIVED. The following block was not in the paste.)
