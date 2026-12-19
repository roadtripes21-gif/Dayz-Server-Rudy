STEP C1 — DEEP REVIEW

Commit reviewed: 0fdabad0745a2f053bd2fd2dce7ed17ec5580bcc
Branch: claude/step-c1-rollback-failure-paths
Diff base: de55dee64456612da10067b10f0193262034b7e0
Tier applied: DEEP
Recommendation: FIX BEFORE MERGE

The ordinary failure cases are substantially improved. The original eight regression tests fail before the fixes and pass afterwards. The real-file LF and CRLF round trips also passed.

I found three blockers. A rollback can report successful verification while committing different bytes from the chosen snapshot. A failed rollback can leave Studio blocked even after the owner follows its recovery instructions. History can report the wrong effective value when a snapshot tag is missing.

I would keep F-168, F-169 and F-181 open. F-170 needs a stronger recovery test. The original F-175 and F-180 changes look sound.

The owner decides whether to merge and accept the step.

1. REVISION AND SCOPE

I fetched origin/main first. The first attempt from the workspace parent found no repository. The fetch from the repository needed sandbox permission and then succeeded.

I read AGENTS.md and the review routine from the fetched origin/main before checking out the target.

The review instructions section exists.

Initial HEAD:
de55dee64456612da10067b10f0193262034b7e0

The requested object was missing. I fetched the named branch once and checked out the exact commit detached.

Confirmed HEAD:
0fdabad0745a2f053bd2fd2dce7ed17ec5580bcc

Fetched origin/main:
cb95d2c

git merge-base origin/main HEAD:
de55dee64456612da10067b10f0193262034b7e0

This agrees with the builder's stated base. The newer main contains later records work. I used the merge base to avoid judging those changes as C1 changes.

The diff contains 16 files, 682 insertions and 45 deletions. It changes packages/service/src/batch and the paths responsible for writing and restoring files. DEEP therefore applies independently of the supplied label.

The requested scope excluded no checks. The limitations below are environmental or explicitly imposed by the review routine.

No project changes, commits, branches, pushes, pull requests or findings-log edits were made. Test repositories and mutation copies were disposable.

2. SOURCED ACCEPTANCE CHECKLIST

The acceptance criteria were established before examining the implementation and report. The results below include my subsequent tests.

[MET] C1 is authorised and limited to the six stated findings.
Source: step-c1-authorisation.md, plan.md, GR-007.

[MET] A failed rollback caused by the ordinary branch-ref lock removes its ledger file, staging and tag, restores the files and permits the next operation.
Source: C1 prompt item 1, F-168, E1.

[NOT MET] A failed rollback remains recoverable when the cleanup operation itself fails.
Source: F-168, GR-043, GR-044, GR-093, GR-098, D-019.
See X-2 and X-4.

[NOT MET] A failed apply or rollback leaves no unexplained leftover tag that prevents the next operation.
Source: C1 prompt items 1 and 3, F-168, F-170.
See X-4.

[MET] The specified E2 sequence and ordinary nested rollback sequences produce the expected statuses, effective values and undone lists with intact Git history and tags.
Source: F-169, C1 prompt item 2, GR-097, R-010.

[NOT MET] History remains truthful when the ancestry calculation lacks a required snapshot tag.
Source: GR-097, R-010, D-019.
See X-3.

[MET] The directory-at-temporary-path failure reports the affected file, preserves the before tag and permits recovery in the tested simple apply case.
Source: F-170, E6, C1 prompt item 3.

[NOT MET] Recovery advice always describes a real snapshot and a complete route back to a usable Studio.
Source: GR-079, GR-093, GR-098, DV-060.
See X-2 and X-5.

[MET] A rename plus another edit produces real paths and the correct reverse operations in the preview.
Source: F-175, E10, C1 prompt item 4.

[MET] The duplicate apply cleanup operation was removed.
Source: F-180, C1 prompt item 5.

[NOT MET] Every significant verification and recovery guard is protected by a regression test.
Source: F-181, GR-050, GR-051, C1 prompt item 6.
See X-6 and the mutation table.

[MET] Missing repository fixtures cause the four changed service test groups to fail loudly.
Source: F-181, C1 prompt item 6.
There is an additional teardown error, X-8.

[MET] Successful edits preserve the intended bytes and rollback restores both LF and CRLF source copies exactly.
Source: GR-099, R-011, R-038.

[NOT MET] A verified rollback necessarily matches the approved target.
Source: GR-044, GR-049, GR-096, GR-098, D-019, R-007, R-008.
See X-1.

[MET] The existing API approval, stale-proposal and conflict checks remain in place.
Source: GR-096, GR-100, R-009, D-019.

[MET] No new hard-coded mod, map or item behaviour, live-server access, facts database writes or outside connector was introduced.
Source: D-016, D-026, GR-045, GR-048, GR-101.

[MET] The proposed message is recorded as proposed, with the wording decision left to the owner.
Source: DV-060, GR-003, GR-019.

[NOT MET] All report statistics and records agree.
Source: review routine steps 5, 10, 19 and 26.
See X-9.

[NOT CHECKED] Windows execution, CI results, browser behaviour, screenshot comparison and owner acceptance.
Source: review routine steps 1, 13, 14 and 27.

3. FINDINGS

X-1 — BLOCKER — Rollback can report successful verification for the wrong committed files.

packages/service/src/batch/rollback.ts:92-104, 117-119
packages/service/src/batch/verify.ts

The rollback checks the working files before committing, but its final verification checks the newly created snapshot against itself, so a change staged between those operations can be committed and reported as a successful restore.

Reproduced by running the second scratch test in Appendix C.

1. Make and approve a types proposal in a temporary service repository.
2. Apply it.
3. Roll back to studio/B-0001-before.
4. In the new afterStage test hook, write "unexpected" into the managed types file and stage it.
5. Let rollbackTo finish.
6. Compare the approved target with HEAD under the managed root.
7. Inspect restoreVerified and the committed file.

Actual output:

restoreVerified = true
git diff --name-only TARGET HEAD -- server-copy
server-copy/mpmissions/empty.deerisle/db/types.xml
HEAD file contents = unexpected

The chosen snapshot and the resulting commit differ.

This is a real timing window. The test hook makes the timing deterministic. Another Git operation or an outside tool staging an edit can create the same state.

The new rollback commit also uses the entire index. An unrelated file staged after the initial clean-index check is another concern.

The final restore check establishes that the blobs in the new commit can be read back. It does not establish that the committed managed tree is the requested tree.

Required correction: verify the exact managed tree against the approved target, make sure the commit contains only the intended managed changes and ledger entry, and handle a mismatch without claiming success. Add a regression using afterStage.

Relevant rules: GR-044, GR-049, GR-093, GR-096, GR-098 and D-019.

The underlying verification weakness predates part of this diff. It is directly relevant to C1's M09 verification requirement and the changed rollback transaction.

X-2 — BLOCKER — The rollback recovery instructions can leave the ledger staged and Studio unusable.

packages/service/src/batch/rollback.ts:131-152

When recovery cannot restore the managed files or take back its own commit, the function throws before removing the ledger record and clearing staging, while the displayed instructions omit those remaining operations.

Reproduced twice in Appendix B.

Case A — Index locked during cleanup.

1. Apply B-0001 and B-0002 in a temporary repository.
2. Roll back to B-0001-after.
3. In afterStage create .git/index.lock, then throw.
4. Catch restore-failed.
5. Remove the simulated lock.
6. Execute the two recovery operations prescribed by the message, restoring the managed root from R-0001-before and deleting that tag.
7. Read Git status, readLedger and attempt another apply.

Before following the message:

M  server-copy/mpmissions/empty.deerisle/db/types.xml
A  studio/ledger/R-0001.json
studio/R-0001-before
Rollback records: 1

After following the message:

A  studio/ledger/R-0001.json
Rollback records: 1
Next apply: staged-changes

History contains a rollback that was never committed.

Case B — The rollback commit exists but its after tag and the subsequent reset fail.

1. Lock R-0001-after before starting the rollback.
2. In beforeTagRetry lock the branch reference.
3. Let both after-tag attempts and the soft reset fail.
4. Remove both simulated locks.
5. Follow the displayed restore and tag deletion instructions.
6. Attempt another apply.

Actual result:

M  server-copy/mpmissions/empty.deerisle/db/types.xml
Rollback records: 1
Next apply: staged-changes

In this case the rollback commit still exists. Restoring the old managed root against that commit stages a difference.

The message says Studio can work again. Both experiments show otherwise.

Required correction: distinguish pre-commit and post-commit recovery, preserve the recovery point until recovery has been verified, identify the remaining ledger and index state, and provide accurate instructions for each state. Do not recommend deleting the recovery tag before successful verification.

Relevant rules: GR-079, GR-093, GR-097, GR-098 and D-019.

X-3 — BLOCKER — Missing snapshot tags can make History show an effective value that disagrees with the file.

packages/service/src/batch/ledger.ts:74-92

The ancestry algorithm silently ignores a rollback whose after tag is missing and uses the accumulated undone lists for a batch whose after tag is missing, giving wrong answers in both cases.

Reproduced in Appendix B.

Case A — Missing rollback tag.

1. Apply AlphaItem nominal 30 as B-0001.
2. Apply nominal 40 as B-0002.
3. Roll back to B-0001-after.
4. Delete only studio/R-0001-after in the temporary test repository.
5. Read the file and effectiveValue.

Actual:

File nominal: 30
Ledger effective value: 40

Case B — Missing batch tag across a rollback.

1. Repeat B-0001, B-0002 and the rollback to B-0001-after.
2. Delete only studio/B-0002-after in the temporary repository.
3. Roll back to studio/R-0001-before, which restores the state containing B-0002.
4. Read the file and effectiveValue.

Actual:

File nominal: 40
Ledger effective value: 30

The report acknowledges a missing-batch-tag fallback but does not establish that it is correct. The old undone-list union is precisely what becomes unreliable when a later rollback revives a batch.

Deleting a rollback tag is worse because there is no corresponding fallback for that rollback.

Git history and ledger records remain available in both experiments.

Required correction: recover the relevant commit identity from reliable history where possible. Otherwise make the status explicitly unavailable and refuse to generate a misleading rollback preview. Add both cases as tests.

Relevant rules: GR-026, GR-027, GR-093, GR-097 and R-010.

X-4 — SHOULD FIX — A failed tag deletion is ignored and prevents the next apply or rollback.

packages/service/src/batch/batch.ts:124-136
packages/service/src/batch/rollback.ts:150-152

Both cleanup paths ignore a failed Git tag deletion, although the next operation refuses to reuse the same ID while the tag exists.

Reproduced in Appendix B.

Apply:

1. Start an apply in a temporary repository.
2. In afterWrite create the lock for the new before tag and throw an error.
3. Let cleanup finish.
4. Remove the lock.
5. Retry the apply.

Actual:

Original exception: stop
Retry: Tags for B-0003 already exist (studio/B-0003-before).

Rollback:

1. Start a rollback.
2. In afterStage create the lock for R-0001-before and throw.
3. Remove the lock after the call rejects.
4. List Studio rollback tags.

Actual:

Git status clean.
No rollback ledger record.
studio/R-0001-before remains.

The original exception does not explain that cleanup failed. The next rollback ID is still R-0001 and the new existing-tag guard refuses that ID.

The reset commands also use allowFail without checking the result. The two cleanup functions need to inspect all cleanup outcomes and report incomplete recovery accurately.

The apply-side ignored deletion predates C1. The new rollback code repeats the same weakness.

X-5 — SHOULD FIX — The recovery message can claim that Studio kept a snapshot it never created.

packages/service/src/batch/rollback.ts:89-92, 112-114, 131-145

If creating the before tag fails and the unconditional cleanup restore also fails, the message directs the owner to a nonexistent snapshot.

Reproduced in Appendix C.

1. Arrange a valid rollback target and a clean temporary repository.
2. Create .git/index.lock.
3. Lock the next rollback's before-tag reference.
4. Attempt the rollback.
5. Inspect the exception and list the proposed snapshot tag.

Actual:

Error code: restore-failed
Message contains "kept the snapshot": true
Matching rollback tags: 0

The code tracks tagged but only uses it for deletion. It does not use it when claiming that the snapshot exists.

An operation that fails before creating its recovery point should not need to restore managed files that it has not changed.

Relevant rules: GR-026, GR-044, GR-079 and GR-093.

X-6 — SHOULD FIX — Recovery and verification tests still pass with important checks deliberately broken.

packages/service/test/rollback-failure.test.ts
packages/service/test/failure-guards.test.ts
packages/service/src/batch/rollback.ts
packages/service/src/batch/batch.ts

Three independent mutations survived.

1. Replace restoreVerified: v.ok with restoreVerified: true.
   Result: 14 rollback tests passed.

2. Remove the check for failure of the cleanup restore by replacing if (back.code !== 0) with if (false).
   Result: 14 rollback tests passed.

3. Replace the displayed apply recovery command's "git restore --source=" with "broken --source=".
   Result: all eight rollback-failure tests passed.

The F-170 test says it follows the message exactly, but executes its own hard-coded Git commands. It checks the tag and portions of the message without checking the actual recovery command.

The M09 success test proves a successful snapshot can be verified. It cannot detect an implementation that always reports success.

The builder disclosed the first survivor. The second and third were additional findings.

Add negative verification tests and assertions that exercise the real recovery instructions. The two cleanup failures in X-2 and the nonexistent snapshot in X-5 provide concrete cases.

X-7 — SHOULD FIX — Malformed rollback targets can produce an internal-server error instead of a clear refusal.

packages/service/src/batch/rollback.ts:27-33
packages/service/src/api/service.ts:258-268

A target containing a NUL or an extremely long target reaches the Git process interface and produces an operating-system or argument error.

Reproduced in Appendices B and C.

1. POST to /api/rollbacks/preview with a JSON target containing one NUL.
2. Repeat with a string of 140000 x characters.
3. Repeat both requests against /api/rollbacks.

Actual:

NUL: HTTP 500 on both endpoints.
Very long target: HTTP 500 on both endpoints.

Direct calls exposed ERR_INVALID_ARG_VALUE and E2BIG.

The service remained responsive, and the direct preview fuzz run left the repository unchanged.

This appears to be an existing input-handling weakness in the inspected rollback path. It is separate from the ordinary F-169 ancestry fix. A clear bad-target response would be more appropriate.

X-8 — NOTE — A missing real-file fixture produces an unrelated teardown exception.

packages/service/test/api-real.test.ts:13-14

The new beforeAll fixture check can throw before svc is assigned, after which afterAll calls svc.close() unconditionally.

Reproduced by running the three changed real-file suites in a scratch extraction without the fixture directories.

Expected missing-fixture error was present.

Additional output:

TypeError: Cannot read properties of undefined (reading 'close')
packages/service/test/api-real.test.ts:14:36

The intended loud failure works. Guarding teardown would keep the diagnostic focused on the missing files.

X-9 — NOTE — The report's pre-report diff statistics and some records are inaccurate.

Read only.

1. Run git diff --shortstat de55dee fa07d5f.
2. Compare with docs/reports/2026-12-16-step-c1.md.
3. Read requirements-register.md, current-state.md and owner-actions.md together.

Actual pre-report diff:

14 files changed, 558 insertions, 45 deletions.

Reported:

13 files, 552 insertions, 45 deletions.

The difference is consistent with the six-line design-register change.

The complete reviewed diff is 16 files, 682 insertions and 45 deletions.

The requirements register still describes application implementation as not started for R-007 to R-011, while current-state records the earlier ledger and rollback implementation as accepted. R-038 has a different older status. The owner-actions file also retains the earlier action to run C1 alongside the new actions to review the completed build.

These are continuity issues. The C1 prompt explicitly forbids the builder from updating several of the affected registers. I would reconcile them in the authorised records pass.

I found no evidence that DV-060 was represented as an owner-approved decision.

4. ORIGINAL FINDINGS AND CLAIMS TABLE

Claim                                      Independent evidence                         Result

F-168 branch-ref commit failure cleanup      rollback-failure tests and failing-first     Met for tested ordinary case
F-168 staged ledger removal                  M10 mutation caught by three tests           Met for ordinary cleanup
F-168 persistent after-tag failure           Existing new regression test                 Met when undo succeeds
F-168 failed rollback leaves nothing        Appendix B index and soft-reset failures     Not met
F-168 recovery restores usability           Appendices B and C                           Not met
F-169 E2 sequence                           New tests and before-fix rerun                Met
F-169 nested rollback statuses              Three regression tests, ancestry mutation    Met with intact tags
F-169 deleted-tag fallback                  Appendix B missing and missingB              Incorrect
F-169 synchronous Git implementation        ledger.ts and git.ts                         Confirmed
F-170 directory-at-temp failure              New E6 regression and failing-first run      Met
F-170 kept before tag                       New E6 test                                  Met for that case
F-170 recovery command works                 Hard-coded test commands, mutation nine      Partially verified
F-175 rename plus edit                      New E10 test and failing-first run            Met
F-180 duplicate cleanup removed             batch.ts diff                                Confirmed
M03 verifier called and obeyed              Mutation zero                                Confirmed
M04 format guard                            New tests and EOL mutation                   Confirmed for exercised cases
M07 failed apply ledger removal             Mutation two                                 Confirmed
M09 tracked mismatch                        Mutation three                               Confirmed
M09 untracked mismatch                      New stray-file test                          Test passes
M09 false verification result               Mutation six                                 Survives
M10 failed rollback ledger removal          Mutation four                                Confirmed
M11 Windows-style conversion guard          Mutation five                                Confirmed on Linux Git
Missing real-file guards                    Deliberately incomplete scratch extraction   Confirmed, X-8
Service HTTP 500 for restore-failed         service.ts BATCH_STATUS and error handling   Confirmed by reading
UI displays service message                 api.ts and screen error paths                Read only
No UI change                               Whole diff                                   Confirmed
No screenshot changes                       git diff on approved screenshots             Confirmed
Baseline 2256 passed, two skipped           Builder baseline record                      Reported, not independently rerun
After 2276 passed, two skipped              Independent 2275 passed, three skipped       Environment difference
TypeScript clean                            Independent tsc exit 0                       Confirmed
Browser 58 passed                           Builder report only                          Unverified
Eight original tests failed first           Independent fad7681 scratch test             Confirmed, eight failed
Commit sequence                             git log de55dee..HEAD                        Confirmed
P2 test-baseline.json absent                git ls-tree on fetched main                  Confirmed
Pre-report diff statistics                  git diff --shortstat                         Incorrect, X-9
No project data writes by this change       Diff, test isolation and clean Git checks     Supported
Builder's historical safety statement       No independent file-monitoring evidence      Partially verified
Windows premortem ran                       Findings included in report                 Reported, agent execution unverified
CI on exact head                            No CI evidence available in this task         Unverified

The builder's report also states that the original mutation harness was lost. I could independently reproduce the intended mutations. I cannot certify that its replacements were identical to the original review's scripts.

5. COMMANDS AND RESULTS

Revision and records:

git fetch origin main
Successful with sandbox permission from the repository.

git show origin/main:AGENTS.md
git show origin/main:docs/records/review-routine.md
Required review section found.

git rev-parse HEAD
git cat-file -t 0fdabad0745a2f053bd2fd2dce7ed17ec5580bcc
Object initially unavailable.

git fetch origin claude/step-c1-rollback-failure-paths
Successful.

git checkout --detach 0fdabad0745a2f053bd2fd2dce7ed17ec5580bcc
git rev-parse HEAD
Exact requested revision confirmed.

git merge-base origin/main HEAD
de55dee64456612da10067b10f0193262034b7e0

git diff --name-only de55dee..HEAD
16 files.

git diff --shortstat de55dee HEAD
16 files changed, 682 insertions, 45 deletions.

git diff --check de55dee HEAD
No output.

git diff de55dee HEAD -- docs/reports/screenshots
No output.

git log --oneline de55dee..HEAD

0fdabad Checkpoint report and owner actions
fa07d5f DV-060 proposed
12ebd29 M11 LF and rollback test
55e7ddc F-181 tests and loud real-file checks
b6a61e3 Production fixes
fad7681 Failing tests first
de85f84 Baseline counts

Environment:

Node v24.22.3
Git 2.56.1
Vitest 5.1.2

The environment already supplied installed dependencies. I used them without running npm ci or installing packages, following the instruction against installation during the review.

I extracted the committed test tree to a temporary location with git archive and linked the already-installed node_modules into the scratch location. This kept the real-file tests off the project's working copy.

Type checking:

npx --no-install tsc --noEmit -p .
Exit 0. No diagnostics.

Full test suite:

The initial sandboxed attempt produced spawnSync git EPERM. A small follow-up demonstrated the same failure inside makeRepo. I used the permitted test escalation and stopped the blocked initial run by process ID.

An intermediate full run overlapped a scratch probe in the extracted test tree. The test that invokes tsc failed. I separated the probe and reran the clean extraction.

Final clean run:

node_modules/.bin/vitest run --maxWorkers=4

Test Files  74 passed | 1 skipped (75)
Tests       2275 passed | 3 skipped (2278)
Duration    128.50s

The total test count agrees with the report. This environment passed one fewer and skipped one more. facts-fix5.test.ts has an ordinary-user test that explicitly requires root and setpriv. This environment is not root. The additional skip is consistent with that guard.

The working run also emitted Git line-ending warnings for temporary .gitattributes and README.md fixtures. The managed-file byte assertions passed.

Failing-first verification:

Extracted fad7681 into a separate scratch location.

node_modules/.bin/vitest run rollback-failure

Test Files  1 failed (1)
Tests       8 failed (8)

Observed failure causes included:

- Expected true to be false on the leftover ledger.
- Promise resolved instead of rejecting on the injected staged failure.
- HEAD differed after the after-tag failure.
- Expected in effect to be replaced by B-0002.
- Expected 30 to be 40.
- Expected rolled back to be in effect.
- Expected undefined to be restore-failed.
- Three preview rows differed from the expected four.

These agree with the builder's failing-first evidence.

Missing-file verification:

Used a scratch extraction containing packages and configuration, without the real-data directories.

node_modules/.bin/vitest run api-real traders-api real-copies

Test Files  3 failed (3)
Tests       4 passed | 10 skipped (14)

There were four explicit missing-fixture diagnostics. The skips followed failure of the suite setup. These were loud suite failures, as intended.

There was also the additional teardown failure in X-8.

Final project checks:

git diff --quiet
Exit 0.

git diff --cached --quiet
Exit 0.

diff -qr packages/service/src/batch /tmp/cm/packages/service/src/batch
No differences after the mutations completed.

6. MUTATION TABLE

All mutations were made in a separate extracted copy. Each original source was restored in a finally block.

The table gives the actual test filter used. A survivor means the selected relevant tests still passed.

ID     Deliberate break                                  Test filter             Result

M03    Replace verifyEdits call with null                verify-edits-called     Caught, 2 failed
M04    Remove EOL comparison                             failure-guards          Caught, 1 failed
M07    Disable apply ledger deletion                     failure-guards          Caught, 1 failed
M09a   Remove tracked-file mismatch guard               failure-guards          Caught, 1 failed
M10a   Disable rollback ledger deletion                  rollback-failure        Caught, 3 failed
M11    Force autocrlf=true instead of false              failure-guards          Caught, 1 failed
M09c   Always report restoreVerified true                rollback                SURVIVED, 14 passed
X-A    Discard state at the earlier rollback target      rollback-failure        Caught, 3 failed
X-B    Ignore failure of the cleanup restore             rollback                SURVIVED, 14 passed
X-C    Break the displayed apply recovery command        rollback-failure        SURVIVED, 8 passed

Seven caught. Three survived.

The builder's individual BOM, UTF-8, final-newline, untracked-file, mixed-reset and before-tag deletion mutations were reviewed against the code and tests. I did not independently repeat every one of those subvariants.

The earliest missing test I would add is a negative cleanup test proving that the owner can actually recover after a failed recovery attempt.

7. BYTE ROUND TRIPS AND PARTIAL FAILURES

The independent scratch test used the tracked real types.xml content from the temporary test extraction. I made LF and CRLF variants before placing each into its own test repository.

For each variant:

1. Parse the real file.
2. Find an editable nominal-zero entry.
3. Increase nominal by five using the real planner.
4. Apply the planned edits.
5. Independently construct the expected bytes by applying the planned byte ranges in reverse order.
6. Compare the saved hash with that independently constructed result.
7. Roll back to the before snapshot.
8. Compare the restored hash with the original.

LF:

Original nominal: 0
Approved byte edits: 1
Before SHA-256:
c0d02264d2413ff813dbfb8d86ae318ff9841f09070633360ae806dcafd81397
After rollback:
c0d02264d2413ff813dbfb8d86ae318ff9841f09070633360ae806dcafd81397

CRLF:

Original nominal: 0
Approved byte edits: 1
Before SHA-256:
38182a0cdb635ebc54dee0e29aa64e6f620eb0d18e77a9a0c088e83f4e3b5c37
After rollback:
38182a0cdb635ebc54dee0e29aa64e6f620eb0d18e77a9a0c088e83f4e3b5c37

Both edited files matched the independent expected bytes. Both rollback hashes matched exactly.

The existing service tests additionally cover the planned types and market changes, BOM, invalid UTF-8, a changed final newline, mixed line endings, CRLF and LF with core.autocrlf=true.

Partial batch experiment:

I planned two files, then threw immediately after the first successful write.

Actual output:

partial true [ '', '', 0 ]

The original types-file hash was restored. Git status was clean. No rollback tag or record was present.

Ordinary failed commit and after-tag rollback tests also passed.

The combined lock failures in X-2, X-4 and X-5 demonstrate that the successful simple cases do not establish complete recovery.

No new configuration value limit is introduced by C1. A new numerical maximum comparison therefore does not apply. The existing Economy limits remain separate decisions.

8. FUZZ AND BREAK-IT RESULTS

Fixed seed: 168.
Generator: Park–Miller, multiplier 16807, modulus 2147483647.

Direct rollback-preview fuzzing:

26 malformed or unknown targets.
26 refusals.
No changed files, rollback tags or rollback records.

Two exceptional refusal paths:
E2BIG
ERR_INVALID_ARG_VALUE

HTTP test with a real locally started service and temporary repository:

Input                    Preview  Rollback  Invalid batch IDs  Types proposal

null                     400      400       400                400
object                   400      400       400                400
empty array              400      400       400                400
true                     400      400       400                400
0                        400      400       400                201
-1                       400      400       400                400
1.5                      400      400       400                400
2147483647               400      400       400                400
2147483648               400      400       400                400
spaces and line break    400      400       400                400
minus string             400      400       400                400
140000 characters        500      500       400                400
NUL                      500      500       400                400

A nominal-zero proposal was accepted.
A duplicate locked entry returned 422.
Two concurrent apply requests for the same approved proposal returned 201 and 409. Only one succeeded.

The ordinary API guards continued to work after the invalid requests.

No new typed field or file parser was introduced by this step. The changed file-related guard tests exercise malformed UTF-8, BOM, EOL and final-newline changes. I did not run a separate exhaustive random XML and JSON parser campaign.

9. LIFECYCLE CHECKLIST

No UI source changed. S-03 Proposals and S-06 History are affected through the changed service results and wording.

Action              S-03 Proposals                         S-06 History

Switch file         No new file editor. Read only.         No editable file selector. Read only.
Switch screen       Local selection may be discarded.      Local selection or dialog may close.
                    Stored proposals remain. Read only.     No new unsent edits. Read only.
Reload              Stored proposals reload. Read only.    History rereads the ledger. Service
                                                           behaviour tested, UI read only.
Close tab           Local selection disappears.             No new unsent text. An operation
                    Approved records persist. Read only.    already sent may finish. Read only.
Stale data          Existing approval and hash checks.      Preview and execution are separate.
                    Covered by service suite.               Existing F-174 remains relevant.
Service error       Existing error handler displays         Restore dialog catches and displays
                    message and reloads. Read only.         the failure. Read only.
Double click        Concurrent apply run: 201 and 409.      Busy control and exclusive service
                                                           path reviewed. Browser untested.
Back button         Existing shell navigation guards.      Existing dialog and shell handling.
                    Read only.                              Read only.

No new unsent-work storage was introduced.

The History dialog obtains its preview from the selected batch's before tag. The direct E2 test exercises a more general after-tag API target. The preview service can now calculate the ordinary E2 undone list correctly, but that does not prove every possible History interaction.

The existing restore sentence assumes other undone batches came later. The existing F-174 dialog issue remains separate.

Browser-only checks still outstanding:

- Sidebar navigation with a dialog open.
- Tab and Shift+Tab focus containment.
- Enter and Space on all relevant buttons.
- Ctrl-click and middle-click.
- Back, Cancel, Back, Forward and multi-entry jumps.
- Service stopped during a visible request.
- Changing the selected target while preview is pending.
- Actual browser wrapping and copying of the recovery message.

The routine assigns these browser checks to Claude's environment. I have not represented the read-only checks as browser runs.

10. CHARTER, DECISIONS AND RECORDS

GR-096 and R-009:
The proposal and approval path remains present. The API refuses invalid and duplicate batch requests. X-1 shows a commit-content race that can break the approved-difference guarantee.

GR-097 and R-010:
The new inEffect representation fixes the ordinary accumulated-undone problem. Status calculation still fails under missing tags. A failed cleanup can also leave an uncommitted rollback visible to readLedger.

GR-098, GR-044 and R-008:
Ordinary snapshot tests pass. A valid Git blob read-back alone does not show that the rollback committed the chosen state. Recovery instructions are incomplete in the tested double-failure cases.

GR-099, R-011 and R-038:
Both real-file line-ending variants round-tripped byte-exactly. Existing format protections remain. No new parser or save format is introduced.

D-019 and D-026:
Successful ordinary changes remain Git-backed and work against managed repository roots. No new live-server path was found. The failure and verification findings prevent a complete compliance result.

D-016 and GR-101:
No new production mod, item or map constants. Named fixtures occur in tests.

D-021:
No changed AI feature or approval delegation.

D-024 and D-030:
No screen restyle or layout change.

D-028, D-029 and D-031:
Review-only role maintained. No repository edits or publishing operations.

D-014:
The review remains inside its approved review-only exception.

GR-007:
C1 is authorised. C2 remains outside this review.

GR-050 and GR-051:
No existing passing test was removed or visibly weakened. The four real-file service test groups were made stricter. The surviving mutations are recorded in X-6.

GR-093 and GR-095:
The false verification and recovery statements are reasons to withhold a positive acceptance recommendation.

Scripted records check:

The script in Appendix D checked the IDs mentioned by the authorisation, prompt and report, plus the related charter and requirements IDs.

All six C1 findings appeared in the authorisation, prompt, report and findings log.

The plan lists all six.

DV-060 appears in the design register, report and owner actions. Its status is PROPOSED.

No newly invented owner approval was found.

The consistency exceptions are in X-9. The script is an ID-presence and approval-candidate check. The semantic comparison was performed by reading the relevant records. The script cannot prove the truth of every sentence in a register.

11. PARKED ITEMS AND PREVIOUS REVIEW MISSES

A-01 — Existing Economy stale-display risk.
Read-only review. The service still binds a new proposal to the file it reads. The old browser display can therefore differ from the proposal's before value. No C1 UI change addresses it. Owner-accepted risk remains. Browser reproduction outstanding.

P-01 — Switching file during send.
Recorded closed in parked-items.md. Existing send-lock browser tests are present. No affected UI diff. I could not repeat the delayed browser interaction here.

P-02 — Weak 7b tests.
Recorded closed. The later regression tests remain in the tree. C1 has separate surviving test weaknesses, X-6. I did not repeat the old browser mutations.

L-01 — Interim 0 to 999 limit.
API tested with zero, negative, decimal and both signed 32-bit boundary values. Zero was accepted and the invalid values were refused. No C1 limit change. The real game-engine maximum remains outside this review.

P-03 — Windows click-through.
Recorded closed on 11 December. I did not repeat the owner's Windows session.

F-160, F-161 and F-162:
The parked-items file retains these Economy matters for later work. No Economy screen source changed. No new browser reproduction was possible here.

Review-misses comparison:

M-01, M-02, M-06 to M-09, M-12 to M-18 and M-42:
Checked the relevant UI lifecycle paths by reading, plus API duplicate and invalid input runs. Browser interaction remains outstanding.

M-03, M-04, M-10, M-11 and M-15:
Checked report evidence, screenshot paths and diff statistics. No performance claim was accepted from an unmatched timing comparison.

M-05, M-19, M-20, M-24 to M-27 and M-30 to M-35:
Used real tracked file content in temporary test copies, both line endings, malformed input and actual Git locks. Windows and genuine external mod data remain unverified.

M-21 to M-23:
Tested combinations of failures and state, including second failures during recovery. These exposed X-2, X-4 and X-5.

M-28, M-29, M-34 and M-36 to M-39:
Reviewed Git isolation, guard settings, the removed skip conditions, the full decision register and the source of the test fixtures. The existing hostile-configuration tests ran as part of the full suite.

M-40 and M-41:
No new market pricing operation or hard-coded market assumption was introduced.

The new kinds of miss worth recording are a verification that checks the wrong reference, a recovery test that does not execute the displayed instructions, and an ancestry fallback that silently reports incorrect data.

The owner or designated reviewer should enter them. I did not edit the review-misses or findings logs.

12. SECOND PASS

I performed a separate fault-only second pass as the same reviewer, using the production diff, CLAUDE.md non-negotiables and charter provisions. No additional reviewer agent was started.

First-pass findings:
- Incomplete recovery after index and reset failures.
- Missing-tag status errors.
- Ignored tag deletion failures.
- Surviving verification and recovery mutations.
- Invalid target handling.
- Report and fixture-test details.

Additional second-pass findings:
- X-1, the gap between target verification and committing the index.
- X-5, claiming that a before tag exists when tag creation failed.

I then reproduced both additional findings using the separate service test in Appendix C.

The second pass also reinforced the distinction between verifying Git's ability to reproduce a blob and verifying that the selected rollback target was actually committed.

13. WINDOWS AND PERFORMANCE

The builder report contains eight windows-premortem observations. I used them as supplied and did not claim to have repeated the agent's work or a Windows CI job.

The most important additional risks from this review are:

- A second lock during recovery leaves different combinations of index, working tree and ledger state.
- A message that tells the owner to delete a snapshot can remove the convenient recovery reference before Studio is usable.
- Terminal commands copied from a message need testing with the actual Windows shell and project paths.
- The real Git index can change between verification and commit.
- Missing tags must produce either reliable reconstructed history or an explicit warning.

The implementation adds synchronous Git commands to readLedger. plan() invokes ancestry calculations again for HEAD and the target. These calls block the Node event loop during execution. Nested rollback chains increase the number of calls.

This is a credible performance risk already recorded for C2. I did not run a controlled before-and-after performance benchmark or infer Windows timings from the builder's estimates.

14. OWNER'S NUMBERED WINDOWS CHECK

Use a disposable Studio project copy for the failure experiments. Keep the actual server and project facts database out of the test.

1. Run the complete service tests three times on Windows. Record the counts and any failures involving main.lock, tag locks, EPERM or EBUSY.

2. Open Studio at the approved resolution. Make and approve two ordinary changes to the same item. Check History shows the first as replaced and the second in effect.

3. Restore the earlier point, apply a third change, then exercise a restore crossing the earlier rollback. Compare the History values, preview list and actual temporary files.

4. Repeat the failed-commit rollback experiment using the test harness. Check Git status, the ledger directory, rollback tags and the next apply.

5. After the recovery fixes, repeat the index-lock and post-commit reset-lock cases in X-2. Follow only the advice actually displayed. Confirm Studio works afterwards and the recovery point still exists until verification succeeds.

6. Repeat the temporary-directory apply failure. Check the complete message is readable, identifies every affected file, and can be followed in the named Windows shell. Test a project path containing spaces.

7. Test a renamed file plus another changed file. Check the old and new names appear with the correct restore actions.

8. Time opening History and requesting a preview with at least ten rollbacks. Check whether Studio remains responsive and whether Git console windows flash.

9. Exercise the History dialog with keyboard navigation, Back, Cancel, Forward, double activation and a stopped service. Check that the target shown is the target sent.

10. Confirm the final DV-060 wording only after the recovery behaviour and wording agree.

Claude's verification pass should also obtain the exact-head Ubuntu and Windows CI results and secret-scan result, run the browser suite and compare screenshots against the same-environment baseline.

15. APPENDIX A — MUTATION SCRIPT AND OUTPUT

Run in a temporary extraction of the reviewed packages, with the project's installed dependencies available. Never run the mutation script against the project working tree.

Full script:

from pathlib import Path
import subprocess as s
for i,(f,a,b,t) in enumerate([
('batch','verifyEdits(before, after, c.edits)','null','verify-edits-called'),
('batch','pa.eol !== pb.eol ||','','failure-guards'),
('batch','if (ledgerRel) await rm','if (false) await rm','failure-guards'),
('rollback','diff.code !== 0 || untracked','untracked','failure-guards'),
('rollback','if (s.ledgerRel) await rm','if (false) await rm','rollback-failure'),
('git','core.autocrlf=false\',','core.autocrlf=true\',','failure-guards'),
('rollback','restoreVerified: v.ok','restoreVerified: true','rollback'),
('ledger','new Set(at(last.targetCommit))','new Set<string>()','rollback-failure'),
('rollback','if (back.code !== 0)','if (false)','rollback'),
('batch','git restore --source=','broken --source=','rollback-failure')]):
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
6 0 ['      Tests  14 passed (14)']
7 1 ['      Tests  3 failed | 5 passed (8)']
8 0 ['      Tests  14 passed (14)']
9 0 ['      Tests  8 passed (8)']

16. APPENDIX B — FAILURE, ANCESTRY, FUZZ AND BYTE SCRIPT

This is a disposable Vitest diagnostic. Place it in packages/service/test/probe.test.ts in a temporary extraction. The project's makeRepo helper creates the temporary Git repositories.

Run:

node_modules/.bin/vitest run probe.test.ts --silent=false --reporter=verbose

Full script:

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
M  server-copy/mpmissions/empty.deerisle/db/types.xml
A  studio/ledger/R-0001.json
studio/R-0001-before
1

after index [ 'A  studio/ledger/R-0001.json', '', 1 ]
retry staged-changes

tag undefined stop [ '', 'studio/R-0001-before', 0 ]
after tag [ '', 'studio/R-0001-before', 0 ]

missing <nominal>30 40
missingB <nominal>40 30

soft restore-failed
M  server-copy/mpmissions/empty.deerisle/db/types.xml
studio/R-0001-before
1

after soft [ 'M  server-copy/mpmissions/empty.deerisle/db/types.xml', '', 1 ]
retry staged-changes

apply stop
retry Tags for B-0003 already exist (studio/B-0003-before).

partial true [ '', '', 0 ]

odd E2BIG Error
odd ERR_INVALID_ARG_VALUE TypeError
refusals 26 [ '', '', 0 ]

bytes 1 0 1 c0d02264d2413ff813dbfb8d86ae318ff9841f09070633360ae806dcafd81397 c0d02264d2413ff813dbfb8d86ae318ff9841f09070633360ae806dcafd81397

bytes 2 0 1 38182a0cdb635ebc54dee0e29aa64e6f620eb0d18e77a9a0c088e83f4e3b5c37 38182a0cdb635ebc54dee0e29aa64e6f620eb0d18e77a9a0c088e83f4e3b5c37

Test Files 1 passed
Tests 1 passed

The diagnostic logs the failure states intentionally. Its passing test count means that the diagnostic completed and its byte assertions passed. The logged discrepancies are the findings.

17. APPENDIX C — SECOND-PASS AND API SCRIPT

Disposable packages/service/test/second.test.ts.

Run:

node_modules/.bin/vitest run second.test.ts --silent=false --reporter=verbose

Full script:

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

Key output:

double [ 201, 409 ]
null 400 400 400 400
[object Obje 400 400 400 400
empty array 400 400 400 400
true 400 400 400 400
0 400 400 400 201
-1 400 400 400 400
1.5 400 400 400 400
2147483647 400 400 400 400
2147483648 400 400 400 400
spaces and newline 400 400 400 400
- 400 400 400 400
xxxxxxxxxxxx 500 500 400 400
NUL 500 500 400 400
dup 422

true server-copy/mpmissions/empty.deerisle/db/types.xml
unexpected

restore-failed true 0

Test Files 1 passed
Tests 1 passed

Again, this is a diagnostic that prints the observed results. The last two outputs demonstrate X-1 and X-5.

18. APPENDIX D — RECORDS SCRIPT

Run from the reviewed repository root, read only.

Full script:

import re,pathlib as p
files=['charter','design/design-register','records/requirements-register','records/milestone-plan','records/current-state','records/plan','records/findings-log','records/step-c1-authorisation','records/step-c1-prompt','reports/2026-12-16-step-c1','records/owner-actions']
d=[p.Path('docs/'+f+'.md').read_text() for f in files]
ids=set(re.findall(r'\b(?:[A-Z]{1,3}-\d+|M\d+|C\d+)\b',' '.join(d[7:10])))|set('R-007 R-008 R-009 R-010 D-019 D-026 GR-097 GR-098 GR-099'.split())
for i in sorted(ids):
 print(i,','.join(str(j) for j,x in enumerate(d) if re.search(r'\b'+i+r'\b',x)))
print('approval candidates',[(j,n) for j,x in enumerate(d) for n,l in enumerate(x.splitlines(),1) if re.search(r'\b(C1|DV-060)\b',l) and re.search('approved|authorised',l,re.I)])
for i in '168 169 170 175 180 181'.split():
 assert all('F-'+i in d[j] for j in [6,7,8,9])
assert 'AUTHORISED by the owner' in d[7] and 'PROPOSED' in next(l for l in d[1].splitlines() if l.startswith('| DV-060'))

Output:

B-0001 1,9
B-0002 1,9
C1 1,4,5,7,8,9,10
C2 5,9
C4 4,5,6,9,10
D-019 0,1,2,3,8
D-026 0,1,2,3,4,5,6,8
DV-060 1,9,10
F-168 1,4,5,6,7,8,9
F-169 1,5,6,7,8,9
F-170 1,5,6,7,8,9
F-171 5,6,9
F-173 5,6,9
F-175 1,5,6,7,8,9
F-180 5,6,7,8,9
F-181 5,6,7,8,9
GR-007 0,3,4,5,7,10
GR-097 0,2,6,8
GR-098 0,1,2,3,8
GR-099 0,2,6,8
M03 6,8,9
M04 6,8,9
M07 6,8,9
M09 6,8,9
M10 6,8,9
M11 6,8,9
R-0001 6,9
R-007 2
R-008 2
R-009 1,2
R-010 2
UTF-8 9
approval candidates [(1, 142), (1, 146), (4, 18), (4, 22), (7, 3), (8, 6), (10, 8), (10, 23)]

Assertions completed successfully.

The numeric columns refer to the files array in the script. B-0001, B-0002 and R-0001 are example ledger IDs. UTF-8 is a lexical match rather than a decision ID.

19. TIME AND ENVIRONMENT

Approximately six minutes of active container review and execution, plus the time to prepare this report.

The main obstacles were:

- The workspace parent was not the repository.
- Git fetch needed permission beyond the network sandbox.
- The target commit was initially missing.
- Sandboxed Node subprocesses could not spawn Git.
- A scratch probe overlapped an intermediate type-check test, so I separated the probe and repeated the full clean run.
- The environment cannot exercise the owner's Windows account, antivirus, real mod installation or CI evidence.
- Browser and screenshot testing are assigned to Claude by the review routine.

The final clean suite completed in 128.50 seconds. This is a run duration, not a performance comparison with the builder's machine.

20. WHAT I CHECKED

- Exact revision and merge base, using the fetched main review instructions.
- All 16 changed files, including source, tests, proposed wording, baseline, report and owner actions.
- C1 authorisation, six finding IDs, relevant charter provisions, decision register and register consistency.
- Independent TypeScript check, exit 0.
- Independent clean full suite, 2275 passed, zero failed, three skipped.
- Independent failing-first run, eight failures at fad7681.
- Ten source mutations, seven caught and three surviving.
- Missing repository fixtures in an incomplete scratch extraction.
- Real types-file edits and byte-exact LF and CRLF rollback hashes.
- Ordinary and combined failure paths, index locks, tag locks, failed reset and recovery instructions.
- Nested rollbacks, effective values and missing-tag histories.
- Rename plus edit preview regression.
- Fixed-seed target fuzzing, malformed HTTP bodies, duplicate and locked entries, nominal zero and duplicate apply.
- A separate fault-only second pass by the same reviewer.
- Git working and staged diffs clean after the review.

21. WHAT I COULD NOT CHECK

- Exact-head Ubuntu CI, Windows CI or secret-scan results. No CI result was relied on.
- Browser suite execution and the reported 58 browser tests.
- Same-environment browser screenshot comparison, keyboard behaviour, complete navigation history and visible error-message layout.
- The owner's Windows click-through, real Windows locks, antivirus and sync-tool interference.
- Real installed mod files or the live server. Neither was accessed.
- A controlled performance comparison or large-history Windows timing.
- Every historical parked browser interaction by hand.
- Every individual mutation subvariant from the builder's replacement harness.
- An exhaustive random malformed-file campaign or independent operating-system file-access trace.
- The builder's historical safety actions beyond the available repository evidence.

FINAL RECOMMENDATION

Fix X-1, X-2 and X-3 before merge. Include X-4, X-5 and X-6 in the same failure-path correction if the owner authorises it.

The original defects are reproducibly improved, but the remaining failures affect the truth of History, the integrity of rollback verification and the owner's ability to recover. Those are central acceptance conditions for C1.