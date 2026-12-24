# FR6 - Codex DEEP review (verbatim, as pasted by the owner)

Saved unedited from the owner's three-part paste of 18 Dec 2026. Reviewed commit 5422d0556f3a3c6ca396a3c7fa9384cfe78ecf33, branch claude/project-thread-baijmu. Verdict: BLOCKED. My checks are in `verification.md` next to this file.

---

PART 1 of 3
FR6 — CODEX DEEP REVIEW
18 December 2026 build
Commit 5422d0556f3a3c6ca396a3c7fa9384cfe78ecf33
Branch claude/project-thread-baijmu

This review has three parts. Part 1 contains the verdict, every finding and the acceptance checklist. Part 2 contains the reproductions and recovery analysis. Part 3 contains the evidence, scripts, mutations, claims and outstanding checks.

VERDICT

BLOCKED. I recommend another fix round before acceptance or merge.

The private Git index is a substantial improvement. The ordinary failure matrix passes, and I found no way through the tested proposal-lock routes to apply the same locked proposal again after rollback and restart.

However, I reproduced loss of an owner's staged draft during reconciliation, loss of working files during rollback, deletion of replacement ledger files and deletion of an unrelated file in the Git directory. I also reproduced a repair which reports success while leaving the failed rollback staged.

These are genuine failures of the guarantees being reviewed. Some predate FR6. I have included them because the owner specifically requested remaining data-loss paths. I have not accepted or downgraded any residual risk on the owner's behalf.

Two existing tests also fail reproducibly against the submitted implementation.

TIER AND REVISION

DEEP. The diff changes production service code, Git commits, managed-file restoration, recovery and persistent proposal state.

The checkout initially held 5d16d3963e1ca665b18befaacc1ee37368da5ff4. The requested object was missing. The first fetch was blocked by the sandbox. The authorised fetch succeeded. I read the updated main instructions before detached checkout.

Confirmed HEAD:
5422d0556f3a3c6ca396a3c7fa9384cfe78ecf33

git merge-base origin/main HEAD:
f71701541b2bb8ea6711c0eeaac850385fc52065

That comparison includes earlier steps on the stacked branch. The FR6-only comparison used its immediate FR5 parent:
658d7e27192a4a857172b75856ca714a20a90795

33 files changed, 1,906 insertions, 466 deletions.

FINDINGS — COMPLETE LIST

X-64 BLOCKER — Rollback overwrites an outside edit made after the clean check, including an edit to a managed file absent from the rollback plan.
X-65 BLOCKER — Reconciliation silently overwrites a staged draft created between its index read and its update.
X-66 BLOCKER — Automatic cleanup deletes a replacement ledger file belonging to someone else, on both apply and rollback.
X-67 BLOCKER — The stale private-index sweep deletes unrelated old files whose names merely start with studio-index-.
X-68 BLOCKER — Automatic undo can move a branch back over another Git operation because the final soft reset has no expected-old-commit condition.
X-69 SHOULD FIX — healIndex discards an intentional staged reversal of a completed Studio change, including during restore preview.
X-70 SHOULD FIX — Healing an unfinished rollback before Fix this for me leaves that rollback staged after the fix reports success.
X-71 SHOULD FIX — The owner's index changes on failure paths despite FR6's byte-identical guarantee.
X-72 SHOULD FIX — Rollback reports verified after its ledger file has been replaced on disk.
X-73 SHOULD FIX — Automatic cleanup deletes an after-tag created by another operation without proving Studio created it.
X-74 SHOULD FIX — Failure text promises Fix this for me when saving the failure record to SQLite failed and no button is available.
X-75 SHOULD FIX — A locked proposal is presented with Make it again and an incorrect explanation of why it became stale.
X-76 SHOULD FIX — The recovery matrix does not create several of the index states it claims to test, and its rollback HEAD assertion compares the result with itself.
X-77 SHOULD FIX — Two existing commit-failure tests fail and a lock failure is described as Git history having moved.
X-78 SHOULD FIX — Reconciliation failures and incomplete updates can be silently reported as successful.
X-79 NOTE — The pinned-commit regression test remains incomplete, as previously reported in X-61.
X-80 NOTE — Some user-facing Git commands and obsolete recovery comments remain despite the broader FR6 wording.
X-81 NOTE — The Windows case-only index edge remains unverified and unresolved.

No finding above is an owner acceptance decision.

ACCEPTANCE CHECKLIST

The acceptance criteria were established before reading the FR6 report and implementation, from the owner's scope and the governing records.

1. GR-096, GR-099, D-019, D-026, R-007 — Only approved changes reach the working files, with unrelated edits preserved.
NOT MET. X-64, X-66.

2. GR-042, GR-043, GR-046, GR-098, R-008 — Preserve recoverable originals and recovery evidence, with verified snapshots and no unapproved destructive cleanup.
NOT MET. X-64, X-66, X-67, X-68, X-73.

3. GR-099, R-038 — Preserve exact bytes and line endings through save and rollback.
MET for exercised synthetic round trips. NOT CHECKED against the owner's real files. The protection against concurrent replacement is not met.

4. Owner FR6 scope, X-51 to X-58 — A failed operation must leave the owner's index byte-identical and preserve staged work.
NOT MET. X-65, X-69, X-71, X-76.

5. Owner FR6 scope — Reconcile only a proven Studio-owned difference, without replacing the owner's staged version.
NOT MET. X-65, X-69, X-78.

6. GR-100, owner X-59 — Reserve every approved proposal before saving. A crash, unclear outcome or failed final database write must not make it applicable again.
MET in the tested single-service database, restart and rollback cases. The presentation and recovery classification need attention under X-75.

7. GR-093, GR-097, GR-098 — Do not report a save or a restore as verified when the disk or ledger differs from the saved result.
NOT MET. X-64, X-72.

8. DV-071 and the owner's FR6 instructions — Failures must give accurate recovery guidance, preserve the evidence and offer a fix only when the record exists.
NOT MET. X-70, X-73, X-74, X-80.

9. X-54 — The recovery record must contain every planned file, including an uncertain or untouched path.
MET in the changed record-building code and the revised tests. This does not protect unplanned files overwritten by the initial restore.

10. D-026 — No live-server operation, no facts database rebuild or unapproved server-copy write.
MET in the inspected production diff as regards the live server and facts database. The working-copy write protection fails X-64. I used isolated synthetic repositories for execution.

11. D-016, GR-101, CLAUDE.md — No hard-coded mod, item or map behaviour, and no removal of nominal-zero support.
MET for the FR6 production changes inspected. No new item-value limits or mod-specific behaviour were introduced.

12. D-028, D-029, D-032 — Review only, no implementation, no merge, no change to the owner's decisions.
MET.

13. Review routine, regression checks — Existing tests must stay meaningful, pass and prove their advertised guarantees.
NOT MET. X-76, X-77, X-79.

14. Review routine, Windows and browser acceptance.
NOT CHECKED. The owner and Claude still have their assigned checks.

FR5 RE-CHECK DISPOSITION

X-51 — Ordinary failure cleanup improved. Successful reconciliation still has X-65. The supposed ancestor case in the matrix is deficient.
X-52 — Private staging improves ledger isolation. The matrix uses the wrong ledger ID. X-66 remains.
X-53 — Static staged mode protection is present. It cannot prevent a later change between read and update.
X-54 — All planned files are recorded. Confirmed in code.
X-55 — Ordinary unreadable-index failure cases pass. No blanket byte-identical guarantee.
X-56 — Missing and empty index cases improve under the private index. Concurrent changes and preflight are outside the matrix.
X-57 — The dangerous recovery command route was removed. Cleanup ownership still needs X-66 and X-73.
X-58 — Case-only edge remains open.
X-59 — The persistent proposal reservation protects the tested routes. X-75 remains.
X-60 — In-memory record construction failure is covered. Actual database persistence failure is not. X-74.
X-61 — Still open. X-79.
X-62 — The obsolete startup repair comments were removed. Other outdated index and recovery comments remain.
X-63 — The forward branch movement uses compare-and-swap. The reconciliation race and reverse movement remain reproducible. X-65 and X-68.

OWNER ACTIONS

1. I recommend withholding FR6 acceptance and the proposed merges pending the blockers and another focused reproduction run.
2. Decide the remaining timing and ownership questions individually after the fixes. A timing-dependent reproduction that actually destroys work is still classified as a blocker here.
3. Keep DV-072 proposed until the failure text and locked-proposal behaviour agree with the implementation.
4. Review the private-index write-site approval together with the deletion scope in X-67.
5. Decide whether pre-change Git instructions remain permissible. The current absolute wording does not match the implementation.
6. Require a green head-specific test run on both platforms and the outstanding Windows and browser evidence.

END OF PART 1 of 3

PART 2 of 3
FR6 — FINDINGS AND RECOVERY DETAIL

Paths below are relative to packages/service unless otherwise stated. Reproduction scripts are in Part 3. All experiments used temporary repositories created by the project's test helpers.

X-64 — BLOCKER — Rollback destroys outside working-file edits

src/batch/rollback.ts:107-143, especially 109, 124 and 141.

Reproduced twice.

1. Apply the AlphaItem change, nominal 15 to 30.
2. Restore studio/B-0001-before.
3. In the existing beforeStart hook, write the string "unsaved" into TYPES_PATH.
4. Repeat from a fresh repository, writing "unsaved" into MARKET_PATH instead.
5. Inspect the file after rollback and the restoreVerified result.

Both runs returned true. Both outside edits disappeared. The second file had no change in the rollback plan.

The initial clean check precedes the hook, history checks, plan calculation, tagging and private-index creation. Git restore then covers the entire managed roots. The new private index does not protect those working files.

Likelihood: Plausible whenever an editor, sync tool or other program writes during restore. The interval includes multiple processes and can be longer on Windows.

Consequence: Irrecoverable uncommitted work can disappear. The owner receives a verified result. An unrelated file can be affected.

Recommendation: Restore only the reviewed paths. Check each current file against its exact expected starting state immediately before replacing or deleting it. Preserve an unexpected version and stop. Add both reproductions, including the unchanged file, as permanent tests.

This is a surviving earlier risk exposed in the FR6 restore path.

X-65 — BLOCKER — The owner's staged draft is overwritten

src/batch/commit.ts:66-100.

Reproduced.

1. Start a normal successful apply.
2. Allow the real owner-index ls-files -s -z query to finish.
3. Before returning that result to reconcileIndex, save the working bytes, stage a distinct draft containing "only staged", then restore the working bytes.
4. Allow reconciliation to continue.
5. Read the staged blob with git show :<path> in the temporary repository.

Expected "only staged". Received Studio's XML.

The read says the entry is unchanged. Later update-index writes using that obsolete answer. Its own Git lock protects only the update process. It does not protect Studio's preceding ownership decision.

Likelihood: Low per individual save, credible with concurrent staging and slower Git calls. Larger repositories increase the window.

Consequence: The sole ordinary reference to a staged draft is discarded. Recovering an otherwise unreachable Git object is not an acceptable recovery procedure.

Recommendation: Make ownership comparison and installation one protected operation. Re-read under exclusive index ownership and abandon an update when the owner has changed the entry or the underlying index. Do not simply add another unprotected check.

X-66 — BLOCKER — Replacement ledger files are deleted

src/batch/batch.ts:209 and src/batch/rollback.ts:280.

Reproduced for B-0001 and R-0001.

1. Reach beforeCommit, after Studio has created its ledger file.
2. Replace that file with the bytes "owner".
3. Throw an error from the hook.
4. Check the replacement file after automatic recovery.

Both files were absent. Both existence assertions failed.

The automatic paths remove the ledger file by pathname. fix.ts has a substantially better identity check, but the earlier cleanup has already deleted the replacement.

Likelihood: Uncommon in ordinary operation. Credible during concurrent maintenance, a merge tool, sync activity or a second writer.

Consequence: A replacement file with content Studio never owned is permanently lost. The ledger is particularly sensitive because History relies on it.

Recommendation: Apply the same identity and content ownership rules to automatic recovery and manual repair. Treat an unexpected replacement as conflict evidence. Preserve it and the recovery point.

X-67 — BLOCKER — A filename prefix is treated as deletion authority

src/batch/commit.ts:34-41, sweepStale.

Reproduced.

1. In the temporary Git directory create studio-index-backup with contents "owner".
2. Give it a modification time older than ten minutes.
3. Perform an ordinary successful apply.
4. Check its existence.

The file was deleted.

The sweep accepts every name beginning studio-index-. It does not require Studio's generated filename structure, a record establishing ownership, or evidence that a worker is dead. An active operation stalled for ten minutes is also not protected by the age test.

Likelihood: Low for unrelated names, higher if a person makes a backup using Studio's prefix or a long-running process is suspended.

Consequence: Unapproved deletion of an owner's backup or an index currently in use.

Recommendation: Restrict cleanup to demonstrably owned files in a dedicated location. Preserve ambiguous files. Age alone must not establish ownership or inactivity.

X-68 — BLOCKER — Undo overwrites a later branch movement

src/batch/batch.ts:103-108, src/batch/rollback.ts:262-279, src/batch/recovery.ts:85-95.

Reproduced on rollback.

1. Save an ordinary batch.
2. Prevent creation of R-0001-after.
3. Let the rollback reach its final soft reset after Studio checked HEAD.
4. Immediately before the reset, move HEAD independently to the original initial commit.
5. Continue the reset and compare HEAD with the independently selected commit.

The resulting commit differed from the owner's selection.

The check and reset are separate operations. Rollback even restores working files between those operations. An intervening commit or branch movement can be displaced.

Likelihood: Low during ordinary solo use. Credible when Git recovery, switching, another tool or another process overlaps a failed save.

Consequence: The owner's branch selection or new history can be displaced and working files can disagree with the intended branch. A reflog may permit recovery, but the operation should not require it.

Recommendation: Use a conditional reference update tied to the recorded branch and exact commit being undone. Re-check branch identity. Stop safely on disagreement. fix.ts already demonstrates the expected-old-value pattern.

X-69 — SHOULD FIX — Healing mistakes a deliberate staged reversal for an interruption

src/batch/commit.ts:108-119, batch.ts:117, rollback.ts:89 and 107.

Reproduced.

1. Complete a successful Studio apply.
2. Stage only the previous version of TYPES_PATH from HEAD^, leaving the working file at the saved version.
3. Call healIndex.
4. Inspect git diff --cached --name-only.

The staged reversal disappeared. The same helper runs on restore preview before the staged-work refusal.

A matching subject and a parent-version entry do not prove an interrupted reconciliation. After a completely successful save, an intentional reversal has the same shape.

Likelihood: Moderate for an owner who uses Git to select or revert individual changes.

Consequence: Loss of staging intent, including from opening a preview. The previous bytes remain in history in this reproduction. A subsequent save may proceed despite the owner's deliberate staged change.

Recommendation: Heal only a durably recorded incomplete reconciliation. Never infer ownership solely from a commit title and matching ancestor bytes. A preview should not silently rewrite the index.

X-70 — SHOULD FIX — Fix reports success with the failed rollback still staged

src/batch/commit.ts:108-119, rollback.ts:89, fix.ts:138-170 and 192-215.

Reproduced.

1. Apply B-0001.
2. Prevent the R-0001-after tag and lock the branch at the retry, leaving the rollback commit and a failure record.
3. Remove the locks.
4. Invoke healIndex, as a restore preview would.
5. Preview and execute fixFromSnapshot with the real failure record and token.
6. Inspect the staged paths.

Fix returned successfully. The two staged paths were TYPES_PATH and studio/ledger/R-0001.json.

Healing brought the index to the unfinished rollback. Fix took back the commit, restored the working copy, assumed the index still represented the original snapshot and reported an empty staged list.

Likelihood: Plausible after a difficult failure when the owner explores History before selecting the fix.

Consequence: The owner can accidentally recommit the failed restore and its ledger, or encounter a blocked next save after being told repair succeeded.

Recommendation: Never heal an unresolved failed operation as though it were a completed save. Coordinate persisted recovery state, reconciliation and fix. Verify the resulting index without deleting unrelated owner changes.

X-71 — SHOULD FIX — Failure does not guarantee an unchanged owner index

src/batch/git.ts:106, api/service.ts:232-241, batch.ts:98 and 225-236, rollback.ts:177-196.

Three reproductions or observations:

A. Change only the managed file's modification time, keeping identical bytes. Hash .git/index before a run which throws at beforeCommit. The final hash differed. Ordinary Git status may refresh the real index.

B. Lock the after-tag and then the branch at beforeTagRetry. The failed apply changed the index hash. undoOwnCommit explicitly calls reconciliation on its failure path.

C. Replace the working file at beforeCommit after private staging. The apply correctly threw external-change, but the real index already matched the new commit. The expected parent-version staged difference was absent.

Likelihood: A is commonplace. B is uncommon. C is credible with externally edited files.

Consequence: The advertised invariant is false. A can be metadata-only. B and C can change staged content and expose X-65. This distinction matters when deciding the intended contract.

Recommendation: Suppress optional index writes during observation and define an explicit durable boundary for reconciliation. Do not claim a fully verified success before the required read-back checks.

X-72 — SHOULD FIX — Rollback misses ledger drift

src/batch/rollback.ts:178-198 and 237-245.

Reproduced. Apply B-0001, then restore its before snapshot. In afterTag replace studio/ledger/R-0001.json with "bad". The rollback returned restoreVerified true.

The final managed-root comparison excludes the ledger. commitIsExact examines committed bytes. Batch apply separately checks the working ledger, but restore does not.

Likelihood: Low, with the same outside-writer conditions as X-66.

Consequence: Verified restore with an unusable or misleading on-disk History record.

Recommendation: Verify the ledger on disk against the expected canonical bytes before reporting success. Name it in the drift response and preserve the outside version.

X-73 — SHOULD FIX — Automatic cleanup deletes an unowned tag

src/batch/recovery.ts:139-143.

Reproduced. At beforeCommit create studio/B-0001-after independently, then throw. The tag disappeared.

At this point Studio has not created an after-tag. The cleanup nevertheless deletes tags by matching name. The manual fix has a conditional tag deletion mechanism, but automatic cleanup does not.

Likelihood: Low, mainly concurrent recovery or another Git operation.

Consequence: Loss of a reference and potentially its recovery evidence. My reproduction used an existing commit and did not destroy that commit.

Recommendation: Record which refs Studio actually created. Delete only those refs with their expected object IDs. Preserve unexpected refs.

X-74 — SHOULD FIX — Fix button promised without persisted record

src/batch/failure.ts:56-66 and src/api/service.ts:422-423.

Reproduced through the API. Make a recovery failure with the before-tag left locked, and make Store.saveFailure throw.

The response contained restore-failed and the sentence saying the Fix this for me button can check everything again. There was no fixId.

The FR6 unit test covers record construction throwing. It does not cover persistence after construction. The service swallows the persistence error and sends the earlier promise.

Likelihood: Plausible with disk space, database locks or storage failure, especially during recovery.

Consequence: The owner is directed to a control which cannot appear and may restart expecting the record to survive.

Recommendation: Add the promise only after storage succeeds. On storage failure return the unavailable wording and retained snapshot instructions.

X-75 — SHOULD FIX — A locked proposal is presented as an ordinary stale one

src/api/service.ts:57-61 and 221-225.
packages/ui/src/proposals/ProposalsScreen.tsx:120 and 159-163.

Read only for the UI. The underlying locked-state API cases ran.

After a crash or failed final database write, service.ts maps applying to stale. The existing stale panel says the files changed and offers Make it again. That action creates another proposal from the original request and rejects the old one.

A crash before writing need not have changed the files. After a successful unrecorded commit, the guidance elsewhere tells the owner not to make another proposal.

Likelihood: Every time the locked status reaches this panel.

Consequence: Conflicting guidance and accidental duplicate work. The old proposal ID remains protected. A new proposal still requires approval.

Recommendation: Distinguish uncertain-save locks in the response and provide accurate History/discard guidance. Do not present a routine remake action as the recovery instruction for an uncertain save.

END OF PART 2 of 3

PART 3 of 3
FR6 — REMAINING FINDINGS, EVIDENCE AND APPENDIX

X-76 — SHOULD FIX — Recovery matrix coverage is overstated

test/fr5-fixes.test.ts:76-111.

Read only, confirmed against the passing test file.

The supposed ancestor is server-copy/extra, unrelated to TYPES_PATH. The supposed descendant is server-copy/zz/draft, also unrelated. The staged ledger is B-0002.json, while these operations write B-0001.json or R-0001.json.

For rollback, startedAt is assigned head() after the operation. The later assertion compares the current HEAD to itself. mine starts at null, so mine !== undefined does not establish that the injection ran.

Likelihood: Certain test weakness.
Consequence: Green tests can conceal broken ownership and rollback cleanup.
Recommendation: Construct actual path collisions in the index, establish the real ledger ID and capture HEAD after setup but before rollback. Require a separate injected boolean. Add preflight, between-read-and-update, after-tag, failed undo and heal-then-fix phases.

X-77 — SHOULD FIX — Two existing tests fail

test/failure-guards.test.ts:56-68.
test/long-batch.test.ts:187.
src/batch/commit.ts:44-50.

Reproduced in both the broad run and a focused rerun.

Lock .git/refs/heads/main.lock. Both tests still expect /git commit/. The new implementation returns "Git history moved while Studio was saving" followed by the lock error. HEAD need not move at all.

Likelihood: Certain in this test environment. Real lock contention is plausible.
Consequence: Red safety tests and a misleading diagnosis. One test stops before its cleanup assertions.
Recommendation: Distinguish a genuine expected-commit mismatch from lock or I/O failure. Test the actual failure category and all cleanup invariants. Do not merely remove the failing assertions.

X-78 — SHOULD FIX — Reconciliation can fail silently

src/batch/commit.ts:94-105, batch.ts:225, rollback.ts:177.

Read only and confirmed by the existing locked-index success test.

reconcileQuietly treats every non-null result as success, including left entries. After exhausted retries it returns false. Callers ignore that result. Multiple update-index commands may have partly completed. Healing requires the same qualifying HEAD later.

Likelihood: Plausible with Windows locks, long paths or a large index.
Consequence: The owner can be told a save succeeded while an old staged reversal remains ready for another Git commit. The report's promise that the next operation always finishes it is too strong.
Recommendation: Distinguish intentionally preserved staged work, pending reconciliation and failure. Persist unfinished work and give a visible accurate warning.

X-79 — NOTE — Pinned history test gap

test/c2-speed.test.ts:98-113. Read only. X-61 remains open.

The test rejects literal HEAD but does not positively require the pinned object ID everywhere. The quiet difference check also remains outside the stated coverage.

Likelihood: Future regression.
Consequence: A moving-history error could pass the test.
Recommendation: Assert the expected commit argument for every relevant operation, including the missing-tag search and quiet comparison.

X-80 — NOTE — Commands and stale descriptions remain

src/batch/git.ts:125,135-136, fix.ts:1-6,170,192, recovery.ts:140, api/service.ts:422.

Read only. Sparse, skip-worktree and assume-unchanged refusals still give terminal commands. Several comments still describe checking or cleaning the owner's index, or commands surviving record failure.

Likelihood: Certain when these refusal paths are reached.
Consequence: The absolute wording in proposed DV-072 does not describe all refusal messages. Maintenance comments contradict the implementation.
Recommendation: Owner to decide the pre-change exception. Align comments and the approved wording.

X-81 — NOTE — Case-only index paths

src/batch/commit.ts:66-94. Read only.

The map, prefix and ancestor comparisons are case-sensitive. Windows filesystem alias behaviour was not reproduced here.

Likelihood: Low under ordinary naming, credible after case-only renames.
Consequence: Uncertain classification of overlapping staged paths.
Recommendation: Test case variants on a Windows disposable checkout. Preserve ambiguity rather than assuming ownership.

CLAIMS TABLE

Builder claim | Independent result
43 prototype checks passed | Results file present. Count reported, not independently rerun.
Private index for save and restore | Confirmed, including commit-tree and conditional forward update-ref.
Owner's index untouched on every failure | Contradicted by X-71.
Only safe entries reconciled | Static cases pass. Contradicted by X-65 and X-69.
Never creates or empties owner's index | Static missing-index test passes. Concurrent removal not established.
Fixed number of Git calls | Incorrect literally. Diff and updates are chunked, including batches of 40 updates.
Reconciliation safely resumed | Ordinary lock test passes. X-70 and X-78 limit that assurance.
Commit hooks bypassed | Ordinary pre-commit hook test passes. Reference-transaction hooks still execute.
Apply disk drift detected | Reproduced external-change with the commit retained.
Restore disk drift detected | Managed-file checks present. X-64 and X-72 remain.
No recovery index cleanup | Direct cleanup removed. Failed-commit reconciliation still writes it.
Every planned path recorded | Confirmed in both failure builders.
No commands | Recovery command recipes removed. Pre-change exceptions remain.
Fix offered only with a record | Contradicted at database persistence by X-74.
Applying persisted before save | Confirmed in code and FR6 tests.
Crash/restart/rollback lock | Tested cases pass. Crash simulation uses stored state, not a physical power cut.
Clean failure returns Approved | Tested ordinary cases pass. repoState uses fallbacks for unreadable observations.
DV-072 proposed | Confirmed proposed, not approved.
Private write site registered | Present. X-67 concerns its deletion scope.
2976 tests, 2974 passed | Baseline present. Green result not reproduced.
Type check passed | Reproduced.
66 click-through checks | Reported, not verified.
40 recovery cases | Executed through passing FR5 file. X-76 qualifies the coverage.
18 FR6 tests | Passed.
Approximately 40 rewrites | Substantial changed coverage confirmed. Exact count not independently established.
Ten mutations caught | Builder's individual runs unverified. Five independent mutations caught.
Windows retry improvements | Code present. Windows execution unverified.
X-61 and case edge outstanding | Confirmed.
No journal or split | Consistent with the implementation.

TEST EVIDENCE

Node v24.22.3. Git 2.56.1. Existing installed dependencies used.

I made a separate git archive of the selected code, tests, scripts and records in /tmp/fr6, excluding the protected working files and facts database. This was necessary under the owner's stricter no-touch instruction. A second scratch copy held experiments.

npx --no-install tsc --noEmit -p .
Exit 0.

npx --no-install vitest run --maxWorkers=6
Initial sandbox attempt encountered spawnSync git EPERM.
Authorised rerun:
Test Files 10 failed | 92 passed | 1 skipped (103)
Tests 5 failed | 1944 passed | 15 skipped (1964)

The missing real-file suites could not collect their normal cases. The baseline guard therefore failed. The five executed failures comprised the two X-77 cases, two no-repository History expectations and a timing assertion. The timing test passed on focused retry. Both History expectations still failed. I did not establish that those two are FR6 regressions.

npx --no-install vitest run fr5-fixes fr6-fixes failure-guards long-batch --maxWorkers=3
Test Files 2 failed | 2 passed (4)
Tests 2 failed | 84 passed (86)
Both failures were X-77. Both FR5 and FR6 files passed.

MUTATIONS

Each made separately in the scratch commit.ts.
Mutation | Result
Remove old-entry ownership guard | Caught, staged version assertion.
Disable missing-index guard | Caught, unexpected index creation.
Disable fileAbove guard | Caught, file/directory update failure.
Remove expected parent from update-ref | Caught, moved branch unexpectedly succeeded.
Disable healIndex reconciliation | Caught, stale staged difference remained.

Mutation script, from /tmp/probe:

```
set -e
f=packages/service/src/batch/commit.ts
for spec in 's/cur !== d.was/false/|staged version' 's/!existsSync/false \&\& !existsSync/|never creates' 's/|| fileAbove/|| false/|ancestor' 's/, made, parent\]/, made]/|compare-and-swap' 's/if (paths.length)/if (false)/|interrupted update'; do
sed "${spec%|*}" /tmp/fr6/$f >$f
npx --no-install vitest run fr6-fixes -t "${spec#*|}" >/tmp/mo 2>&1 || true
grep -E 'Tests  |AssertionError|Error:' /tmp/mo |head -2
done
cp /tmp/fr6/$f $f
git diff --no-index /tmp/fr6/$f $f
```

Restored comparison empty. Project git diff --exit-code -- packages scripts docs empty.

REPRODUCTION AND FUZZ APPENDIX

Create packages/service/test/probe.test.ts in the disposable copy with the first 27 lines of fr6-fixes.test.ts, which supply its existing imports, fixture constructors, cleanup and assertions. Append the following test bodies. The ownership tests intentionally assert the safe result; their failures are evidence.

```ts
import * as G from '../src/batch/git'
const p=TYPES_PATH
const save=(r:any,h={})=>apply(r,[typesChange(r,'AlphaItem',30,20)],h)
const back=(r:any,h={})=>rollbackTo({repoRoot:r.root,managedRoots:MANAGED,target:'studio/B-0001-before',testHooks:h})
it('race',async()=>{
 const r=fresh(),fn=G.git
 let hit=false
 vi.spyOn(G,'git').mockImplementation(async(a,b,c)=>{
 const x=await fn(a,b,c)
 if(b[0]=='ls-files'&&b[1]=='-s'&&!c?.env&&!hit){
 hit=true;const good=r.read(p);r.write(p,'only staged')
 r.git('add',p);r.write(p,good)
 }
 return x})
 await save(r);expect(hit).toBe(true)
 expect(r.git('show',':'+p)).toBe('only staged')
})
it('heal',async()=>{
 const r=fresh();await save(r)
 r.git('restore','--staged','--source=HEAD^',p)
 await healIndex(r.root)
 expect(r.git('diff','--cached','--name-only').trim()).toBe(p)
})
for(const f of [p,MARKET_PATH])it('late '+f,async()=>{
 const r=fresh();await save(r)
 const x=await back(r,{beforeStart:()=>r.write(f,'unsaved')})
 console.log(x.restoreVerified)
 expect(Buffer.from(r.read(f)).toString()).toBe('unsaved')
})
it('refresh',async()=>{
 const r=fresh(),t=new Date(100000)
 utimesSync(join(r.root,p),t,t)
 const i=join(r.root,'.git/index'),h=sha(i)
 await caught(save(r,{beforeCommit:()=>{throw Error('stop')}}))
 expect(sha(i)).toBe(h)
})
it('sweep',async()=>{
 const r=fresh(),f=join(r.root,'.git/studio-index-backup')
 writeFileSync(f,'owner');utimesSync(f,1,1)
 await save(r);expect(existsSync(f)).toBe(true)
})
it('ledger',async()=>{
 const r=fresh();await save(r)
 const x=await back(r,{afterTag:()=>r.write('studio/ledger/R-0001.json','bad')})
 expect(x.restoreVerified).toBe(false)
})
it('lock',async()=>{
 const r=fresh(),i=join(r.root,'.git/index')
 let h
 await caught(save(r,{beforeCommit:()=>{
 lock(r,'.git/refs/tags/studio/B-0001-after.lock');h=sha(i)
 },beforeTagRetry:()=>lock(r,'.git/refs/heads/main.lock')}))
 expect(sha(i)).toBe(h)
})
it('fuzz',async()=>{
 let s=5422
 for(const autocrlf of [true,false]){
 const r=makeRepo({autocrlf,attributes:true});repos.push(r)
 const h=[p,MARKET_PATH].map(x=>sha(join(r.root,x)))
 const old=r.git('rev-parse','HEAD').trim()
 const x=await save(r)
 for(const a of ['', '-', '3.2', 'abc', '9'.repeat(9999), '\0\n',
 ...Array.from({length:10},()=>String(s=s*16807%2147483647))]){
 r.write(p,a);r.git('add',p);const b=r.git('ls-files','-s',p)
 await reconcileIndex(r.root,old,x.commit,[p])
 expect(r.git('ls-files','-s',p)).toBe(b)
 }
 r.git('restore','--staged','--worktree',p);await back(r)
 expect([p,MARKET_PATH].map(x=>sha(join(r.root,x)))).toEqual(h)
 }
})
it('db',async()=>{
 const g=await makeRig();rigs.push(g)
 const id=(await g.post('/api/proposals',{kind:'types',file:API_TYPES,name:'Ratio',nominal:30})).body.id
 await g.post('/api/proposals/'+id+'/approve',{})
 lock(g.repo,'.git/refs/tags/studio/B-0001-before.lock')
 vi.spyOn(Store.prototype,'saveFailure').mockImplementation(()=>{throw Error('db')})
 const fn=G.git
 vi.spyOn(G,'git').mockImplementation(async(a,b,c)=>{
 if(b[0]=='tag'&&b[1]=='studio/B-0001-before')
 unlock(g.repo,'.git/refs/tags/studio/B-0001-before.lock')
 const x=await fn(a,b,c)
 if(b[0]=='tag'&&b[1]=='studio/B-0001-before'){
 lock(g.repo,'.git/refs/tags/studio/B-0001-before.lock');throwLater=true
 }
 if(throwLater&&b[0]=='read-tree'){throwLater=false;throw Error('stop')}
 return x})
 let throwLater=false
 expect((await g.post('/api/batches',{proposalIds:[id]})).body.error).toEqual({})
})
it('undo',async()=>{
 const r=fresh(),old=r.git('rev-parse','HEAD').trim()
 await save(r);const fn=G.git
 vi.spyOn(G,'git').mockImplementation(async(a,b,c)=>{
 if(b.includes('--soft'))r.git('update-ref','HEAD',old)
 return fn(a,b,c)})
 lock(r,'.git/refs/tags/studio/R-0001-after.lock')
 await caught(back(r));expect(r.git('rev-parse','HEAD').trim()).toBe(old)
})
it('drift',async()=>{
 const r=fresh()
 const e=await caught(save(r,{beforeCommit:()=>r.write(p,'outside')}))
 expect(e.code).toBe('external-change')
 expect(r.git('diff','--cached','--name-only').trim()).toBe(p)
})
for(const k of ['B','R'])it('replace '+k,async()=>{
 const r=fresh(),f='studio/ledger/'+k+'-0001.json'
 if(k=='R')await save(r)
 await caught((k=='R'?back:save)(r,{beforeCommit:()=>{
 r.write(f,'owner');throw Error('stop')}}))
 expect(r.exists(f)).toBe(true)
})
it('tag',async()=>{
 const r=fresh(),f='studio/B-0001-after'
 await caught(save(r,{beforeCommit:()=>{r.git('tag',f);throw Error('stop')}}))
 expect(r.git('tag','-l',f).trim()).toBe(f)
})
it('fixed',async()=>{
 const r=fresh();await save(r)
 lock(r,'.git/refs/tags/studio/R-0001-after.lock')
 const err=await caught(back(r,{beforeTagRetry:()=>lock(r,'.git/refs/heads/main.lock')}))
 unlock(r,'.git/refs/heads/main.lock')
 unlock(r,'.git/refs/tags/studio/R-0001-after.lock')
 expect(err.recovery).toBeTruthy()
 await healIndex(r.root)
 const F=await import('../src/batch/fix')
 const o={repoRoot:r.root,managedRoots:MANAGED}
 const v=await F.previewFix(o,err.recovery)
 await F.fixFromSnapshot(o,err.recovery,v.token)
 expect(r.git('diff','--cached','--name-only')).toBe('')
})
```

Commands used:
npx --no-install vitest run probe.test
Then filtered reruns with -t 'fuzz|db', -t '^db$|^undo$|^drift$' and -t '^replace|^tag$|^fixed$'.

Key outputs:
Initial eight safety assertions failed. Both late-edit restores printed true. The fuzz test passed, preserving 32 distinct static-index trials across both autocrlf settings. Synthetic CRLF XML and LF JSON hashes matched after rollback. The DB diagnostic returned restore-failed with a button promise and no fixId. Undo changed the independently selected HEAD. Both replacement files and the outside tag disappeared. Fixed returned with TYPES_PATH and R-0001.json staged.

The fuzzing was targeted at staged content and exact restoration. It was not exhaustive request-body or operating-system fuzzing.

RECORDS SCRIPT

```python
from pathlib import Path
import re
d=Path('docs')
f=[d/'charter.md',d/'design/design-register.md',
 *[d/'records'/f'{n}.md' for n in ('requirements-register','milestone-plan','current-state','owner-actions')],
 next(d.glob('reports/*fr6.md'))]
s=[x.read_text() for x in f]
for i in sorted(set(re.findall(r'\b(?:DV|R|D|M|A|P)-\d+',s[-1]))|set('D-019 D-026 D-032 R-007 R-008 R-038 DV-071'.split())):
 print(i,''.join('+' if i in x else '-' for x in s))
print([x[-30:] for x in s[1].splitlines() if x.startswith('| DV-072')])
```

Output in file order above:
D-019 ++++---
D-026 +++++--
D-032 +---+++
DV-071 -+---+-
DV-072 -+---++
R-007 +-++++-
R-008 +-++---
R-038 +-+----
['s of 18 Dec 2026. | PROPOSED |']

This checks presence and the proposal status. It does not prove semantic agreement. DV-072 remains proposed. X-74 and X-75 contradict its described behaviour.

SECOND PASS AND SCOPE

Same reviewer, separate fault-only pass using the production diff, CLAUDE.md and charter. The first pass concentrated on index ownership, rollback writes, proposal persistence, matrix coverage and regression failures. The further cleanup comparison identified the replacement ledger and tag ownership gaps, and the mismatch between healing and manual repair. Those were independently exercised. No additional reviewer was started.

Check proposed: automatically test the real collision paths, the compare/write interval, identity-checked deletion, missed persistence and heal-before-fix sequence. These repeated recovery defects are mechanical enough to guard.

Lifecycle read-only except where API tests ran:
Switch file or screen, close tab, reload and Back do not clear the persisted applying state. Restart and rollback were exercised. Duplicate application is refused on the tested locked ID. An unclear service failure leaves it stale. The stale screen offers remake under X-75. Restore preview can itself change staging under X-69. Browser history, keyboard and navigation behaviour were not executed.

No new numeric input, UI layout, screenshots, nominal rules or mod adapter were introduced by this scoped step. Unrelated parked Economy interactions were not rerun. The full manual parked-items and review-misses audit remains outstanding.

WINDOWS OWNER CHECKS — DISPOSABLE COPY ONLY

1. Repeat save and restore with CRLF, non-ASCII paths and long directories. Check bytes and staged paths.
2. Repeat with a Git client holding the index and antivirus delaying file release. Check for a warning and incomplete reconciliation.
3. Stage a deliberate prior version, open History restore preview and cancel. Check that staging survives.
4. Try case-only names and file/folder replacement in a throwaway repository.
5. Stop the service between reservation and final recording. Restart, inspect History, then restore and verify the old proposal remains unusable.
6. After a failed restore with a retained record, open preview before fixing. Check both staged changes and History after repair.

WHAT I CHECKED

- Exact detached revision, main review instructions, FR6 diff, relevant charter and decision rules, records and test changes.
- Type check passed. Broad and focused suites produced the counts above. Five independent mutations caught.
- Synthetic recovery, staging races, outside file changes, tag and ledger ownership, proposal persistence, disk drift and rollback hashes.
- git diff confirmed no retained project source, script or documentation edits. No project commit, push, named branch creation, PR or approval.

WHAT I COULD NOT CHECK

- A complete green full-suite count. The protected files were deliberately excluded. Two FR6-related failures and two History failures remain reproducible here.
- Real server-copy bytes, real mods, owner database, live server, Windows, browser screenshots and head-specific CI. The owner's safety restrictions and review division apply.
- Physical power loss, all multi-process schedules, case-insensitive filesystem behaviour, complete request fuzzing and every historical parked item.
- The builder's original prototype, ten mutation runs and click-through counts independently.
- A complete line-by-line independent audit of every historical record and all 940 lines of the archived FR5 review. The scoped review concentrated on the FR6 implementation and relevant evidence.

Approximately six minutes of execution and investigation, plus preparation of this report. Environment obstacles included the initially missing revision, sandbox Git execution denial and a temporary cloud disconnection. The test logs were recovered.

FINAL RECOMMENDATION

Do not accept FR6 as meeting the stated safety guarantees yet. Preserve the private-index improvement and correct the demonstrated ownership, restoration, recovery and verification failures before the next acceptance review.

END OF PART 3 of 3
