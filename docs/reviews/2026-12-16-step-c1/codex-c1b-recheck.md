STEP C1b — CODEX DEEP RE-CHECK
16 Dec 2026 — review only

Commit: 0e5c8d17b6cb51921d4dabae2b9d610f6c9845cf
Branch: claude/step-c1-rollback-failure-paths
Fetched origin/main: 3bf566aed90a0c4a551327388a8b8bc6f53fb5ce
Merge base: 24bb08dccc1816a9a1995b75cdf49d8bfb1ec6b9
Scope: the whole unmerged C1 branch, including C1b.
Tier: DEEP. The diff changes service source, Git snapshots, rollback, ledger calculation and file recovery.

RECOMMENDATION — DO NOT MERGE YET

C1b fixes all the original, narrowly reproduced failure cases involving ordinary missing tags, failed tag deletion, invalid targets and missing test fixtures.

However, I reproduced further cases in which Studio reports a verified rollback while its ledger is missing or wrong, its working file is wrong, or the returned commit is different from the verified snapshot. I also reproduced a missing-tag recovery that gives the wrong effective value and an incorrect rollback preview.

These are hard-rule problems under GR-049, GR-093, GR-097 and GR-098. GR-095 makes them acceptance blockers. The owner decides.

The project working tree and index are unchanged.


1. RE-CHECK OF THE PREVIOUS X-1 TO X-9

Previous finding | Result | Evidence

X-1 / F-202 | PARTLY FIXED
The original afterStage reproduction now throws snapshot-verify-failed. The new staged-file and unrelated-file tests pass. However, the post-commit check does not require the ledger record to be present or correct. New X-1 and X-2 below.

X-2 / F-203 | PARTLY FIXED
The old index-lock and failed-reset cases now produce detailed recovery instructions. Executing the new message's commands works in the supplied tests. The original Appendix B still demonstrates that the old, shorter instructions alone leave staged changes. Other cleanup and history-movement cases remain unsafe. New X-4 and X-7.

X-3 / F-204 | PARTLY FIXED
Original case A now reports file 30 and effective value 30.
Original case B now reports file 40 and effective value 40.
The explicit unavailable test passes. Incomplete Git history and certain Git failures still produce an incorrect value. New X-3 and X-6.

X-4 / F-205 | FIXED
Failed tag deletion in apply and rollback now produces restore-failed, names the surviving tag and supplies the deletion command. The new tests execute the command and retry successfully.

X-5 / F-206 | FIXED
The before-tag creation failure returns git-failed, does not claim a retained snapshot and leaves zero rollback tags. Confirmed by the adapted Appendix C and both new F-206 tests.

X-6 / F-207 | PARTLY FIXED
Disabling the cleanup file check and breaking the printed restore command now fail tests. Forcing restoreVerified to true still passes. Two other mutations survived. New X-8.

X-7 / F-208 | FIXED
Empty, NUL, 501-character and 140,000-character targets are refused. Both HTTP endpoints return 400. Appendix B returned 26 clean refusals with seed 168.

X-8 / F-209 | FIXED
I actually ran api-real.test.ts without server-copy in a disposable extraction. It reported the missing fixture once, with no second error from closing an undefined service.

X-9 / F-210 | NOT FIXED
The historical C1 statistics and register discrepancies remain. This was explicitly left to the reviewer at merge. C1b's own pre-report statistics are correct. New X-10.

Summary: four fixed, four partly fixed, one not fixed.


2. ACCEPTANCE CHECKLIST

Written from the authorisations, prompts, registers and charter before reviewing the implementation and builder report.

[NOT MET] F-168, C1 item 1, D-019.
A failed rollback leaves a usable repository or accurately reports everything that prevents recovery. Ordinary failures pass. Untracked leftovers and concurrent history movement remain.

[NOT MET] F-169, F-204, R-010, GR-097.
Nested rollbacks, missing snapshots and effective values must agree with the files, or be explicitly unavailable. The normal examples pass. Incomplete ancestry can give a wrong answer.

[MET] F-170, F-205, F-206.
The supplied failed-restore and tag-lock cases retain the recovery point, disclose the failure and provide usable commands. No retained snapshot is claimed when its creation failed.

[MET] F-175.
A rename plus another edit produces the correct preview paths. The rename and rollback regression passes.

[MET] F-180.
The duplicate cleanup line has been removed.

[NOT MET] F-181, F-207, GR-051.
The original verification, byte preservation and cleanup mutations are substantially better covered. Important verification mutations still survive.

[NOT MET] F-202, C1b item 1, GR-044, GR-049, GR-098.
The committed managed tree is compared with the target, but the intended ledger record and final working-copy state are not fully verified.

[NOT MET] F-203, C1b item 2, GR-079, GR-093.
The tested recovery messages work. They do not cover every remaining state, and movement before a rollback commit can be silently reversed.

[NOT MET] F-204, C1b item 3.
Unavailable is implemented for a missing record that cannot be recovered. Other failures can fall back to the old incorrect calculation.

[MET] F-208, C1b item 7.
Early target validation works in the library and both HTTP routes.

[MET] F-209, C1b item 6.
Missing fixture teardown has been verified independently.

[NOT MET] R-009, GR-096.
An unrelated file staged during apply can enter Studio's commit. The rollback fix does not protect this equivalent apply path.

[MET for tested round trips] GR-099, R-011.
Both LF and CRLF real-file copies returned to the exact starting SHA-256. Partial apply restored the original bytes.

[MET in inspected changes] D-026.
The changed production code operates on the repository working copy. No live-server operation or production facts-database write was introduced.

[NOT MET] F-210, R-007 through R-011, DV-060.
Record discrepancies remain, including an unsupported claim about approval of the previous wording.

[NOT CHECKED] GR-008, GR-016, owner acceptance.
Windows execution, browser behaviour and the owner's acceptance remain outstanding.


3. FINDINGS — NEW REVIEW NUMBERS

X-1 — BLOCKER
A rollback can be committed and reported as verified without its ledger record, or with a corrupted ledger record.

Location:
packages/service/src/batch/rollback.ts:105-135, 149-166

The staged check requires the ledger path. The post-commit check only asks whether every changed path is an allowed path. An absent ledger record therefore passes. A record with different content also passes.

Reproduction A:
1. Use makeRepo and apply AlphaItem nominal 30, then 40.
2. Roll back to studio/B-0001-after.
3. In beforeCommit, run the temporary repository's git reset -q -- studio/ledger/R-0001.json.
4. Inspect the result, repository status and rollback tags.

Actual:
restoreVerified true
?? studio/ledger/R-0001.json
studio/R-0001-after
studio/R-0001-before

The rollback was tagged although its record was outside the commit.

Reproduction B:
Repeat, but in beforeCommit replace the ledger record with "{}" and stage it.

Actual:
restoreVerified true
working tree clean
file nominal 30
effectiveValue 40

This is particularly serious because a clean Git status gives no warning.

Required outcome:
Verify that the committed ledger entry is present and has the intended bytes, as well as verifying the managed tree and absence of unrelated changes. Reject and recover a mismatch before declaring success.

Rules: GR-049, GR-093, GR-097, GR-098, D-019.


X-2 — BLOCKER
A change to the working file between the last check and the commit can leave the wrong file on disk while rollback returns restoreVerified true.

Location:
packages/service/src/batch/rollback.ts:110-135

Reproduction:
1. Apply 30, then 40.
2. Roll back to the first batch.
3. In beforeCommit, write "changed" to TYPES_PATH without staging it.
4. Inspect the returned result, working file and git status.

Actual:
restoreVerified true
 M server-copy/mpmissions/empty.deerisle/db/types.xml
No nominal element remains in the working file.
effectiveValue 30

The commit contains the intended version. The file Studio tells the owner it restored does not.

The existing snapshot verifier proves that Git blobs can be extracted into a temporary directory. That alone does not establish what is currently on disk.

Required outcome:
Verify the final managed working copy against the approved target before reporting a successful restore. If another program changed it, disclose the conflict without silently destroying that program's changes.

Rules: GR-049, GR-093, GR-098, GR-099.


X-3 — BLOCKER
Missing-tag recovery can mistake a shallow-history boundary for the commit that created the ledger record and give a wrong rollback preview.

Location:
packages/service/src/batch/ledger.ts:63-124
packages/service/src/batch/rollback.ts:44-51

Reproduction in a disposable test repository:
1. Apply 30, then 40.
2. Roll back to B-0001-after.
3. Roll back to B-0002-after.
4. Remove studio/B-0002-after.
5. Simulate a shallow repository by putting the hash of HEAD~1 in .git/shallow.
6. Read the ledger and preview a rollback to HEAD~1.

Actual:
inEffect [ 'B-0001' ]
unavailable undefined
effectiveValue 30
file nominal 40
preview undone []

Control with complete history:
inEffect [ 'B-0001', 'B-0002' ]
effectiveValue 40
file nominal 40
preview undone [ 'B-0002' ]

Git log --diff-filter=A can report files as added at a shallow boundary. The recovered commit is accepted without establishing that it is the real batch commit.

A repository with incomplete ancestry can therefore present a false account of what will be undone.

Required outcome:
Verify that recovered history is reliable. When it cannot be established, return unavailable and refuse the preview and rollback.

Rules: GR-044, GR-093, GR-097, D-019.


X-4 — BLOCKER
A failed rollback can silently move HEAD back over another Git operation when the history changes before Studio makes its commit.

Location:
packages/service/src/batch/rollback.ts:181-187

Reproduction:
1. Apply 30, then 40.
2. Start rollback to B-0001-after.
3. In afterStage, move the temporary repository's HEAD to HEAD~1 with git update-ref HEAD HEAD~1.
4. Throw Error('stop').
5. Inspect HEAD, file contents and the error.

Actual:
The caller only receives "stop".
The repository is returned to the original B-0002 state.
The working file and effective value are 40.

The movement by the other Git operation was reversed.

The moved check only runs when s.committed is true. Before that, cleanup performs reset --mixed preHead without establishing that HEAD still belongs where Studio expects it.

An intervening real commit could be removed from the branch tip by this same operation.

Required outcome:
Check history ownership before moving a branch reference, including before Studio has made a commit. Report concurrent movement and preserve the other operation.

Rules: GR-093, GR-096, GR-098.


X-5 — BLOCKER
A successful after-tag retry can return a different commit from the commit it verified.

Location:
packages/service/src/batch/rollback.ts:113-135

Found in the separate fault-only second pass.

Reproduction:
1. Apply nominal 30.
2. Create the temporary R-0001-after.lock.
3. Start rollback to B-0001-before.
4. In beforeTagRetry, release the lock and move HEAD back by one commit with a mixed reset.
5. Compare the returned commit with the after-tag.

Actual:
restoreVerified true
returned commit equals after-tag commit: false
 M server-copy/mpmissions/empty.deerisle/db/types.xml
?? studio/ledger/R-0001.json

The retry tags made. Later, the function reads HEAD again and returns that hash. The final verification still checks the tag.

The result therefore combines the identity of one commit with verification of another.

Required outcome:
Check the final relationship between HEAD, the intended commit, both snapshots, ledger and working copy. Treat movement during retry as an explicit conflict.

Rules: GR-049, GR-093, GR-097, GR-098.


X-6 — BLOCKER
When Git cannot calculate ancestry, History can silently return the old accumulated-undone answer.

Location:
packages/service/src/batch/ledger.ts:45-50, 63-67, 112-137

Reproduction:
1. Apply 30 and 40, roll back to 30, then roll back to 40.
2. Remove B-0002-after.
3. Set the temporary repository's tag.sort to an invalid value.
4. Read the ledger and effective value.

Actual:
inEffect undefined
unavailable undefined
effectiveValue 30
file nominal 40
preview git-failed

Independent reproduction:
Use the same sequence but put an invalid targetCommit in the latest rollback ledger record instead of changing tag.sort.

Actual:
effectiveValue 30
file nominal 40
unavailable undefined

The preview refuses the operation. The ledger reader can still report an incorrect effective value.

gitTextSync returns null for multiple failure causes. batchesInEffectAt also returns null for unexpected ancestry errors. undoneBatches then falls back to the old union of rollback records. That is precisely the calculation that C1 was intended to replace for nested rollbacks.

Required outcome:
Distinguish a deliberately supported non-Git ledger from an existing repository whose history cannot be read. Mark the latter unavailable rather than guessing.

Rules: GR-079, GR-093, GR-097.


X-7 — BLOCKER
Apply can still commit an unrelated file staged by another operation after Studio's initial safety check.

Location:
packages/service/src/batch/batch.ts:95-117

Reproduction:
1. Use makeRepo and two successful batches.
2. Apply another approved AlphaItem change.
3. In afterWrite, modify and stage README.md.
4. Inspect git diff --name-only HEAD~ HEAD.

Actual:
README.md
server-copy/mpmissions/empty.deerisle/db/types.xml
studio/ledger/B-0003.json

The apply completed successfully.

This is the equivalent of the original rollback whole-index problem. It appears to predate C1b. I am reporting it separately because the whole C1 branch and the approved-write charter rule are in scope.

The approved change must be isolated from unrelated staged changes, including during the actual commit.

Rules: GR-096, GR-097, D-019.


X-8 — SHOULD FIX
Three important mutations still pass all 59 selected regression tests.

Location:
packages/service/test/c1b-fixes.test.ts
packages/service/test/failure-guards.test.ts
packages/service/test/rollback-failure.test.ts

Reproduction:
Use Appendix E below.

Actual:
Remove the pre-commit managed-index refusal — 59 passed.
Remove the two service-level NUL and length checks — 59 passed.
Replace restoreVerified: v.ok && exact with true — 59 passed.

The duplicated service validation is defence in depth. Its survivor does not by itself demonstrate a user-visible defect.

The other survivors are more important. The pre-commit index check prevents making a bad commit in the first place. A later check producing the same visible rejection does not prove the same recovery behaviour when deletion or reset also fails.

The forced-true mutation is not established as equivalent. v.ok and exact are independently calculated after tagging. The tests do not exercise a negative final verification result.

Additional weaknesses:

- The original F-170 test still executes hard-coded commands. The new C1b test compensates for that particular weakness.
- The ledger-unstaged test ends before the last possible change to the index. X-1 passes through the later window.
- The stray-file test checks tags, ledger and staging, but does not assert the next operation works.
- The recovery tests extract command lines and invoke Git with argument arrays. They do not test copying commands from the displayed browser message into Windows PowerShell.
- The test described as accepting a 500-character name actually checks the unknown-snapshot refusal for 500 x characters. It proves the validation boundary, not successful resolution of an existing long ref.


X-9 — SHOULD FIX
Cleanup can declare the repository recovered while an untracked managed file still prevents the next operation.

Location:
packages/service/src/batch/recovery.ts:37-55
packages/service/src/batch/rollback.ts:142-146
packages/service/test/failure-guards.test.ts:93-97

Reproduction:
1. Apply 30 and 40.
2. During rollback afterStage, create server-copy/desktop.ini in the temporary repository.
3. Allow the working-copy verification to refuse the rollback.
4. Try another apply.

Actual:
snapshot-verify-failed
?? server-copy/desktop.ini
No remaining R tags.
Next apply: external-change

The cleanup read-back uses git diff for managed files. It cannot see untracked files. The normal working-copy check does see them.

The extra file must not be automatically deleted when it might belong to the owner. It should be named in the recovery message with appropriate instructions.

This is particularly relevant to Windows because desktop.ini, editor backups and sync leftovers can appear without a deliberate project edit.

Rule: GR-079.


X-10 — NOTE
The original C1 statistics and acceptance records remain inconsistent, and the C1b report describes proposed wording as previously approved.

Read only.

Evidence:
- Original C1 before its report: 14 files, 558 insertions, 45 deletions.
- Original report: 13 files, 552 insertions, 45 deletions.
- R-007 through R-011 still say "Not started".
- DV-060 says PROPOSED and asks the owner to confirm the wording.
- C1b report, Deviations from the plan, says the wording changed from text the owner approved under DV-060.
- The branch owner-actions list includes instructions to run steps already built and reviewed.

I found no approval of the DV-060 wording in the cited register entry. The authorisation to build C1 is a separate decision.

The C1b pre-report statistics are correct. This is a records reconciliation item for the reviewer, as acknowledged by the builder.


X-11 — NOTE
The multi-line recovery commands may not display as separate commands in the existing screens.

Read only.

Locations:
packages/ui/src/history/HistoryScreen.tsx:205
packages/ui/src/proposals/ProposalsScreen.tsx, error alert
packages/ui/src/styles.css, .alert and .alert.inline
packages/service/src/batch/recovery.ts:104-110

The service returns newlines and indentation. The error is rendered inside normal div elements. I found no white-space preservation rule on those alert classes.

Normal HTML rendering collapses whitespace. The actual Windows screen and clipboard behaviour remain unverified.

History's statusView does have a fallback that displays the literal unavailable status with a muted tone. I did not find an incorrect replacement label there.

The separate backup-verification endpoint still uses the original snapshot tags directly. Recovering ancestry for status calculation does not itself repair the missing backup tag.

Owner check: inspect the actual failed-recovery message, line breaks, clipboard contents and backup status in the browser.


4. CLAIMS TABLE

Builder claim | Independent check | Result

C1 failed rollback cleans up | F-168 tests and Appendix B | Ordinary cases pass. X-4 and X-9 remain.
C1 nested rollback statuses correct | F-169 tests, missing A/B, new shallow-history test | Partly confirmed.
C1 failed restore disclosed | F-170 and F-203 tests | Confirmed for supplied cases.
C1 renamed files listed correctly | F-175 test and --no-renames code | Confirmed.
C1 guard mutations covered | Appendix A | Most confirmed. Forced true survives.
C1 report statistics | Historical git diff --shortstat | Incorrect.
C1b tests were committed before fixes | git log, c251ab8 precedes 12d5289 | Confirmed order.
C1b initial 18 failures and 4 passes | Report and commit history | Exact historical run not independently replayed.
Exact index and commit verification | F-202 tests, Appendix C, Appendix F | Partly confirmed. X-1 and X-2.
No wrong commit remains in History | Missing/corrupt ledger and tag-retry probes | Contradicted.
Recovery commands work | C1b tests actually execute them | Confirmed for specified lock cases.
Every kind of leftover is named and fixed | Extra file and concurrent movement probes | Contradicted.
Ledger file is always removed on failure | Code inspection, moved-history branch | Overstated. It deliberately skips removal when moved.
Missing tags recovered or unavailable | Original A/B and new history probes | Partly confirmed.
No wrong effective value produced | Shallow, invalid history and altered ledger probes | Contradicted.
No snapshot claimed when creation failed | Adapted Appendix C and F-206 | Confirmed.
NUL, empty and overlong targets return 400 | API and library tests, Appendix C | Confirmed.
Missing fixture produces one error | Actual fixture-free api-real.test.ts | Confirmed.
Existing F-135 tests remain unchanged | Whole diff and focused suite | Confirmed.
Printed missing-after-tag command works | F-135 and C1b tests | Confirmed for supplied scenario.
M09c survivor equivalent | Negative verification not exercised | Not established.
X1a survivor equivalent | Index guard mutation and recovery analysis | Not established.
Service input survivor equivalent at HTTP level | Mutation and library guard | Confirmed for tested inputs.
All builder mutation counts | Independently repeated subset | Remaining individual counts unverified.
C1b pre-report diff 10 files +676 -73 | git diff --shortstat f83b66a HEAD^ | Confirmed.
C1b final diff | git diff --shortstat f83b66a HEAD | 11 files +809 -73.
C1b +35 tests | c1b-fixes.test.ts and focused suite | Confirmed.
2311 passed, 2 skipped | Independent complete run and isolated rerun | Exact count not independently reproduced.
No UI or core source changes | Whole diff | Confirmed.
No approved decision changed | Whole diff | Confirmed.
Previous DV-060 wording approved | Design register | Unsupported.
Windows premortem and historical CI results | Builder report only | Unverified.
No production data write introduced | Changed source and temporary test setup | No prohibited path identified.
Performance unchanged on normal path | No matching timing comparison | Unverified.

No browser screenshot claim was independently verified.


5. COMMANDS AND RESULTS

Revision and instructions:

git fetch origin main
First attempt from the workspace root found no repository.
The repository fetch was blocked by the sandbox proxy, then succeeded with fetch permission.

git show origin/main:AGENTS.md
git show origin/main:docs/records/review-routine.md
The required section exists.

git rev-parse HEAD
Initial revision de55dee64456612da10067b10f0193262034b7e0.

git cat-file -t 0e5c8d17b6cb51921d4dabae2b9d610f6c9845cf
The object was initially missing.

git fetch origin claude/step-c1-rollback-failure-paths
Succeeded.

git checkout --detach 0e5c8d17b6cb51921d4dabae2b9d610f6c9845cf
git rev-parse HEAD
Exact requested revision confirmed.

git merge-base origin/main HEAD
24bb08dccc1816a9a1995b75cdf49d8bfb1ec6b9

git diff --stat 24bb08d..HEAD
21 files changed, 1450 insertions, 64 deletions.

git diff --shortstat f83b66a HEAD^
10 files changed, 676 insertions, 73 deletions.

git diff --shortstat f83b66a HEAD
11 files changed, 809 insertions, 73 deletions.

git diff --numstat 24bb08d HEAD -- docs/reports/screenshots
No output.

git diff --check
No output.

Testing environment:
Node v24.22.3.
Dependencies were already installed. I used the installed tools and disposable extractions. No dependency installation was attempted.

npx tsc --noEmit -p .
Exit 0 on the clean reviewed extraction.

Initial Vitest execution inside the restricted sandbox hit spawnSync git EPERM. That run was unusable and was stopped. Permission for the temporary-repository tests was then granted.

Full Vitest execution:
76 files
74 passed, 1 failed, 1 skipped
2309 tests passed, 1 failed, 3 skipped
149.01 seconds

The one failure was ui-checks.test.ts:42, whose internal TypeScript check saw my extra diagnostic TypeScript files in the disposable extraction even though Vitest had excluded them.

I removed the two diagnostic files from that extraction and reran:
node_modules/.bin/vitest run ui-checks.test.ts --reporter=verbose

22 passed, 0 failed.

I therefore have evidence for 2310 passing tests across the full run and its isolated correction, with three skips in this environment. I do not claim a single clean 2311-pass run.

Automatic approval review rejected a further whole-suite run with a hostile HOME because the suite contains facts command-line tests. I did not repeat that rejected run. The inspected facts test invokes a Node CLI against a temporary repository. I never issued npm run facts or used the project's facts database.

Safe focused run with hostile HOME and core.autocrlf=true:

node_modules/.bin/vitest run c1b-fixes rollback failure-guards after-tag long-batch verify-edits-called batch.test.ts --maxWorkers=3

8 files passed.
91 tests passed.
0 failed.
39.97 seconds.

Git warned about LF conversion for the test repository's README.md and .gitattributes. The managed byte-preservation tests passed.

Real-file fixture absence:
api-real.test.ts in an extraction without the fixture.
One missing-fixture suite failure, five tests skipped because setup failed, no teardown error.

Final project verification:
git diff --exit-code
git diff --cached --exit-code
Both returned 0.

diff -qr against both restored mutation source directories produced no differences.


6. MUTATION TABLE

All mutations were made to scratch source copies, one at a time, and restored.

Mutation | Result | Tests

M03 Remove verifyEdits | CAUGHT | 2 failed of 2
M04 Remove EOL guard | CAUGHT | 1 failed of 10
M07 Remove failed-apply ledger removal | CAUGHT | 1 failed of 10
M09 Remove working-copy diff comparison | CAUGHT | 1 failed of 10
M10 Remove failed-rollback ledger removal | CAUGHT | 3 failed of 8
M11 Force core.autocrlf=true | CAUGHT | 1 failed of 10
Previous X-6 force restoreVerified true | SURVIVED | 35 passed
Remove rollback ancestry recursion | CAUGHT | 3 failed of 8
Ignore cleanup file discrepancy | CAUGHT | 1 failed of 35
Break printed restore command | CAUGHT | 2 failed of 35

Additional mutations with three test filters:

Disable pre-commit managed-index rejection | SURVIVED | 59 passed
Remove both service-level NUL/length guards | SURVIVED | 59 passed
Force restoreVerified true | SURVIVED | 59 passed

There were 13 runs, including the repeated forced-true mutation with wider coverage.

The builder's other individual mutation counts were not independently reproduced.


7. BYTE, FAILURE AND INPUT RESULTS

Real types.xml copy, nominal starting at zero, one planned edit:

LF
Before SHA-256:
c0d02264d2413ff813dbfb8d86ae318ff9841f09070633360ae806dcafd81397
After rollback:
c0d02264d2413ff813dbfb8d86ae318ff9841f09070633360ae806dcafd81397

CRLF
Before SHA-256:
38182a0cdb635ebc54dee0e29aa64e6f620eb0d18e77a9a0c088e83f4e3b5c37
After rollback:
38182a0cdb635ebc54dee0e29aa64e6f620eb0d18e77a9a0c088e83f4e3b5c37

The applied file was independently reconstructed from the planned byte splices before comparing hashes.

Partial batch:
First file written, failure injected before the second.
Original file hash restored.
No staged change.
No rollback tag.
No rollback record.

Fuzzing:
Seed 168.
26 invalid rollback targets.
26 refusals.
No unexpected E2BIG or ERR_INVALID_ARG_VALUE.
No staged changes.

API:
Concurrent duplicate send: 201 and 409.
Duplicate item proposal: 422.
Null, object, array, Boolean, negative, decimal, 2147483647 and 2147483648 rollback targets: refused.
NUL: 400 on both endpoints.
140,000 characters: 400 on both endpoints.
The separate proposal probe permits nominal zero.

The 500-character limit concerns snapshot references rather than a numerical field in server data. There is no corresponding types.xml maximum to compare. The ordinary generated snapshot references are well below the limit.


8. SECOND PASS AND WINDOWS REVIEW

Separate second pass by the same reviewer.

I returned to the code diff, the charter and CLAUDE.md and looked specifically for faults, without using the builder's report as evidence for that pass.

First pass:
- Missing and changed ledger content.
- Final working-copy mismatch.
- Shallow history and failed ancestry fallback.
- Movement before a commit.
- Unrelated apply staging.
- Recovery leftovers and mutation survivors.

Second pass:
- Independently identified the mismatch between made, the after-tag and the later HEAD read.
- Reproduced the successful-tag-retry problem in X-5.
- Re-examined the distinction between a permitted path and a required, correct ledger record.
- Re-examined recovery ownership and the unavailable calculation.

The retry identity problem was unique to the second pass.

Windows considerations, including the recorded builder premortem:

1. A real editor, antivirus scanner or sync client can hold a file during rename or recovery. No EPERM/EBUSY retry was added.
2. An untracked desktop.ini or editor temporary file can prevent reuse. X-9 reproduces this with a synthetic file.
3. The recovery commands use quoted paths. Their appearance and copying in the actual browser remain uncertain.
4. The Git subprocesses do not use windowsHide. Repeated synchronous history lookups may flash windows and block the service on a large history.
5. Case-insensitive filenames and case-only renames remain untested on Windows.
6. Core.autocrlf=true passed the 91 focused tests, but actual Git for Windows and the owner's configuration remain untested.
7. A second Git client moving HEAD during cleanup or retry can produce X-4 and X-5 on any platform.
8. An invalid Git configuration can cause the silent fallback in X-6.

Lifecycle review:

No UI source changed. The following observations are read-only unless marked run.

Switch file — no new editor state or file-switch guard in this diff.
Switch screen — existing screen logic remains. Recovery text is held in screen state.
Reload — persistent ledger is recalculated. X-1, X-3 and X-6 can therefore affect what is shown after reload.
Close tab — closing the tab does not establish that a server-side operation was undone.
Stale data — run. X-2 shows a late file change escaping the last verification.
Service error — run at API/library level. Normal lock messages and codes were checked.
Double click — run at API level. Duplicate apply gave 201 and 409. History also has a restoring.current guard.
Back button — browser navigation and focus behaviour were not run.
Keyboard, paste and clipboard — API values were exercised. Actual browser controls and copied commands were not.

Parked items:
A-01, P-01, P-02, L-01 and P-03 concern Economy editing, historical UI tests, limits and Windows click-through. C1 does not change those UI controls. I did not rerun those browser-specific cases by hand. Their status remains unverified here.

Relevant earlier review misses:
The review directly exercised the failure-of-cleanup problem recorded in M-43, the machine Git configuration risks in M-28, M-29 and M-34, real-file byte copies, large invalid inputs and the distinction between reported and independently reproduced results.


9. OWNER'S WINDOWS CHECK

Only on a disposable review copy with test data, after the blockers have been addressed.

1. Run the service tests three times with the owner's usual Git for Windows configuration. Record any intermittent lock, rename or cleanup failures.
2. Check the History screen after apply 30, apply 40, rollback to 30, rollback to 40. Confirm file values, effective values, replaced entries and the preview list.
3. Repeat with a missing batch after-tag and a missing rollback after-tag in a disposable test repository. Confirm reliable recovery or unavailable.
4. Run the index-lock, tag-lock and failed-reset tests. Inspect the recovery message in the actual screen and copy each displayed command into the intended Windows terminal.
5. Confirm commands remain separate and readable, and that the next operation works after recovery.
6. Test an editor-held file and a desktop.ini-style extra file. Confirm Studio names the problem without deleting unrelated work.
7. Check a case-only rename, a path containing spaces and LF/CRLF preservation.
8. Time History with ten or more nested rollbacks. Watch for console flashes and the interface becoming unresponsive.
9. Confirm DV-060 wording and the desired HTTP treatment of restore-failed and history-unavailable.
10. Have the verification reviewer check the exact final-head CI results, browser suite and screenshot comparison before acceptance.


10. APPENDIX A — ORIGINAL REPRODUCTION EXTRACTION AND MUTATIONS

The original review is preserved on origin/main. These are the commands for obtaining the precise original scripts without relying on a transcription.

Run only inside a disposable extraction with the installed dependencies.

git show origin/main:docs/reviews/2026-12-16-step-c1/codex-review.md > /tmp/old

sed -n '914,934p' /tmp/old > /tmp/original-mutations.py
sed -n '959,1022p' /tmp/old > packages/service/test/probe.test.ts
sed -n '1077,1100p' /tmp/old > packages/service/test/second.test.ts
sed -n '1136,1145p' /tmp/old > /tmp/original-records.py

node_modules/.bin/vitest run probe.test.ts second.test.ts --silent=false
python3 /tmp/original-records.py

The original mutation script needed changes because the C1b cleanup checks moved to recovery.ts and the verification expression changed. Full script actually run:

from pathlib import Path
import subprocess as s
for i,(f,a,b,t) in enumerate([
('batch','verifyEdits(before, after, c.edits)','null','verify-edits-called'),
('batch','pa.eol !== pb.eol ||','','failure-guards'),
('batch','if (ledgerRel) await rm','if (false) await rm','failure-guards'),
('rollback','diff.code === 0 && !untracked','!untracked','failure-guards'),
('rollback','if (s.ledgerRel) await rm','if (false) await rm','rollback-failure'),
('git','core.autocrlf=false\',','core.autocrlf=true\',','failure-guards'),
('rollback','restoreVerified: v.ok && exact','restoreVerified: true','c1b-fixes'),
('ledger','new Set(at(last.targetCommit))','new Set<string>()','rollback-failure'),
('recovery','!l.files.length && ','','c1b-fixes'),
('recovery','git restore --source=','broken --source=','c1b-fixes')]):
 p=Path('packages/service/src/batch/'+f+'.ts')
 x=p.read_text()
 assert x.count(a)==1
 try:
  p.write_text(x.replace(a,b))
  r=s.run(['node_modules/.bin/vitest','run',t],capture_output=True,text=True)
  print(i,r.returncode,[l for l in r.stdout.splitlines() if 'Tests ' in l],flush=True)
 finally:p.write_text(x)

Actual output:

0 1 ['      Tests  2 failed (2)']
1 1 ['      Tests  1 failed | 9 passed (10)']
2 1 ['      Tests  1 failed | 9 passed (10)']
3 1 ['      Tests  1 failed | 9 passed (10)']
4 1 ['      Tests  3 failed | 5 passed (8)']
5 1 ['      Tests  1 failed | 9 passed (10)']
6 0 ['      Tests  35 passed (35)']
7 1 ['      Tests  3 failed | 5 passed (8)']
8 1 ['      Tests  1 failed | 34 passed (35)']
9 1 ['      Tests  2 failed | 33 passed (35)']


11. APPENDIX B — ORIGINAL FAILURE, HISTORY, FUZZ AND BYTE SCRIPT

Full script run:

import {it,expect} from 'vitest'
import {makeRepo,typesChange,priceChange,TYPES_PATH as T,sha} from './helpers'
import {applyBatch,rollbackTo,readLedger,effectiveValue,previewRollback} from '../src/index'
import {readFileSync,rmSync} from 'node:fs'
import {parseTypes,planTypesChanges} from '@studio/core'
it('probe',async()=>{
for(const mode of ['index','tag','missing','missingB','soft','apply','partial','fuzz']){
 const r=makeRepo(), o={repoRoot:r.root,managedRoots:['server-copy'],summary:'test'}
 const a=(n:number)=>applyBatch({...o,changes:[typesChange(r,'AlphaItem',n,10)]})
 const target='studio/B-0001-after',rb=(testHooks={})=>rollbackTo({...o,target,testHooks})
 const unlock=(p:string)=>rmSync(r.root+'/'+p)
 const state=()=>[r.git('status','--porcelain').trim(),r.git('tag','-l','studio/R*').trim(),readLedger(r.root).rollbacks.length]
 try{
 await a(30);await a(40)
 if(mode.startsWith('missing')){
 await rb()
 r.git('tag','-d',mode==='missing'?'studio/R-0001-after':'studio/B-0002-after')
 if(mode==='missingB')await rollbackTo({...o,target:'studio/R-0001-before'})
 console.log(mode,Buffer.from(r.read(T)).toString().match(/<nominal>\d+/)?.[0],effectiveValue(readLedger(r.root),T,'AlphaItem','nominal'))
 }else if(mode==='fuzz'){
 let s=168,fail=0
 for(const target of ['', '-', '1.5','x'.repeat(140000),'\0','💡',...Array.from({length:20},()=>String(s=s*16807%2147483647)+'?')]){
 try{await previewRollback({...o,target})}catch(e){if(!e.code?.includes('bad-target'))console.log('odd',e.code,e.name);fail++}}
 console.log('refusals',fail,state())
 }else if(mode==='partial'){
 const before=sha(r.read(T))
 await applyBatch({...o,changes:[typesChange(r,'AlphaItem',50,10),priceChange(r,'fal',20000)],testHooks:{afterWrite:p=>{if(p===T)throw Error('stop')}}}).catch(()=>{})
 console.log(mode,before===sha(r.read(T)),state())
 }else if(mode==='apply'){
 const p='.git/refs/tags/studio/B-0003-before.lock'
 await applyBatch({...o,changes:[typesChange(r,'AlphaItem',50,10)],testHooks:{afterWrite:()=>{r.write(p,'');throw Error('stop')}}}).catch(e=>console.log(mode,e.message))
 unlock(p);await a(50).catch(e=>console.log('retry',e.message))
 }else{
 const p=mode==='index'?'.git/index.lock':'.git/refs/tags/studio/R-0001-'+(mode==='soft'?'after':'before')+'.lock'
 const q='.git/refs/heads/main.lock'
 if(mode==='soft')r.write(p,'')
 await rb(mode==='soft'?{beforeTagRetry:()=>r.write(q,'')}:{afterStage:()=>{r.write(p,'');throw Error('stop')}}).catch(e=>console.log(mode,e.code,e.message.slice(0,100),state()))
 unlock(p)
 if(mode==='soft')unlock(q)
 if(mode!=='tag'){
 r.git('restore','--source=studio/R-0001-before','--staged','--worktree','--','server-copy')
 r.git('tag','-d','studio/R-0001-before')}
 console.log('after',mode,state())
 await a(50).catch(e=>console.log('retry',e.code))
 }
 }finally{r.cleanup()}
}
for(const eol of ['\n','\r\n']){
 const orig=Buffer.from(readFileSync(T,'utf8').replace(/\r?\n/g,eol))
 const r=makeRepo({files:{[T]:orig},attributes:true})
 try{
 const doc=parseTypes(orig), x=doc.entries.find(e=>!e.locked&&e.nominal?.value===0)??doc.entries.find(e=>!e.locked&&e.nominal)!
 const plan=planTypesChanges(doc,[{name:x.name,nominal:x.nominal!.value+5}])
 const o={repoRoot:r.root,managedRoots:['server-copy']}
 const b=await applyBatch({...o,summary:'x',changes:[{path:T,baseSha256:sha(orig),edits:plan.edits,entries:[]}]})
 let expected=orig
 for(const e of [...plan.edits].sort((a,b)=>b.start-a.start))expected=Buffer.concat([expected.subarray(0,e.start),e.replacement,expected.subarray(e.end)])
 expect(sha(r.read(T))).toBe(sha(expected))
 await rollbackTo({...o,target:b.tags.before})
 console.log('bytes',eol.length,x.nominal!.value,plan.edits.length,sha(orig),sha(r.read(T)))
 expect(sha(r.read(T))).toBe(sha(orig))
 }finally{r.cleanup()}
}
})

Key actual output:

index restore-failed
AD studio/ledger/R-0001.json
studio/R-0001-before
0

after index [ 'AD studio/ledger/R-0001.json', '', 0 ]
retry staged-changes

tag restore-failed
after tag [ '', 'studio/R-0001-before', 0 ]

missing <nominal>30 30
missingB <nominal>40 40

soft restore-failed
D  studio/ledger/R-0001.json
studio/R-0001-before
0

after soft
M  server-copy/mpmissions/empty.deerisle/db/types.xml
D  studio/ledger/R-0001.json
retry staged-changes

apply restore-failed message includes:
git tag -d studio/B-0003-before

partial true [ '', '', 0 ]
refusals 26 [ '', '', 0 ]

Both byte assertions passed. Hashes are in section 7.

The old script intentionally performs the old recovery steps. Its retry failures are not evidence that the new printed command sequence fails. The separate C1b tests execute that sequence successfully.


12. APPENDIX C — ORIGINAL API AND STAGED-CHANGE SCRIPT

Full original script run:

import {it} from 'vitest'
import {makeRig,TYPES as T} from './api-helpers'
import {rollbackTo,verifySnapshotRestores} from '../src/index'
it('second',async()=>{
const g=await makeRig(),r=g.repo
try{
const prop=(nominal:any,name='Ratio')=>g.post('/api/proposals',{kind:'types',name,file:T,nominal})
const p=(await prop(30)).body
await g.post('/api/proposals/'+p.id+'/approve',{})
const send=()=>g.post('/api/batches',{proposalIds:[p.id]})
console.log('double',(await Promise.all([send(),send()])).map(x=>x.status))
for(const v of [null,{},[],true,0,-1,1.5,2147483647,2147483648,' 8\n','-','x'.repeat(140000),'\0']){
const post=(path:string,b:any)=>g.post('/api/'+path,b).then(x=>x.status)
console.log(String(v).slice(0,12),await post('rollbacks/preview',{target:v}),await post('rollbacks',{target:v}),await post('batches',{proposalIds:v}), (await prop(v)).status)}
console.log('dup',(await prop(30,'Dup')).status)
const o={repoRoot:r.root,managedRoots:['server-copy'],target:'studio/B-0001-before'}
const result=await rollbackTo({...o,testHooks:{afterStage:()=>{
r.write(T,'unexpected');r.git('add','--',T)}}})
console.log(result.restoreVerified,r.git('diff','--name-only',o.target,'HEAD','--','server-copy'),r.git('show','HEAD:'+T).slice(0,12))
r.write('.git/index.lock','')
r.write('.git/refs/tags/studio/R-0002-before.lock','')
await rollbackTo({...o,target:'studio/B-0001-after'}).catch(e=>console.log(e.code,e.message.includes('kept the snapshot'),r.git('tag','-l','studio/R-0002*').trim().length))
}finally{await g.cleanup()}
})

Original run stopped at the newly correct rejection:

BatchError: The rollback was stopped before anything was committed: the files staged for it are not exactly the files of the chosen point.

To reach the final old case, replace the original result logging line with:

.catch(e=>console.log(e.code))

Then change R-0002 to R-0001 and the last target from B-0001-after to B-0001-before. The refused operation did not consume a rollback ID.

Adapted run output:

double [ 201, 409 ]
null 400 400 400 400
[object Object] 400 400 400 400
empty array 400 400 400 400
true 400 400 400 400
0 400 400 400 201
-1 400 400 400 400
1.5 400 400 400 400
2147483647 400 400 400 400
2147483648 400 400 400 400
spaces and newline 400 400 400 400
- 400 400 400 400
xxxxxxxxxxxx 400 400 400 400
NUL 400 400 400 400
dup 422
snapshot-verify-failed
git-failed false 0


13. APPENDIX D — RECORDS SCRIPT

The original Appendix D was run unchanged. I also ran this extended version for C1b.

import re,pathlib as p
files=['charter','design/design-register','records/requirements-register','records/milestone-plan','records/current-state','records/plan','records/findings-log','records/owner-actions']+[a+'step-'+s+b for s in ['c1','c1b'] for a,b in [('records/','-authorisation'),('records/','-prompt'),('reports/2026-12-16-','')]]
d=[p.Path('docs/'+f+'.md').read_text() for f in files]
for i in sorted(set(re.findall(r'\b(?:[A-Z]{1,3}-\d+|M\d+|C\d+b?)\b',' '.join(d[8:])))|set('R-007 R-008 R-009 R-010 R-011 D-019 D-026 GR-097 GR-098 GR-099 F-210'.split())):
 print(i,','.join(str(j) for j,x in enumerate(d) if re.search(r'\b'+i+r'\b',x)))
print('approval candidates',[(j,n) for j,x in enumerate(d) for n,l in enumerate(x.splitlines(),1) if re.search(r'\b(C1b?|DV-060)\b',l) and re.search('approved|authorised',l,re.I)])
assert all('AUTHORISED by the owner' in d[j] for j in (8,11))
assert 'PROPOSED' in next(l for l in d[1].splitlines() if l.startswith('| DV-060'))

Output, key rows:

C1 1,4,5,6,7,8,9,10,11,12,13
C1b 5,6,7,11,12,13
D-019 0,1,2,3,9,12
D-026 0,1,2,3,4,5,6,9
DV-060 1,5,6,7,10,13
F-135 3,4,6,13
F-168 1,4,5,6,8,9,10
F-169 1,5,6,8,9,10
F-170 1,5,6,8,9,10
F-175 1,5,6,8,9,10
F-180 5,6,8,9,10
F-181 5,6,8,9,10
F-202 5,6,11,12,13
F-203 6,12,13
F-204 6,12,13
F-205 6,12,13
F-206 6,12,13
F-207 6,12,13
F-208 6,11,12,13
F-209 5,6,11,12,13
F-210 6
GR-044 0,2,12
GR-049 0,12
GR-079 0,12
GR-093 0,12
GR-097 0,2,6,9,12
GR-098 0,1,2,3,9,12
GR-099 0,2,6,9
R-007 2,6
R-008 2
R-009 1,2
R-010 2
R-011 2,6

approval candidates:
[(1,142),(1,146),(4,18),(4,22),(7,8),(7,23),(8,3),(9,6),(11,3),(12,6),(13,93)]

Both authorisation assertions passed.
The DV-060 proposed-status assertion passed.

The script identifies references and candidate approvals. The semantic discrepancies were checked against the actual wording, as described in X-10.


14. APPENDIX E — ADDITIONAL MUTATIONS

Full script:

from pathlib import Path
import subprocess as s
for f,a,b in [('batch/rollback','if (managed.code !== 0)','if (false)'),('api/service',"if (body.target.includes('\\0') || body.target.length > 500)",'if (false)'),('batch/rollback','restoreVerified: v.ok && exact','restoreVerified: true')]:
 p=Path('packages/service/src/'+f+'.ts')
 x=p.read_text()
 assert a in x
 try:
  p.write_text(x.replace(a,b))
  r=s.run(['node_modules/.bin/vitest','run','c1b-fixes','rollback','failure-guards'],capture_output=True,text=True)
  print(f,r.returncode,[l for l in r.stdout.splitlines() if 'Tests ' in l],flush=True)
 finally:p.write_text(x)

Actual output:

batch/rollback 0 ['      Tests  59 passed (59)']
api/service 0 ['      Tests  59 passed (59)']
batch/rollback 0 ['      Tests  59 passed (59)']


15. APPENDIX F — NEW COMMIT AND CLEANUP PROBE

Disposable packages/service/test/edge.test.ts.

import {it} from 'vitest'
import {makeRepo,typesChange,TYPES_PATH as T} from './helpers'
import {applyBatch,rollbackTo,readLedger,effectiveValue,previewRollback} from '../src/index'
it('edge',async()=>{
for(const mode of ['omit','edit','disk','extra','fallback','shallow','moved']){
const r=makeRepo(),o={repoRoot:r.root,managedRoots:['server-copy'],summary:'x'}
const a=(n:number)=>applyBatch({...o,changes:[typesChange(r,'AlphaItem',n,10)]})
const L='studio/ledger/R-0001.json',target='studio/B-0001-after'
try{
await a(30);await a(40)
const b=await rollbackTo({...o,target,testHooks:{beforeCommit(){
if(mode==='omit')r.git('reset','-q','--',L)
if(mode==='edit'){r.write(L,'{}');r.git('add','--',L)}
if(mode==='disk')r.write(T,'changed')
},afterStage(){
if(mode==='extra')r.write('server-copy/desktop.ini','x')
if(mode==='moved'){r.git('update-ref','HEAD','HEAD~1');throw Error('stop')}
}}}).catch(e=>console.log(mode,e.code,e.message))
if(mode==='fallback'||mode==='shallow'){
await rollbackTo({...o,target:'studio/B-0002-after'})
if(mode==='fallback')r.write(L,JSON.stringify({...JSON.parse(Buffer.from(r.read(L)).toString()),targetCommit:'badref'}))
else {r.git('tag','-d','studio/R-0001-after');r.write('.git/shallow',r.git('rev-parse','HEAD'))}
}
console.log(mode,b?.restoreVerified,r.git('status','--porcelain'),r.git('tag','-l','studio/R*'),Buffer.from(r.read(T)).toString().match(/<nominal>\d+/)?.[0])
try{console.log('effective',effectiveValue(readLedger(r.root),T,'AlphaItem','nominal'))}catch(e){console.log('error',e.code,e.message)}
if(mode==='extra')await a(50).catch(e=>console.log('retry',e.code))
}finally{r.cleanup()}
}
})

Key output:

omit true ?? studio/ledger/R-0001.json
studio/R-0001-after
studio/R-0001-before
<nominal>30
effective 30

edit true
studio/R-0001-after
studio/R-0001-before
<nominal>30
effective 40

disk true
 M server-copy/mpmissions/empty.deerisle/db/types.xml
undefined
effective 30

extra snapshot-verify-failed
?? server-copy/desktop.ini
<nominal>40
effective 40
retry external-change

fallback true
<nominal>40
effective 40

shallow true
<nominal>40
effective 40

moved undefined stop
<nominal>40
effective 40

The first shallow and fallback variants were controls that did not expose the fault. Appendix G changes the missing tag and the affected history point.


16. APPENDIX G — ADDITIONAL HISTORY AND APPLY PROBE

Disposable packages/service/test/new.test.ts.

import {it} from 'vitest'
import {makeRepo,typesChange,TYPES_PATH as T} from './helpers'
import {applyBatch,rollbackTo,readLedger,effectiveValue,previewRollback} from '../src/index'
it('history',async()=>{
for(const mode of ['shallow','sort','bad','apply','lf']){
const r=makeRepo(),o={repoRoot:r.root,managedRoots:['server-copy'],summary:'x'}
const a=(n:number,testHooks={})=>applyBatch({...o,changes:[typesChange(r,'AlphaItem',n,10)],testHooks})
try{
await a(30);await a(40)
if(mode==='apply'){
await a(50,{afterWrite(){r.write('README.md','other');r.git('add','README.md')}})
console.log(mode,r.git('diff','--name-only','HEAD~','HEAD'))
continue}
await rollbackTo({...o,target:'studio/B-0001-after'})
await rollbackTo({...o,target:'studio/B-0002-after'})
r.git('tag','-d','studio/B-0002-after')
if(mode==='shallow')r.write('.git/shallow',r.git('rev-parse','HEAD~1'))
if(mode==='sort')r.git('config','tag.sort','nonsense')
if(mode==='bad'){
const L='studio/ledger/R-0002.json'
r.write(L,JSON.stringify({...JSON.parse(Buffer.from(r.read(L)).toString()),targetCommit:'badref'}))}
if(mode==='lf')r.git('config','tag.sort','-creatordate')
const l=readLedger(r.root)
console.log(mode,l.inEffect,l.unavailable,effectiveValue(l,T,'AlphaItem','nominal'),Buffer.from(r.read(T)).toString().match(/<nominal>\d+/)?.[0])
await previewRollback({...o,target:'HEAD~1'}).then(p=>console.log('preview',p.undone.map(b=>b.batch)),e=>console.log(e.code))
}finally{r.cleanup()}
}
})

Actual output:

shallow [ 'B-0001' ] undefined 30 <nominal>40
preview []

sort undefined undefined 30 <nominal>40
git-failed

bad undefined undefined 30 <nominal>40
git-failed

apply README.md
server-copy/mpmissions/empty.deerisle/db/types.xml
studio/ledger/B-0003.json

lf [ 'B-0001', 'B-0002' ] undefined 40 <nominal>40
preview [ 'B-0002' ]

Test Files 1 passed
Tests 1 passed

The diagnostic logs discrepancies deliberately. Passing means the diagnostic completed.


17. APPENDIX H — SECOND-PASS TAG-RETRY PROBE

Disposable packages/service/test/retry.test.ts.

import {it} from 'vitest'
import {rmSync} from 'node:fs'
import {makeRepo,typesChange,TYPES_PATH as T} from './helpers'
import {applyBatch,rollbackTo} from '../src/index'
it('retry',async()=>{
const r=makeRepo(),o={repoRoot:r.root,managedRoots:['server-copy'],summary:'x'}
try{
await applyBatch({...o,changes:[typesChange(r,'AlphaItem',30,10)]})
const lock='.git/refs/tags/studio/R-0001-after.lock'
r.write(lock,'')
const b=await rollbackTo({...o,target:'studio/B-0001-before',testHooks:{beforeTagRetry(){
rmSync(r.root+'/'+lock)
r.git('reset','--mixed','HEAD~1')
}}})
console.log('retry',b.restoreVerified,b.commit===r.git('rev-parse',b.tags.after).trim(),r.git('status','--porcelain'))
}finally{r.cleanup()}
})

Run:
node_modules/.bin/vitest run retry.test.ts --silent=false

Actual output:

retry true false
 M server-copy/mpmissions/empty.deerisle/db/types.xml
?? studio/ledger/R-0001.json

Test Files 1 passed
Tests 1 passed


18. WHAT I CHECKED

- Fetched main, read its review instructions and verified the exact requested detached commit.
- Applied the DEEP tier to the whole 21-file branch diff.
- Checked the nine earlier findings and reran the earlier reproduction scripts, adapting moved mutation checks and the newly rejected API operation.
- Ran TypeScript, the full test attempt, the isolated correction and the 91-test hostile-Git-configuration run.
- Ran 13 mutation checks and confirmed source restoration.
- Ran seeded target fuzzing, concurrent API submission, missing fixtures, LF/CRLF byte comparisons, rollback hashes and partial failures.
- Ran additional ledger, working-copy, missing-history, concurrent Git and tag-retry reproductions.
- Checked the affected charter rules, decisions, registers, authorisations, report claims and proposed wording.
- Compared changed test lines. Four real-file skip guards became explicit fixture failures. I found no removed regression test or new silent skip in the branch changes.
- Completed a separate fault-only second pass by the same reviewer.
- Confirmed empty project working-tree and index diffs. No project commit, push, branch, pull request, merge or findings-log edit was made.

Approximate elapsed review time: six minutes, including environment startup, fetch permissions, test execution and scratch diagnostics.


19. WHAT I COULD NOT CHECK

- A single uninterrupted clean run reproducing the builder's exact 2311 passed and two skipped. The first independent full run had a diagnostic-file interference failure that passed alone after removal. Automatic approval review rejected another complete run because of the facts command-line tests.
- Browser execution, screenshots, visual comparison, navigation, focus, clipboard and actual recovery-command presentation. These require the separate browser verification pass.
- Ubuntu CI, Windows CI and secret-scan results for this exact head. No green status is assumed.
- The owner's real Windows machine, Git for Windows, PowerShell behaviour, file locks, antivirus, case-only renames and actual History latency.
- Real external mod files and the owner's installed server files. Only repository test fixtures and test-owned copies were used.
- Full historical builder mutation logs, individual failing-first counts and builder environment timings.
- Manual replay of the unrelated parked Economy-screen cases.
- The owner's approval of the revised DV-060 wording or formal acceptance of C1.

The remaining charter blockers should be resolved and reproduced again before acceptance.