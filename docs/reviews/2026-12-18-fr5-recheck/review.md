PART 1 of 4
FR5 SHORT DEEP RE-CHECK — 4 PARTS
18 December 2026

VERDICT: FIXES NEEDED BEFORE MERGE.

Commit: 658d7e27192a4a857172b75856ca714a20a90795
Branch: claude/project-thread-baijmu
Base: faac6cf0210dea7b9d86678017348825a3ac8e95
Scope: FR5 only, including regressions caused or exposed by its changes.

Tier: DEEP. The 21-file diff changes five service source files, including the recovery, rollback and ledger implementation.

The start-up repair has been removed successfully. The missing-tag lookup now uses the pinned commit. The earlier ordinary recovery reproductions are substantially improved.

However, I found further cases where Studio discards staged work, releases the recovery snapshot despite unresolved ownership, or provides commands that cannot safely finish the recovery. I also reproduced a case where “Fix this for me” destroys a staged change that the new clean-up correctly protected.

I recommend another focused fix round before merging. I have not approved, merged or changed the project.

FINDINGS LIST — MOST SERIOUS FIRST

X-51 BLOCKER — A rollback clean-up can discard an owner's staged file at the parent of a path that the rollback deleted.
X-52 BLOCKER — The unconditional ledger reset and removal can discard an owner's staged draft, working draft or staged descendant.
X-53 BLOCKER — “Fix this for me” can reset a staged file mode that FR5 correctly identified as unproven.
X-54 BLOCKER — The recovery record can omit an unproven staged draft or deletion, allowing “Fix this for me” to release the snapshot without resolving it.
X-55 BLOCKER — An unreadable index discovered during read-back, including a rollback with no managed file differences, can still produce reset and snapshot-deletion commands.
X-56 BLOCKER — A missing index can be mistaken for the rollback's intended deletion, allowing the snapshot to be released with other tracked files staged for deletion.
X-57 SHOULD FIX — The printed commands can leave a file ignored through core.excludesFile on disk and delete the snapshot.
X-58 SHOULD FIX — A differently capitalised staged path or descendant can evade the ownership check and allow snapshot release.
X-59 SHOULD FIX — A committed-but-not-recorded proposal becomes approved and applicable again after rollback restores its original bytes.
X-60 SHOULD FIX — Recovery can promise a “Fix this for me” button even when the unreadable index prevented Studio from creating its recovery record.
X-61 NOTE — The pinned-commit test still permits an implicit HEAD lookup and does not cover the plan's quiet difference check.
X-62 NOTE — Obsolete comments in service.ts still describe a start-up repair that has been removed.
X-63 NOTE — An owner edit arriving between the index ownership read and the reset can still be discarded or included in a printed reset command.

X-63 overlaps the previously accepted timing risks. I have kept it separate from the deterministic failures above and have not treated it as a new independent merge blocker.

RESULTS FOR X-39 TO X-50

X-39 — PARTLY
The exact staged-descendant reproduction is fixed. A staged child below server-copy/Extra survives, Studio reports “cannot prove”, the before tag remains and no command is printed. The reverse file/directory relationship still loses staged work. The ledger path also bypasses this protection. See X-51 and X-52.

X-40 — PARTLY
The apply executable-bit test and failed rollback mode-read test pass. The initial clean-up now compares the target commit's mode during rollback. The subsequent fix can use a different mode and discard the protected entry. See X-53.

X-41 — PARTLY
An indexEntries rejection on a normal managed-file rollback now stops the clean-up. A genuinely malformed index also stopped my ordinary apply test. The zero-file rollback, late read failure and missing-index cases remain. See X-55, X-56 and X-60.

X-42 — FIXED
Both relevant differences in inspectLeft now specify --no-renames. The original deletion hidden by rename detection was reported, the snapshot remained, and the unrelated staged copy survived. Removing --no-renames from the cached difference failed the X-42 test.

X-43 — FIXED
The start-up repair and its invocation have been removed. I ran the supplied scenarios and independently committed the managed bytes first and their ledger record later. Restart did not mark the proposal applied. Replacing the record later also did not cause an applied status.

X-44 — FIXED
I made the ledger-only commit a shallow boundary. Restart still returned stale, with no applied status. There is no longer a start-up history search that can mistake the boundary for the originating commit.

X-45 — PARTLY
The .git/info/exclude reproduction is fixed. A configured excludes file is still missed because Studio and the printed Git commands use different ignore settings. Replaying the commands left the file and removed the tag. See X-57.

X-46 — FIXED for the reported introduced-file reproduction.
The introduced file with a staged draft and failed removal now produces the stop message, retains the draft and snapshot, and prints no command. I also checked that the failure record contains the introduced path when its removal is blocked. The separate recovery-record omission in X-54 occurs when the working bytes have already been restored.

X-47 — FIXED
The occupied ledger temporary filename combined with an external working-file edit retains the edit and omits the “no file was changed” sentence. The same kept.size condition is present on rollback. Removing the apply condition failed the test.

X-48 — FIXED
readLedgerWithHistory passes the pinned commit through ancestryReader and ancestryContext into git log. I removed the after tag and moved HEAD back. The pinned read returned B-0001 in effect. The ordinary HEAD read correctly reported unavailable history.

X-49 — PARTLY
The new test catches an explicit HEAD substitution. It still passes if the revision argument is omitted entirely, which makes Git use HEAD implicitly. It also passes if the quiet difference check uses HEAD. See X-61.

X-50 — FIXED
I counted 17 added FR3 tests and two added click-through tests against ffa11fc..6fbb363. That gives 2,884 + 19 = 2,903. The unconditional expect(true) test has gone. The FR3 report's earlier 2,902 figure describes the earlier run, while the corrected paragraph gives the head count.

Summary: 7 FIXED, 5 PARTLY, 0 NOT FIXED.

ACCEPTANCE CHECKLIST

Written before inspecting the implementation and builder's report, using the owner's scope, the charter, decision register, requirements, design entries and FR4 findings.

1. MET — Remove all start-up inference of applied status from Git and ledger records.
   Source: owner's decision of 18 December, X-43/X-44, GR-049 and GR-093.

2. MET — Explain that the batch was committed, identify it and its snapshots, direct the owner to History and make no promise of restart repair.
   Source: owner's decision, DV-068 and proposed DV-071.

3. NOT MET — Preserve every unproven index entry and do not release the recovery snapshot or offer an unsafe command.
   Source: owner's decision, X-39 to X-42 and X-45/X-46, GR-037, GR-046, GR-096 and GR-098.

4. NOT MET — The recovery action must refuse and name owner work that it cannot safely restore.
   Source: DV-066, DV-067 and proposed DV-071, GR-049 and GR-096.

5. MET — Do not say no file changed when a working file was deliberately left as somebody else's version.
   Source: X-47 and GR-093.

6. MET — Use the pinned commit for rollback ancestry, differences, file lists and missing-tag searches.
   Source: R-007, R-008, R-010, D-019 and D-026.

7. NOT MET — Prevent invalidated proposals from silently becoming applicable again.
   Source: GR-041 and GR-100. See X-59.

8. MET on synthetic files — Preserve LF and CRLF bytes and restore the original hash after rollback.
   Source: GR-099. Real-file verification remains outstanding under the owner's safety restriction.

9. NOT MET — Regression tests must prove the protections they claim, including pinned history.
   Source: GR-051, X-49 and review routine step 24.

10. MET for the inspected diff — No new live-server, facts database, mod-specific, map-specific or nominal-selection behaviour.
    Source: D-005, D-016, D-026 and the Non-negotiables.

11. NOT CHECKED — Windows execution, browser evidence, full real-file suite and owner acceptance.
    Source: review routine sections 6 and 7, GR-052 to GR-054.

OWNER ACTIONS

1. Keep the merge decision open until the deterministic recovery findings have been addressed.
2. Confirm the final wording of DV-071 after the recovery behaviour is corrected. Its current status is correctly PROPOSED.
3. Decide how an already committed proposal should be retired after a database failure, without reintroducing start-up inference. The current behaviour after rollback is demonstrated in X-59.
4. Have the Windows and browser checks completed on the corrected head. The numbered PC checks are in Part 4.

END OF PART 1 of 4

PART 2 of 4
DETAILED FINDINGS

All executable reproductions below used synthetic files in throw-away repositories made by the project's test helpers. The deliberate Git commits, index changes, tag changes and failure injections were confined to those temporary repositories.

Paths below are relative to packages/service/src unless otherwise stated. The executable probes are in Parts 3 and 4.

X-51 — BLOCKER
A staged parent file can be discarded when the clean-up resets a deleted child.

Where:
batch/recovery.ts:136-157, particularly 144, 149-156.
batch/fixstate.ts:stagedBelow.
batch/rollback.ts:254-271.

Reproduction:
1. Start a throw-away repository using makeRepo().
2. Add and commit server-copy/Extra/base.
3. Roll back to HEAD~1.
4. In afterRestore, create the ordinary file server-copy/Extra with contents “draft”.
5. Stage it, change its working contents to “work”, then throw an error.
6. Compare git diff --cached --name-status before and after clean-up.

Observed before:
A server-copy/Extra
D server-copy/Extra/base

Observed afterwards:
The cached difference was empty. The before tag was gone. The working parent remained as an untracked file. The staged “draft” was lost.

Why:
The lookup checks the exact child and entries below the child. It sees the child absent, which matches the rollback's intended deletion. It does not check whether a file has been staged at an ancestor. Resetting the child recreates an index tree containing that child, displacing the staged parent.

This was a stable staged entry before unstageOwned started. No simultaneous edit was needed.

Correction needed:
Include conflicting ancestor entries in the ownership decision for every reset path. Stop before a reset that would change such an entry. Apply the same protection to the subsequent fix and any recovery command.

X-52 — BLOCKER
The ledger is exempted from ownership checking even when it contains outside work.

Where:
batch/recovery.ts:124-127, 136-156, 230-235.
batch/batch.ts:209-210.
batch/rollback.ts:268-269.

Reproduction A:
1. Apply a normal synthetic types change.
2. In beforeCommit, replace studio/ledger/B-0001.json with “draft” and stage it.
3. Throw an error.
4. Inspect the index, working ledger and tags.

Observed:
The staged entry vanished. The working ledger was removed. No before tag remained.

Reproduction B:
1. Replace that ledger file with a directory containing a staged file named draft.
2. Fail the apply.
3. Repeat with .git/index.lock present during clean-up.

Observed:
Without the lock the staged descendant was discarded. With the lock the error contained a reset naming the ledger parent. The staged descendant remained exposed to that command.

Reproduction C:
1. During rollback beforeCommit, replace R-0001.json with “draft”.
2. Stage it, replace its working contents with “work”, and fail.
3. Read the index and filesystem.

Observed:
Neither version remained at the ledger path. The snapshot was released.

Why:
The always argument is appended directly to mine. These paths do not pass through indexEntries, snapshotModes or stagedBelow. The subsequent rm is unconditional.

The older comment explains the motivation of keeping an unfinished batch out of History. That motivation does not prove ownership of whatever occupies the pathname later.

Correction needed:
Use the actual generated ledger bytes, mode and file identity when deciding what can be removed. Preserve and report replacements and conflicting descendants. An unfinished ledger should be excluded safely from History without discarding outside work.

X-53 — BLOCKER
The fix uses the starting mode to recognise a rollback result that came from a different mode.

Where:
batch/recovery.ts:142-151 and 215-218.
batch/rollback.ts:268.
batch/failure.ts:10-17 and 41-48.
batch/fix.ts:97-113 and 179 onwards.

Reproduction:
1. Make the synthetic types file executable and commit it.
2. Replace its contents with “new”, stage and commit it as a normal 100644 file.
3. Roll back to the earlier executable version.
4. In afterRestore, run git update-index --chmod=-x on the types file and throw.
5. Inspect the failure and index.
6. Pass the attached recovery record to previewFix.
7. Confirm with fixFromSnapshot and the preview token.

Observed:
The initial clean-up stopped correctly. Its message said it could not prove ownership and promised the fix would refuse owner work.

The staged entry was:
100644 411bc5720ba34340ba2846a84b1de4bf4eb695be

Preview returned:
conflicts = []
restore = [the types file]

After confirming, the entry was:
100644 3e5126c4e761fd09582fc517918a1601b218dff0

The recovery tag was gone.

Why:
FR5 uses the chosen commit's mode to prove the staged rollback result. The failure record stores the two blob ids without the corresponding modes. The fix compares the staged mode with the starting snapshot's mode. A combination of target bytes and owner-selected starting mode passes that test.

Correction needed:
Carry the exact permitted blob-and-mode pairs into the failure record. Preview and execution must reject any other combination. Add the full initial-failure-to-confirmed-fix regression test.

X-54 — BLOCKER
An unproven staged draft or deletion can disappear from the failure record.

Where:
batch/recovery.ts:184-218.
batch/failure.ts:52-59 and 66-74.
batch/fix.ts:96-113, 210-239.

Reproduction A:
1. During apply beforeCommit, stage “draft” at the managed path.
2. Restore only the working bytes to the original snapshot.
3. Fail the operation.
4. Inspect err.recovery.files, preview the fix and confirm it.

Reproduction B:
Repeat using git rm -qf --cached on the managed file instead of staging “draft”.

Observed in both runs:
Initial result: restore-failed, cannot prove, no command, before snapshot retained.
Recovery record: zero managed files.
Fix preview: no conflict.
Confirmed fix: success, before snapshot released.

The customer's staged change survived these two runs. The defect is that Studio no longer enforced the decision to keep the recovery point while ownership remained unresolved.

Why:
touchedOnly keeps a file only when its working or staged blob matches the run. The restored working file and owner draft match neither run state. FR5 now creates a recovery record for this situation, so the older filter drops precisely the evidence that caused the clean-up to stop.

Correction needed:
Record unproven paths independently of the list of Studio-written files. Have preview and execution evaluate these paths before permitting snapshot retirement.

X-55 — BLOCKER
An unreadable index can still produce reset, restore and tag-deletion commands.

Where:
batch/recovery.ts:53-81, 136-145, 184-191 and 215-236.
batch/rollback.ts:108-125 and 268.

Reproduction A, without a race:
1. Apply a batch.
2. Commit a later restoration of the original managed bytes without undoing the ledger history.
3. Roll back to the before snapshot. There is a batch to undo, even though the managed files have no differences.
4. In beforeCommit write a malformed index to the temporary repository and throw.

Observed:
Studio reported that it could not read everything, named the before tag, then printed commands including a soft reset, a ledger reset, ledger clean and tag deletion.

Reproduction B:
Allow stagedBelow to complete, then corrupt the index before the reset and final inspection.

Observed:
Studio printed a soft reset, working-file restore, index reset, ledger clean and tag deletion.

Why:
A rollback can have an empty managed file list. Returning all from the exception handler then returns an empty array. In the second case the earlier checks succeeded and the later inspection sets unknown. finishCleanup stops for unproven.length but still constructs commands for unknown.

Correction needed:
Represent inability to establish ownership independently of the number of paths. An unsuccessful read during final inspection must prevent command generation, including for a ledger-only rollback.

X-56 — BLOCKER
A missing index is treated as an empty index and the recovery snapshot can be released.

Where:
batch/recovery.ts:141-156, 61-64 and 186-191.

Reproduction:
1. Commit server-copy/Extra/base in the synthetic repository.
2. Roll back to HEAD~1.
3. In afterRestore remove the temporary repository's .git/index and throw.
4. Inspect the resulting cached difference and tags.

Observed:
Git treated the missing index as empty. Studio reset only the deleted target, released the before tag, and reported the remaining managed files as untracked.

The cached difference included deletions of README.md, the market JSON and types.xml.

I repeated with git read-tree --empty and obtained the same result.

Why:
Successful empty output from ls-files does not establish that the index still represents the repository being recovered. The targeted deletion matches the run, while the final inspection filters the other deletions out.

This does not establish that Studio caused the initial loss of the index. It establishes that Studio released its recovery point and described the result as successfully put back while the index was structurally incomplete.

Correction needed:
Detect a missing or structurally inconsistent index before treating absent entries as proof of owned deletions. Preserve the recovery point and give a diagnosis that does not advise deleting the newly untracked original files.

X-57 — SHOULD FIX
Studio and the printed commands use different ignore settings.

Where:
batch/recovery.ts:75-78 and 232-236.
batch/git.ts:5-14.

Reproduction:
Use the existing fr4-removal.test.ts introduced-file fixture.
Set core.excludesFile to a temporary file containing the market path.
Block removal and lock the index as the supplied test does.
Release the locks and replay the printed commands.

Observed:
The commands included git clean -f followed by git tag -d.
The market file still existed. The R-0001-before tag no longer existed.

Why:
Studio's Git wrapper disables core.excludesFile. The owner's normal Git command honours it. The .git/info/exclude test covers only one source of ignores.

Additionally, check-ignore exit codes other than zero are currently treated alike, including failures that establish no reliable answer.

Correction needed:
Use a consistent ignore policy for the proof and the actual recovery. Stop when the ignore result is uncertain. Keep the tag until removal has been verified.

X-58 — SHOULD FIX
Case-only variants escape exact string ownership comparisons.

Where:
batch/fixstate.ts:indexEntries and stagedBelow.
batch/recovery.ts:62-64 and 148-156.

Reproduction:
Set core.ignorecase=true in the temporary repository. After rollback removes server-copy/Extra/base, create and stage server-copy/extra/base, then change its working contents and fail. Also try server-copy/extra/a after removing server-copy/Extra.

Observed:
The staged alternative remained. The before tag disappeared. No “cannot prove” message was issued.

The same-capitalisation descendant stopped correctly.

This proves the Git index and string-comparison behaviour on Linux with ignorecase enabled. It does not establish the precise NTFS working-file outcome. Windows confirmation is required.

X-59 — SHOULD FIX
The committed proposal becomes available for application again.

Where:
api/service.ts:59-66, 237-238, 258-268 and 292-296.
packages/ui/src/proposals/ProposalsScreen.tsx:33-51 and 159-162.

Reproduction:
1. Approve the Ratio proposal with nominal 30.
2. Make Store.markApplied fail once after the batch commits.
3. Restart Studio. Observe stale.
4. Roll back to studio/B-0001-before.
5. Restart and request the same proposal.
6. Submit its original id to /api/batches again.

Observed:
500 committed-not-recorded → stale → approved → HTTP 201.

I repeated without editing or replacing the ledger record. The same result occurred.

The approved status is still stored. currentStatus temporarily masks it while the file hashes differ. Restoring those hashes revives the previous approval.

The message says not to apply the proposal again. The ordinary stale proposal card also offers “Make it again”. The owner should have a reliable way to distinguish this completed operation from an ordinary outstanding approval.

GR-100 requires regeneration and reapproval of stale proposals. Correct this without restoring the removed start-up inference.

END OF PART 2 of 4

PART 3 of 4
REMAINING FINDINGS, EVIDENCE AND FIRST PROBE APPENDIX

X-60 — SHOULD FIX
The message can promise a recovery button that cannot exist.

Where:
batch/recovery.ts:215-218.
batch/failure.ts:66-74.
api/service.ts:418-423.

Reproduction:
In the ordinary apply beforeCommit hook, write “bad” to the temporary .git/index and throw.

Observed:
restore-failed, no commands, before tag retained.
err.recovery was undefined.

The message nevertheless says the “Fix this for me” button checks everything again and finishes what is Studio's.

The recovery record construction needs to read the index. Its exception handler permits the original error to escape without the record. The service cannot provide a fixId in that case. Failure to save the recovery record can produce the same missing-button situation.

The message should give a usable fallback when the recovery record could not be generated or saved.

X-61 — NOTE
The new speed test does not fully prove pinning.

Where:
packages/service/test/c2-speed.test.ts:98-114.
batch/ledger.ts:140.
batch/rollback.ts:59.

Reproduction:
Run the pinned test after each of these independent changes in a disposable copy.

1. Replace pinned in the missing-tag git log with 'HEAD'.
   Result: caught.
2. Remove the revision argument entirely.
   Result: survived.
3. Change ['diff','--quiet',commit,head,...] to use 'HEAD'.
   Result: survived.

The test rejects the literal argument HEAD but does not require the log to contain the pinned object id. Its call filter also omits the quiet difference check.

The production implementation passed my independent moved-HEAD test. This finding concerns the regression guard.

X-62 — NOTE
service.ts still describes the removed repair.

Where:
api/service.ts:228-238.

Read only. The two existing documentation comments describe repairing proposals from the ledger at start-up and validating committed batch records. The immediately following FR5 comment correctly says there is no repair.

Remove the obsolete comments when making the next authorised correction. I found no remaining call that performs the old repair.

X-63 — NOTE
There is still a timing gap between studying the index and resetting it.

Where:
batch/recovery.ts:141-156, 185 and 230-231.

Reproduction:
Use the late and lateRelease tests below. Immediately after the real stagedBelow call returns, stage the distinct text “unique” and restore the working bytes to their snapshot version.

Without the index lock the reset discarded the staged change and released the snapshot.

With the index lock Studio printed a reset that named the changed file and then tag deletion.

This requires an outside operation at a particular moment. It overlaps the owner's existing X-20 timing note and the accepted C1/C2 timing risks. The deterministic X-51, X-52 and X-53 cases do not require this timing.

CLAIMS TABLE

Builder claim | Independent result

Start-up repair removed | Verified by source search, original tests and independent restart probes. markApplied is called from the apply route.

Committed batch appears stale | Verified immediately after failed recording and restart. The status does not remain stale after restoration of the original bytes. X-59.

Message points to History | Verified from the HTTP 500 response. Batch id and both tags were present. The restart-repair advice was gone.

Only exact staged entries are reset | Contradicted by X-51 and X-52.

All unproven ownership keeps the snapshot and prints no commands | Contradicted by X-51, X-52, X-55, X-56, X-57 and X-58.

Fix refuses and names owner files | Contradicted by X-53 and X-54. The fix implementation was unchanged, but FR5 directs additional failures into it.

Failed index and mode reads stop recovery | Verified for the supplied managed-path injections. Incomplete for later read failures, an empty planned list or a missing index.

Staged rename source is detected | Verified by the supplied X-42 test and mutation.

Retry sentence removed when an external file is retained | Verified by X-47 and mutation.

Missing-tag fallback uses pinned commit | Verified independently with HEAD moved and the tag absent.

Speed test traces every plan question | Incomplete. Two surviving mutations, X-61.

FR3 count and unconditional test corrected | Verified from the history and diff.

Baseline 2,921 tests in 102 files | The baseline file says this. The diff contains 17 added and 15 removed ordinary it declarations, a net increase of two. Full executable total could not be verified in the safety-restricted export.

Builder tsc passed | Independently passed.

Builder 2,919 passed, two skipped | Reported, not independently reproduced. Full-run results and causes below.

Builder 66 click-through passes | Unverified in this container.

Builder ten mutations caught | The ten original mutation scripts were not supplied. My nine independent mutations caught seven and missed two. These are separate experiments.

DV-071 widened and proposed | Verified against the design register and owner-actions.md. The selected design is recorded as decided. The updated wording still awaits approval.

Windows premortem not rerun | Disclosed by the builder. Windows runtime and CI remain unverified.

TEST REMOVALS AND CHANGES

The diff changes c1b-fixes, c1c-fixes, c2-speed, c2b-fixes, fr1-fixes, fr3-fixes, fr4-fixes and fr4-removal, and adds fr5-fixes.

The older tests expecting automatic repair were removed, including positive repair, damaged-record handling, uncommitted records, edited records, CRLF handling and ledger-only cases. Their positive repair expectations are obsolete under the owner's new decision.

The replacement tests assert that a proposal is not applied. These assertions are weaker than checking the exact expected status, the original approval's later behaviour and the absence of any database mutation. X-59 demonstrates why that matters.

The prior command-replay expectations for owner drafts were replaced with no-command and retained-snapshot assertions. That is appropriate for the chosen design. The ordinary permitted-command replay test remains.

The unconditional FR4 pointer test was deleted.

The new X-39 and apply X-40 tests use an index lock. A lock can prevent a destructive reset by itself. It is important to supplement these with unlocked tests, as in the probes below.

No new skip, todo or only was introduced in the changed tests. No approved screenshot was changed.

MUTATION TABLE

Each change was made separately in a disposable export and the original source restored immediately.

M1 Remove stagedBelow protection — CAUGHT by X-39.
M2 Ignore the run's mode — CAUGHT by X-40.
M3 Return an empty unproven list after a read failure — CAUGHT by X-41.
M4 Remove --no-renames from the cached difference — CAUGHT by X-42.
M5 Remove ignored files from the unproven list — CAUGHT by X-45.
M6 Use explicit HEAD for the missing-tag log — CAUGHT by c2-speed pinned test.
M7 Omit the revision entirely from the log — SURVIVED c2-speed pinned test.
M8 Use HEAD in the quiet difference — SURVIVED c2-speed pinned test.
M9 Always add the retry advice on apply — CAUGHT by the occupied-ledger test.

Seven caught, two survived.

Repeated finding rule: check proposed. Add mechanical recovery tests covering both directions of file/directory replacement, independently changed ledger entries, initial stop followed by actual Fix confirmation, missing and malformed indexes, normal Git ignore configuration, and explicit object ids on every relevant history call.

SECOND PASS

I performed the separate fault-only pass myself, using the diff, CLAUDE.md and the charter, without a separate agent.

The first pass identified the recovery-record and fix behaviour, index inspection failures, ledger exemption, configured ignores, proposal revival and pinned-test gaps.

The second pass concentrated on the distinction between an absent index entry and a proven owned deletion, the unconditional ledger exception, the unsafe unknown branch, and the inverse of the descendant check. The inverse relationship was then independently reproduced with the parent-file probe. The second pass also identified the obsolete start-up comments.

PROBE APPENDIX A

The repository's FR4 review.md explicitly says the original scripts were omitted from its condensed record. I could not rerun those exact unpublished scripts. I reconstructed the scenarios with the same project helpers and actual Git operations, ran the FR5 tests, and extended the combinations.

All scripts below belong in a disposable export only. No scratch test was added to the project checkout.

Run:
node_modules/.bin/vitest run probe.test --reporter=verbose --silent=false

File: packages/service/test/probe.test.ts

import {it,vi,expect} from 'vitest'
import {makeRepo,typesChange,TYPES_PATH as p} from './helpers'
import {applyBatch,rollbackTo} from '../src/index'
import {previewFix,fixFromSnapshot} from '../src/batch/fix'
import {makeRig,TYPES} from './api-helpers'
import {Store} from '../src/api/store'
import {rmSync} from 'node:fs'
import {createHash} from 'node:crypto'
const l='studio/ledger/B-0001.json',q='server-copy/Extra'
for(const k of ['ledger','child','locked','draft','del','mode','bad','case','below','ancestor','same'])it(k,async()=>{
 const r=makeRepo(),g=r.git,o={repoRoot:r.root,managedRoots:['server-copy']},h=(f:string)=>rmSync(r.root+'/'+f,{force:true})
 try{
 const hook=()=>{
 if(['ledger','child','locked'].includes(k)){
 if(k==='ledger')r.write(l,'draft')
 else {h(l);r.write(l+'/draft','unique')}
 g('add',l)
 if(k==='locked')r.write('.git/index.lock','')
 }else if(k==='draft'){r.write(p,'draft');g('add',p);r.write(p,g('show','HEAD:'+p))}
 else if(k==='del')g('rm','-qf','--cached',p)
 else if(k==='mode')g('update-index','--chmod=+x',p)
 else if(k==='bad')r.write('.git/index','bad')
 else if(k==='ancestor'){g('rm','-qf','--cached',p);g('update-index','--add','--cacheinfo','100644,'+g('rev-parse','HEAD:README.md').trim()+','+p.slice(0,-10))}
 else {g('config','core.ignorecase','true');let f=k==='same'?q+'/a':q.toLowerCase()+(k==='below'?'/a':'');r.write(f,'unique');g('add',f);r.write(f,'work')}
 throw Error('stop')}
 let e:any
 if(['case','below','same'].includes(k)){
 r.write(q,'old');g('add',q);g('commit','-qm','extra')
 e=await rollbackTo({...o,target:'HEAD~1',testHooks:{afterRestore:hook}}).catch(x=>x)
 }else e=await applyBatch({...o,summary:'s',changes:[typesChange(r,'AlphaItem',30,20)],testHooks:{beforeCommit:hook}}).catch(x=>x)
 h('.git/index.lock')
 const tags=()=>g('tag').trim()
 console.log(k,e.code,e.message.includes('cannot prove'),/^  git /m.test(e.message),tags(),k==='bad'?'':g('diff','--cached','--name-status','--no-renames').trim(),e.recovery?.files.length)
 if(e.recovery){let a=await previewFix(o,e.recovery);if(!a.conflicts.length)console.log('FIX',k,await fixFromSnapshot(o,e.recovery,a.token).then(()=>tags()||'released',x=>x.code))}
 }finally{r.cleanup()}
})
it('saved',async()=>{
 const a=await makeRig(),r=a.repo
 try{
 const id=(await a.post('/api/proposals',{kind:'types',file:TYPES,name:'Ratio',nominal:30})).body.id
 await a.post('/api/proposals/'+id+'/approve',{})
 vi.spyOn(Store.prototype,'markApplied').mockImplementationOnce(()=>{throw Error('db')})
 const send=()=>a.post('/api/batches',{proposalIds:[id]})
 const s=await send();vi.restoreAllMocks()
 const status=async()=>{await a.restart();return (await a.get('/api/proposals/'+id)).body.status}
 console.log(s.status,JSON.stringify(s.body),await status())
 r.write(l,r.git('show','HEAD:'+l)+' ');r.git('add',l);r.git('commit','-qm','replace')
 console.log('replaced',await status())
 await rollbackTo({repoRoot:r.root,managedRoots:['server-copy'],target:'studio/B-0001-before'})
 console.log('after rollback',await status(),(await send()).status)
 }finally{await a.cleanup()}
})
it('bytes',async()=>{
 let seed=658
 for(const nl of ['\n','\r\n']){
 const r=makeRepo(),g=r.git,o={repoRoot:r.root,managedRoots:['server-copy']}
 try{
 const t=Buffer.from(r.read(p)).toString().replaceAll('\r\n',nl)
 r.write(p,t);g('add',p);g('commit','--allow-empty','-qm','nl')
 const hash=()=>createHash('sha256').update(r.read(p)).digest('hex'),b=hash()
 const run=()=>applyBatch({...o,summary:'s',changes:[typesChange(r,'AlphaItem',30,20)]})
 await run();expect(Buffer.from(r.read(p)).toString()).toBe(t.replace('>15<','>30<').replace('>10<','>20<'))
 await rollbackTo({...o,target:'studio/B-0001-before'});expect(hash()).toBe(b);console.log(b)
 for(const x of ['','-','1.5','2147483648','\0','z'.repeat(140000),...Array.from({length:8},()=>String(seed=seed*16807%2147483647))]){
 const e=await applyBatch({...o,summary:'s',changes:[typesChange(r,'AlphaItem',30,20)],testHooks:{beforeCommit(){r.write(p,x);g('add',p);throw Error('stop')}}}).catch(x=>x)
 expect(e.message).toContain('cannot prove');expect(g('show',':'+p)).toBe(x);expect(e.message).not.toMatch(/^  git /m)
 g('restore','--staged','--worktree',p);g('tag','-d','studio/B-0002-before')
 }
 }finally{r.cleanup()}
 }
})
import * as fsx from '../src/batch/fixstate'
for(const k of ['late','unknown','lateRelease'])it(k,async()=>{
 const r=makeRepo(),g=r.git
 try{
 const e=await applyBatch({repoRoot:r.root,managedRoots:['server-copy'],changes:[typesChange(r,'AlphaItem',30,20)],summary:'s',testHooks:{beforeCommit(){
 const orig=fsx.stagedBelow
 vi.spyOn(fsx,'stagedBelow').mockImplementationOnce(async(...a)=>{
 const b=await orig(...a)
 if(k==='unknown')r.write('.git/index','bad')
 else{r.write(p,'unique');g('add',p);r.write(p,g('show','HEAD:'+p));if(k==='late')r.write('.git/index.lock','')}
 return b})
 throw Error('stop')}}}).catch(x=>x)
 console.log(k,e.message,g('tag'),k==='unknown'?'':g('ls-files','-s',p))
 }finally{vi.restoreAllMocks();r.cleanup()}
})

Key output:
16 probe cases completed. The diagnostic cases log observed behaviour, so a passing probe runner does not mean the behaviour was correct.

draft: restore-failed, cannot prove, no command, 0 recovery files.
FIX draft released.
del: restore-failed, cannot prove, no command, 0 recovery files.
FIX del released.
bad: restore-failed, cannot prove, no command, recovery undefined.
case and below: before tags absent.
same: restore-failed, retained tag and staged child.
replaced stale.
after rollback approved 201.

END OF PART 3 of 4

PART 4 of 4
REMAINING PROBE APPENDIX, CHECKS AND LIMITS

PROBE APPENDIX B — PARENT FILES, CASE AND INDEX STATES

File: packages/service/test/parent.test.ts
Use the first nine lines of probe.test.ts from Part 3, followed by this complete test body.

for(const k of ['parent','case','index','empty','ledger','exact'])it(k,async()=>{
 const r=makeRepo(),g=r.git,o={repoRoot:r.root,managedRoots:['server-copy']},f=q+'/base'
 try{
 r.write(f,'base');g('add',f);g('commit','-qm','extra')
 const e=await rollbackTo({...o,target:'HEAD~1',testHooks:{afterRestore(){
 if(k==='index')rmSync(r.root+'/.git/index')
 else if(k==='empty')g('read-tree','--empty')
 else if(k!=='ledger'){
 let path=k==='parent'?q:k==='case'?f.toLowerCase():f+'/draft'
 g('config','core.ignorecase','true')
 r.write(path,'draft');g('add',path);r.write(path,'work')
 console.log('before',g('diff','--cached','--name-status'));throw Error('stop')}
 if(k!=='ledger')throw Error('stop')
 },beforeCommit(){let path='studio/ledger/R-0001.json';r.write(path,'draft');g('add',path);r.write(path,'work');throw Error('stop')}}}).catch(x=>x)
 console.log(k,e.message,g('tag'),g('diff','--cached','--name-status'),r.exists('studio/ledger/R-0001.json'))
 }finally{r.cleanup()}
})

Run:
node_modules/.bin/vitest run parent.test --reporter=verbose --silent=false

Output:
6 completed.
parent: staged A parent plus D child became an empty cached difference.
case: staged alternative remained, snapshot gone.
index and empty: three other tracked files staged for deletion, snapshot gone.
ledger: record absent, cached difference empty, snapshot gone.
exact: staged child retained, cannot prove, snapshot kept.

PROBE APPENDIX C — MODE AND PROPOSAL REUSE

File: packages/service/test/more.test.ts
Use the first nine lines of probe.test.ts, then its complete saved test with the two lines beginning “r.write(l,” and “console.log('replaced'” omitted. This repeats the restart and rollback without altering the ledger. Append:

it('rollback mode',async()=>{
 const r=makeRepo(),g=r.git,o={repoRoot:r.root,managedRoots:['server-copy']}
 try{
 g('update-index','--chmod=+x',p);g('commit','-qm','exec')
 r.write(p,'new');g('add',p);g('commit','-qm','plain')
 const e=await rollbackTo({...o,target:'HEAD~1',testHooks:{afterRestore(){g('update-index','--chmod=-x',p);throw Error('stop')}}}).catch(x=>x)
 console.log(e.message,g('ls-files','-s',p),g('tag'))
 const a=await previewFix(o,e.recovery);console.log(a.conflicts,a.restore)
 await fixFromSnapshot(o,e.recovery,a.token)
 console.log('fixed',g('ls-files','-s',p),g('tag'))
 }finally{r.cleanup()}
})

Run:
node_modules/.bin/vitest run more.test --reporter=verbose --silent=false

Output:
2 completed.
After rollback approved 201.
Mode preview had no conflicts, selected the file for restoration, replaced its staged blob and released the snapshot.

PROBE APPENDIX D — PINNING, ZERO-FILE ROLLBACK AND START-UP

File: packages/service/test/edge.test.ts
Use the first nine lines of probe.test.ts followed by:

import {readLedgerWithHistory} from '../src/batch/ledger'
it('pin',async()=>{
 const r=makeRepo(),g=r.git,o={repoRoot:r.root,managedRoots:['server-copy']}
 try{
 await applyBatch({...o,summary:'s',changes:[typesChange(r,'AlphaItem',30,20)]})
 const pin=g('rev-parse','HEAD').trim()
 g('tag','-d','studio/B-0001-after');g('reset','--soft','HEAD~1')
 console.log('pin',readLedgerWithHistory(r.root,pin).ledger.inEffect,readLedgerWithHistory(r.root).ledger.unavailable)
 g('reset','--soft',pin);g('restore','--source=HEAD~1','--staged','--worktree',p);g('commit','-qm','back')
 const e=await rollbackTo({...o,target:'studio/B-0001-before',testHooks:{beforeCommit(){r.write('.git/index','bad');throw Error('stop')}}}).catch(x=>x)
 console.log('zero',e.message)
 }finally{r.cleanup()}
})
it('saved',async()=>{
 const a=await makeRig(),r=a.repo
 try{
 const id=(await a.post('/api/proposals',{kind:'types',file:TYPES,name:'Ratio',nominal:30})).body.id
 await a.post('/api/proposals/'+id+'/approve',{})
 vi.spyOn(Store.prototype,'markApplied').mockImplementationOnce(()=>{throw Error('db')})
 const send=()=>a.post('/api/batches',{proposalIds:[id]})
 const s=await send();vi.restoreAllMocks()
 const status=async()=>{await a.restart();return (await a.get('/api/proposals/'+id)).body.status}
 console.log(s.status,JSON.stringify(s.body),await status())
 const g=r.git
 g('reset','--mixed','HEAD~1')
 for(const t of g('tag').trim().split('\n'))g('tag','-d',t)
 g('add','server-copy');g('commit','-qm','bytes')
 g('add',l);g('commit','-qm','ledger')
 console.log('existing',await status())
 r.write('.git/shallow',g('rev-parse','HEAD'))
 console.log('boundary',await status())
 }finally{await a.cleanup()}
})

Run:
node_modules/.bin/vitest run edge.test --reporter=verbose --silent=false

Output:
2 completed.
pin [ 'B-0001' ].
Moving HEAD read: history unavailable.
Zero-file rollback printed soft reset, ledger reset, ledger clean and tag deletion.
existing stale.
boundary stale.

PROBE APPENDIX E — IGNORED FILE AND INTRODUCED DRAFT

These use separate disposable copies of packages/service/test/fr4-removal.test.ts. Insert each test inside its FR5 describe block, immediately before the existing X-45 test, so it uses that block's unchanged run helper and removal failure injection.

it("global",async()=>{
 const {r,err}=await run(x=>{
  x.write(".git/ignoreMine",MARKET_PATH+"\n")
  x.git("config","core.excludesFile",join(x.root,".git/ignoreMine"))
 },()=>{})
 console.log(err.message)
 for(const c of err.message.split("\n").filter((l:string)=>/^  git /.test(l)))
  execFileSync("sh",["-c",c],{cwd:r.root,env:r.env})
 console.log("left",r.exists(MARKET_PATH),tagsLeft(r))
 function tagsLeft(r:TestRepo){return r.git("tag","--list","studio/R*")}
})

it("draftFix",async()=>{
 const {r,err}=await run(()=>{},x=>{
  const b=x.read(MARKET_PATH)
  x.write(MARKET_PATH,"draft")
  x.git("add",MARKET_PATH)
  x.write(MARKET_PATH,b)
 })
 console.log(err.recovery.files,err.message)
})

Runs:
node_modules/.bin/vitest run ignore.test -t global --reporter=verbose --silent=false
node_modules/.bin/vitest run df.test -t draftFix --reporter=verbose --silent=false

Output:
global: left true, no R tag.
draftFix: the recovery files contained the introduced market file and the managed types file. The message contained no recovery command.

PROBE APPENDIX F — MUTATION SCRIPT

Python, run in a separate disposable source export.

from pathlib import Path
import subprocess as s
for i,(file,a,b,tests,name) in enumerate([
('recovery','if (below.has(f.path))','if (false)','fr5-fixes','X-39:'),
('recovery','f.run === null ||','true ||','fr5-fixes','X-40:'),
('recovery','catch { return all;','catch { return [];','fr5-fixes','X-41:'),
('recovery',"'--cached', '--name-only', '--no-renames'","'--cached', '--name-only'",'fr5-fixes','X-42:'),
('recovery','...keptIdx, ...ignored','...keptIdx','fr4-removal','X-45:'),
('ledger',"'--format=%H', pinned","'--format=%H', 'HEAD'",'c2-speed','pinned'),
('ledger',"'--format=%H', pinned","'--format=%H'",'c2-speed','pinned'),
('rollback',"'--quiet', commit, head","'--quiet', commit, 'HEAD'",'c2-speed','pinned'),
('batch','kept.size ? e : withRetryAdvice(e)','withRetryAdvice(e)','fr5-fixes','occupied ledger')]):
 p=Path('packages/service/src/batch/'+file+'.ts')
 t=p.read_text();assert a in t
 try:
  p.write_text(t.replace(a,b,1))
  with open('/tmp/mo'+str(i),'w') as f:s.run(['node_modules/.bin/vitest','run',tests,'-t',name],stdout=f,stderr=f)
 finally:p.write_text(t)

Output by mutation:
M1 failed 1
M2 failed 1, passed 1
M3 failed 1
M4 failed 1
M5 failed 1
M6 failed 1
M7 passed 1
M8 passed 1
M9 failed 1

diff -qr between the restored mutation source and the clean export produced no differences. The project checkout's reviewed paths had no staged or unstaged changes.

RECORDS SCRIPT

node scripts/checks/records.mjs
Output: records check: ok

Additional Python check:

from pathlib import Path
import re
for f in ['design/design-register','records/owner-actions','records/current-state','records/plan','reports/2026-12-18-step-fr5','reviews/2026-12-18-fr4-recheck/verification']:
 s=Path('docs/'+f+'.md').read_text()
 print(f,sorted(set(re.findall(r'\b(?:D-032|DV-071|FR5)\b',s))),sum('DV-071' in l and 'PROPOSED' in l for l in s.splitlines()))

Output:
design/design-register ['DV-071', 'FR5'] 1
records/owner-actions ['D-032', 'DV-071', 'FR5'] 0
records/current-state ['D-032'] 0
records/plan [] 0
reports/2026-12-18-step-fr5 ['D-032', 'DV-071', 'FR5'] 1
reviews/2026-12-18-fr4-recheck/verification ['DV-071'] 0

The owner decision and pending wording approval agree. The continuity and plan files do not yet list FR5 separately. No new owner approval was asserted there. The earlier verification is insufficient evidence for the universal recovery claims contradicted above.

BYTE ROUND TRIPS AND FUZZING

Fixed seed 658. The complete code is the bytes test in Part 3.

Two synthetic XML versions, LF and CRLF, with BOM and no final newline. Verified the entire resulting text against an independently constructed expected replacement of nominal 15 to 30 and min 10 to 20.

Both rollback SHA-256 comparisons passed.

LF:
264b5bd82d02498f7ab07016c16fad0804e78c2ef2bccf2b64d79911042d69ab

CRLF:
c681b1b286e08c11884a88061890c8d464ef3198bf8106ff6e9280877c2a20e9

28 staged-content failure cases passed the preservation, stop-message and no-command assertions. Inputs included empty bytes, minus, decimal, 2147483648, NUL, 140,000 characters and seeded numeric strings. The other probes covered malformed and missing indexes, file/directory changes, case variants, changed modes, deletion and ignored files.

There is no new numeric input, parser, request schema or DayZ gameplay limit in FR5.

LIFECYCLE AND SCOPE

S-03 Proposals:
Service error and restart were tested with the real temporary service. The failed database update returned the new message. Restart showed stale. Rollback and restart revived the approval, X-59.

S-06 History:
Rollback failure, partial clean-up, retained snapshots, missing tags and fix confirmation were exercised through the service library and synthetic repositories.

Switch file, switch screen, close tab, Back/Forward, double click, keyboard and ordinary editing:
No navigation, input or UI event implementation changed. The existing proposal screen reloads after apply failure and has a busy guard, by reading. Browser behaviour was not independently run.

Parked Economy items A-01, P-01, P-02, P-03 and L-01 and unrelated trader/mod-reader checks were outside this short re-check. I did not redo the full FR review. The relevant prior misses were failure of recovery itself, machine Git settings, Windows differences, stale state, weak assertions and unsupported completion claims.

WINDOWS CHECKS FOR THE OWNER

Use a disposable test copy with synthetic files. Do not exercise deliberate failures on the working server copy.

1. Run the corrected recovery tests on Windows, including file-to-directory and directory-to-file replacements, with Git's normal ignorecase setting.
2. Repeat the introduced-file failure with an editor holding the file and with an antivirus or sync lock on the index. Confirm no unsafe command is offered.
3. Repeat with a configured excludes file and verify the working bytes and tags after recovery.
4. Check executable-mode changes using Git's index commands, since Windows filesystem mode handling differs. Open the fix preview and verify that it refuses the staged owner change.
5. Exercise a failed database note, restart, History, rollback and return to Proposals. Confirm the completed proposal cannot silently re-enter the next batch.
6. Check a long project path, CRLF files, the supported Node version and the text wrapping of both failure messages at 2560 × 1440.

WHAT I CHECKED

- Read AGENTS.md and review-routine.md from the current remote main commit f717015 before checkout. The initially supplied origin/main was older, so I verified remote main and fetched its objects.
- The initial HEAD was 5d16d39. git cat-file showed the requested commit missing. Fetched the named branch once, checked out the requested commit detached, and verified the full SHA before and after the review.
- Read the charter and decisions, applicable records, earlier findings, full scoped diff, changed tests and builder report.
- git diff --check faac6cf..HEAD passed. No approved screenshot changes.
- npx --no-install tsc --noEmit -p . passed.
- Full npx --no-install vitest run --maxWorkers=5 attempted in an export excluding protected data. 92 files passed, 9 failed, 1 skipped. 1,885 tests passed, 3 failed, 15 skipped, 1,903 registered. Missing fixtures prevented registration of many real-file tests. The baseline guard correctly failed.
- Restoring the permitted reference fixtures and rerunning golden.test.ts gave 12 passes.
- Focused run of all nine changed test files, excluding the known no-Git environment control, gave 136 passed and 1 filtered out. All nine files passed.
- Independent diagnostic probes, byte checks, seeded fuzzing, nine mutations, records checks and a separate fault-only pass completed.
- Git 2.56.1, Node 24.22.3, Linux. Roughly eight minutes of review and execution.
- No project commits, pushes, branches, pull requests, facts rebuilds or live-server operations. Scratch work stayed in disposable exports and temporary test repositories.

WHAT I COULD NOT CHECK

- The full original 2,921-test result. The owner's protected-path restriction excludes the project data required by several suites. The sandbox also exposes an empty .git directory above temporary repositories, causing the c1c and c1d “no Git repository” controls to fail. I did not weaken those controls in the project.
- The original unpublished FR4 probe scripts. I used reconstructed and extended reproductions.
- Windows CI, Ubuntu CI and secret-scan status for this exact head.
- Browser tests, screenshot comparison and the builder's 66 click-through result.
- Real mod files, live game behaviour, actual NTFS semantics and the owner's Windows click-through.
- A real-file byte round trip under the owner's protected-path restriction. Synthetic LF and CRLF round trips passed.
- Final owner acceptance and DV-071 wording approval.

Final recommendation: keep FR5 open for correction of the demonstrated ownership, recovery and proposal-lifecycle failures. Preserve the removal of start-up repair and the working pinned-commit implementation.

END OF PART 4 of 4