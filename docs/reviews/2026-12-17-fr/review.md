# FR: full independent Codex review of main (17 Dec 2026)

Reviewed commit `dad7f39d341cc9e2dddc5e6db3a4cb92211ccef0` (main). Run by Codex, pasted by the owner in four parts and saved here unchanged (headings only added). The Claude verification of the findings is in `verification.md` in this folder.

---

## PART 1 of 4: FR INDEPENDENT REVIEW

**VERDICT: BLOCKERS REMAIN**

Commit dad7f39d341cc9e2dddc5e6db3a4cb92211ccef0. Branch main. Step FR. Tier DEEP. Review only.

I recommend withholding acceptance of the affected write and recovery work until the blockers have been corrected and independently retested.

I reproduced cases where Studio loses work made after its initial checks, including work in a file that the owner did not ask it to change. I also reproduced a restore that undoes a batch outside the confirmation the owner saw.

The existing tests passed in several substantial areas. The additional fault tests exposed gaps in what those tests establish.

This is a partial DEEP review. I completed independent executable checks across core, service, UI and hooks, with particular attention to the requested recovery paths. I did not complete every check required for an exhaustive whole-codebase sign-off. Part 4 identifies those limits.

### FINDINGS LIST

- X-1 BLOCKER: Apply can overwrite an owner's newer edit to a later file in the batch.
- X-2 BLOCKER: Failed apply cleanup can erase an owner's edit made during the write.
- X-3 BLOCKER: Failed rollback cleanup can erase an edit to an unrelated managed file.
- X-4 BLOCKER: Failed apply cleanup resets unrelated staged work, including a version that exists only in Git's staging area.
- X-5 BLOCKER: Restore can undo additional batches that were absent from the owner's preview.
- X-6 BLOCKER: A canceled restore preview can enable confirmation for a different batch.
- X-7 BLOCKER: Apply and ledger writers can overwrite or remove files they do not own at their temporary filenames.
- X-8 BLOCKER: An error recording applied proposals can return "Nothing was changed" after a successful Git commit.
- X-9 SHOULD FIX: Fix this for me can delete a temporary file that appeared after confirmation and was absent from the preview.
- X-10 SHOULD FIX: The fallback Fix this for me alert displays terminal commands when the failure list cannot be loaded.
- X-11 SHOULD FIX: The click-through command can announce success and exit successfully despite an unsuccessful or incomplete browser run.
- X-12 SHOULD FIX: The browser journey's byte-for-byte assertion compares decoded text and cannot prove byte equality.
- X-13 SHOULD FIX: Editing one position coordinate can be blocked by an untouched existing coordinate outside the new limits.
- X-14 NOTE: The previously acknowledged R1 staged-only edit race remains reproducible.
- X-15 NOTE: The design register headings and several handover statements still describe approved design changes as awaiting approval.
- X-16 NOTE: The automatic records check passes without detecting those approval-state inconsistencies.
- X-17 NOTE: The full independent verification of the protected real data, Windows behaviour and browser suite remains outstanding.

All findings are detailed in Parts 2 and 3. Reproduction scripts and evidence are in Part 4.

### REVISION CHECK

The original checkout was 5d16d3963e1ca665b18befaacc1ee37368da5ff4. The requested object was missing. I fetched origin main once with the required sandbox permission. The fetch advanced origin/main from e56d973 to dad7f39. I read AGENTS.md and checked the review instructions on the fetched main before detaching.

```
git checkout --detach dad7f39d341cc9e2dddc5e6db3a4cb92211ccef0
git rev-parse HEAD            -> dad7f39d341cc9e2dddc5e6db3a4cb92211ccef0
git merge-base origin/main HEAD -> dad7f39d341cc9e2dddc5e6db3a4cb92211ccef0
git diff --name-only origin/main..HEAD -> no output
```

The target is main itself. The ordinary PR diff is therefore empty. FR explicitly covers the whole codebase, including the existing write, recovery, parsing, UI and tooling paths, which warrant DEEP.

### ACCEPTANCE CHECKLIST

The initial criteria were taken from the charter, CLAUDE.md, review routine, current-state record, approved design changes and R1 authorisation.

Met: correct revision and detached review checkout; no project commit, push, branch creation or PR; no live-server operation or facts rebuild; no review changes retained in the project; TypeScript check on the requested revision; synthetic byte edits preserve untouched bytes in the exercised cases; synthetic LF and CRLF rollback restores the original Git blob hashes in the independent round trip; nominal zero and upward rounding are handled in the exercised core rules; C4 boundary and malformed-request tests in the selected service suite; Economy latest-preview failure disables Send in the exercised tests; History Unavailable label and multi-line alert tests; existing R1 service and component tests exercised; existing synthetic C1b, C1c, C1d, C2 and C2b regression selections exercised; five independent mutations caught; fixed-seed byte-edit fuzzing; scripted records check executed; separate same-reviewer fault-only pass, subject to the empty-diff limitation.

Not met:
- GR-096 exact approval of every write during concurrent changes.
- GR-042, GR-098 and GR-099 preservation of the owner's work during failure cleanup.
- GR-093 accurate reporting after a completed write followed by a database failure.
- DV-061 reliable correspondence between the restore preview and confirmation.
- DV-066 plain failure messages in the fallback state.
- DV-067 only the confirmed cleanup set is acted on.
- PW reliably distinguishing complete success from an incomplete run.
- Consistent approval wording across all checked records.

Not checked: real-file maximums against the new caps; complete real-file round trips and every real parser fixture; full browser click-through and screenshot comparison; Windows locks, antivirus, junctions and the owner's PC checks; CI results for this exact commit; every decision, requirement, design row and historical claim individually against every implementation path; every manual parked-item reproduction and every input family required by the full routine.

The charter remains controlling. The owner decides acceptance.

END OF PART 1 of 4

---

## PART 2 of 4: BLOCKER DETAILS

### X-1: BLOCKER. Apply can overwrite a newer edit to a later file.
Rules: GR-096, GR-098, GR-099, D-019. Location: packages/service/src/batch/batch.ts lines 105-117 and 136-143.

The batch reads and checks all proposed files, prepares their replacement bytes in memory, then writes them in sequence. The stale-file check occurs during preparation. A later file can change after that check and before its turn to be written.

Reproduction (ran): create the synthetic Types and Market repository; prepare a Types change and a Market price change together; in the afterWrite hook for Types, replace the Market file with the text "owner"; let the batch finish.
Expected: the batch refuses to replace the newer Market file and preserves the owner's bytes.
Actual: the batch succeeded. The Market file contained Studio's prepared JSON. The owner's intervening edit was gone. Independent test "later file" failed its preservation assertion. The before snapshot cannot recover this edit. It was created after the snapshot.
Recommendation: recheck each destination against the exact expected state immediately before replacing it. Preserve a conflicting version and stop safely if it changes. Cover multi-file batches explicitly.

### X-2: BLOCKER. Failed apply cleanup erases an intervening owner edit.
Rules: GR-042, GR-096, GR-098, GR-099. Location: packages/service/src/batch/batch.ts lines 139-143 and 175-185.

The cleanup writes the original in-memory bytes back to every completed destination. It does not first establish that the destination still holds the run's bytes.

Reproduction (ran): apply the synthetic AlphaItem change; immediately after Studio's write, put "owner" into the same file; raise an error to start cleanup.
Expected: preserve "owner" and report a conflict. Actual: the original XML was restored over "owner". Independent test "apply cleanup" failed.
This happens before R1's guarded repair is used. The later Fix this for me protections cannot recover a version already destroyed by the automatic cleanup.
Recommendation: give automatic cleanup the same ownership protections as the manual repair path. A completed write is insufficient evidence that the current bytes still belong to Studio.

### X-3: BLOCKER. Failed rollback cleanup erases an unrelated managed file.
Rules: GR-042, GR-096, GR-098, GR-099, D-019. Location: packages/service/src/batch/rollback.ts lines 105-109 and 214-230.

The failed rollback restores the entire managed roots from its starting commit. That includes files outside the change that the owner selected.

Reproduction (ran): apply a Types-only batch; start restoring to before that batch; in afterRestore, edit the separate Market file to "owner"; raise an error.
Expected: the Market edit remains. Actual: the Market file was replaced with its original JSON. Independent test "rollback cleanup" failed. The initial clean-tree check does not protect work created after that check.
Recommendation: record exactly which files rollback expects to change, their previous bytes and their intended replacement bytes. Restrict recovery to those files and refuse to overwrite any intervening work.

### X-4: BLOCKER. Failed apply cleanup discards unrelated staged work.
Rules: GR-042, GR-096, GR-098. Location: packages/service/src/batch/batch.ts lines 90-93 and 179-182. Related: packages/service/src/batch/rollback.ts line 227.

The cleanup uses a repository-wide mixed reset. It resets unrelated Git index entries.

Reproduction (ran): start the synthetic Types change; in afterWrite, write "owner" into README.md; stage README.md; put its original "readme" text back on disk without changing the staged version; raise an error.
Expected: git show :README.md still returns "owner". Actual: it returned "readme\n". Independent test "other staged" failed. The staged version was the only visible copy of the owner's edit. Restoring the working file alone cannot recover it.
The existing C2 tests cover important staging cases, including preventing another program's file from entering the batch commit. They do not establish preservation of this staged-only version on automatic failure cleanup.
Recommendation: restore only index entries owned by the failed operation, conditional on their current values. Avoid a repository-wide reset in this cleanup.

### X-5: BLOCKER. Restore can undo an additional batch absent from the preview.
Rules: GR-096, D-019, DV-061. Locations: packages/service/src/api/service.ts lines 305-316; packages/service/src/batch/rollback.ts lines 35-80 and 87-109; packages/ui/src/history/HistoryScreen.tsx lines 58-68.

The preview returns the proposed rollback details. The subsequent write accepts only the target. It computes a new plan against the repository as it now exists.

Reproduction (ran): apply a Types-only batch B-0001; preview restoring to studio/B-0001-before; confirm that the preview lists only Types; before confirming, apply a Market-only batch B-0002; submit the original restore target.
Expected: refuse the old confirmation and show the new list. Actual: the rollback succeeded and restored Market as well. That file was absent from the preview originally confirmed. The independent test "stale restore" observed different Market bytes after rollback.
This is reproducible without a simultaneous write. The second operation can finish between the preview and confirmation, for example through another open Studio tab.
Recommendation: bind confirmation to the exact previewed state, including the starting commit, resolved target commit, affected paths and batches. Refuse a changed plan before any write.

### X-6: BLOCKER. A canceled preview can enable Restore for a different batch.
Rules: GR-096, DV-061, F-174. Location: packages/ui/src/history/HistoryScreen.tsx lines 55-72 and 191-211.

The preview promise updates whichever dialog exists when its answer returns. The handler checks whether a dialog exists, without checking that it is the dialog which made that request.

Reproduction (ran in jsdom): select B-0002 and open Review restore; delay its preview answer; cancel the dialog; select B-0001 and open a new restore dialog; leave the B-0001 preview unanswered; return the old B-0002 preview containing OLD_FILE.
Expected: the B-0001 dialog remains loading with Restore disabled. Actual: OLD_FILE appeared in the new dialog. Restore now was enabled. The independent test "late preview" expected disabled=true and received false.
The confirmation handler uses the new dialog's target. The owner can therefore see one batch's proposed file changes and execute another batch's rollback.
Recommendation: give each dialog request an identity. Invalidate it on cancellation and check it on both successful and failed responses. Combine this with the service-side protection in X-5.

### X-7: BLOCKER. Temporary-file handling can destroy files Studio does not own.
Rules: GR-042, GR-096, GR-099. Locations: packages/service/src/batch/batch.ts lines 66-74; packages/service/src/batch/ledger.ts lines 183-190.

The ordinary atomic writer uses a predictable .studio-tmp name and a write that can truncate an existing file. The ledger writer similarly uses the final filename plus .tmp.

Reproduction A (ran): begin the Types change; after the write, create its .studio-tmp file containing "owner"; raise an error. Actual: the cleanup reused that name and the owner's file disappeared. Independent test "temp" expected the file to exist and received false.
Reproduction B (ran): create studio/ledger/B-0001.json.tmp containing "owner" in the synthetic repository; apply B-0001. Actual: the owner's temporary file disappeared. Independent test "ledger temp" expected true and received false.
R1 already contains stronger exclusive-creation handling for its own repair writer. The normal batch and ledger paths do not provide equivalent protection.
Recommendation: create fresh temporary files exclusively. Remove only files whose creation belongs to the current operation. Preserve and report existing files.

### X-8: BLOCKER. Studio reports no change after a successful Git write.
Rules: GR-093, GR-097, D-019. Locations: packages/service/src/api/service.ts lines 278-282 and 400-409; packages/service/src/api/store.ts lines 55-65.

The service commits the batch first and then marks the proposals applied in SQLite. A failure in that second operation reaches the generic internal-error response.

Reproduction (ran through the HTTP service): create and approve a synthetic Ratio nominal proposal; make Store.markApplied throw a database error; POST the batch; check the Git snapshot tags and error message.
Actual: the B-0001-after tag existed. The HTTP error nevertheless said "Nothing was changed by this request unless it says otherwise." Independent test "mark fails" failed its truthfulness assertion.
The proposal database transaction correctly protects its own updates. It does not undo the already completed Git commit.
Recommendation: expose a distinct committed-but-recording-failed result with the batch identity and recovery instructions. Reconcile proposal state with the committed ledger and cover interrupted restarts.

END OF PART 2 of 4

---

## PART 3 of 4: OTHER FINDINGS AND CLAIMS

### X-9: SHOULD FIX. Fix this for me can delete an unpreviewed temporary file.
Rules: DV-067, GR-096. Location: packages/service/src/batch/fix.ts lines 117-126, 143 and 182-187.

Reproduction (ran): produce a genuine synthetic failed batch; clear its blocking temporary directory; preview the repair and confirm its cleanup list is empty; after the initial confirmation check, create the temporary filename using bytes equal to the failed run's file; complete the repair.
Expected: the new file is preserved or a new confirmation is required. Actual: the file disappeared. Independent test "late cleanup" received false for its existence check.
Matching content establishes what a file contains. It does not establish that this run created it or that the owner confirmed its deletion. Restrict cleanup to confirmed entries and check their identity again immediately before removal.

### X-10: SHOULD FIX. The fallback repair alert shows terminal commands.
Rules: DV-066, DV-060. Locations: packages/ui/src/proposals/ProposalsScreen.tsx line 17; packages/ui/src/history/HistoryScreen.tsx line 72; packages/ui/src/shell/FixThisForMe.tsx lines 38-57; packages/service/src/api/service.ts lines 403-406.

Reproduction (ran in jsdom): use the existing R1 stateful test fixture. Fail the Apply request with its fixId and full recovery message. Make listFailures fail. Actual: the fallback alert contained "Then in a terminal run: git restore ..." alongside the repair button.
The existing X-24 regression test verifies that the button and warning survive. It does not check that the fallback wording excludes commands. Return a separate plain message with the failure identity and use it in the fallback alert.

### X-11: SHOULD FIX. The browser runner can declare an incomplete run successful.
Rules: GR-093, review-routine evidence requirements, PW. Location: scripts/clickthrough.mjs lines 20-40; packages/ui/browser/economy.browser.test.ts line 31.

The wrapper collects the child process result but does not use its status to determine success. Its final decision uses only report.numFailedTests.

Reproduction (ran the actual reporting section with a synthetic Vitest result): child status 1; report success false; one failed suite; zero passed tests; zero failed assertions; one pending test. Actual output:
```
 ok   screen: 0 passed, 1 skipped
ALL CHECKS PASSED: 0 passed, 0 failed, 1 skipped.
exit=0
```
A setup or collection failure can occur outside an individual assertion. Browser files also have conditional skips. Require a successful child exit, a successful report, no failed suites and explicit accounting for expected coverage. Report incomplete coverage plainly.

### X-12: SHOULD FIX. The journey test does not prove byte equality.
Rules: GR-099, D-019, PW. Location: packages/ui/browser/journey.browser.test.ts lines 17-18 and 45-72. Read only.

The helper decodes file bytes with TextDecoder before retaining and comparing the original. A default UTF-8 decoder can remove a leading BOM. Different byte sequences can therefore produce equal decoded text. Reproduction: compare new TextDecoder().decode(Uint8Array.of(239,187,191,65)) with the decoding of Uint8Array.of(65). Both produce "A". The test's content assertions are useful. Its byte-for-byte claim needs a separate comparison of the original and restored byte arrays or hashes.

### X-13: SHOULD FIX. An untouched coordinate can prevent an otherwise valid edit.
Rules: DV-065 and review routine item 22. Location: packages/ui/src/traders/model.ts lines 129-142; packages/service/src/api/proposals.ts lines 34-42, 220 and 245. Read only.

When one coordinate changes, the UI sends the complete position. The service validates all three coordinates against the new caps. Example: existing position [100,1001,100]; change only x to 101; the request contains [101,1001,100]; the unchanged y fails the 1000 limit. The same concern applies to existing x or z values outside the new bounds. The synthetic boundary tests establish that new out-of-range values are refused. They do not establish that an untouched existing coordinate never blocks another edit. Whether any current real file contains such a position remains unverified.

### X-14: NOTE. The acknowledged staged-only race in R1 remains reproducible.
Rules: DV-067 and current-state.md's recorded owner disposition. Location: packages/service/src/batch/fix.ts lines 158-178.

Reproduction (ran): during beforeWrite, save the current working bytes, write "owner", stage that version and restore the previous working bytes. The repair sees the expected working-copy content and performs its path reset. Actual: git show for the staged file returned the snapshot XML instead of "owner". The current-state record specifically says the owner retained this narrow timing case as a note. I have preserved that disposition. X-4 is a separate automatic-cleanup case affecting unrelated paths.

### X-15: NOTE. Approval status wording is inconsistent.
Rules: GR-024, charter section N. Locations: docs/design/design-register.md, C3+C4 and R1 headings; docs/records/current-state.md lines 24-25; docs/records/step-r1-authorisation.md; docs/reports/2026-12-17-step-r1.md. Read only.

The design rows DV-061 through DV-067 and current-state record the approvals. The section headings still say awaiting the owner. The authorisation and historical report also retain proposed wording. The governing owner approval is clear. Historical reports can retain their original wording if their historical status is clear. The current register headings should agree with the rows.

### X-16: NOTE. The records check does not detect X-15.
Rules: review routine item 26 and charter section N. Ran node scripts/checks/records.mjs. Output: `records check: ok`. The automatic check is useful for numbering and approval conventions. It does not prove semantic agreement between headings, decisions and handover statements.

### X-17: NOTE. Required independent evidence remains outstanding.
Rules: GR-093, GR-095 and DEEP routine items 3, 12-14, 17, 22 and 29. The review restrictions and environment prevented the complete real-data, browser and Windows verification. The owner should retain these as outstanding acceptance checks.

### CLAIMS TABLE

| Claim | Independent evidence | Result |
|---|---|---|
| C3+C4 malformed object bodies and bad URL escapes | c4-validation tests | Passed selected suite |
| C3+C4 range errors have distinct handling | c4-validation tests | Passed |
| C3+C4 sell, buy, radius and position limits | Boundary tests and proposals.ts | Passed synthetic boundaries, X-13 remains |
| C3+C4 latest failed preview prevents Send | f157-f158 tests and mutation | Passed |
| C3+C4 shared restore modal keeps the correct selection | History tests and delayed-answer reproduction | Incomplete, X-6 |
| C3+C4 Unavailable status | f213 tests and mutation | Passed |
| C3+C4 error line breaks | f213 tests and CSS mutation | Passed |
| C3+C4 historical 2403-pass and browser totals | Historical report | Unverified independently |
| PW builds and invokes the browser configuration | package.json and clickthrough.mjs | Read only |
| PW journey covers the edit, approval and restore flow | journey.browser.test.ts | Read only |
| PW byte-for-byte proof | TextDecoder comparison | Incomplete, X-12 |
| PW reliable final pass result | Reporting-section reproduction | Failed, X-11 |
| PW historical 62 browser passes | Historical report | Unverified |
| R1 records failures by unique identity | Existing service tests | Passed selection |
| R1 recovery persists across restart | Existing HTTP restart test | Passed selection |
| R1 refuses stale confirmations and changed files | Existing R1 tests | Passed covered cases |
| R1 protects staged edits during repair | Existing tests and staged-only probe | Limited, X-14 |
| R1 removes only confirmed leftovers | Independent late-cleanup probe | Failed, X-9 |
| R1 plain failure alert | Existing UI tests and failed-list probe | Failed fallback, X-10 |
| R1 confirmation names snapshot and file list | Component tests and code | Passed exercised states |
| R1 conditional tag deletion | Existing service regression tests | Passed exercised cases |
| R1 historical full-suite and Chromium totals | Report | Unverified independently |
| C1-C2b cleanup protects owner work | Existing regression tests and independent probes | Failed, X-1 to X-4 and X-7 |
| C2b proposal updates are transactional | Store code and existing tests | Database transaction covered, X-8 remains |
| D-019 ordinary synthetic rollback | Independent hash comparison | Passed |
| GR-099 byte-range editing | Existing core tests and 10000 seeded trials | Passed exercised cases |
| P2 automatic records check | Direct execution | Passed limited check, X-16 |
| Guard and Git-rule hooks | Selected existing hook suites | Passed exercised cases |

### DECISIONS AND PARKED ITEMS

D-001 to D-031 were checked at register level. The automated numbering check found 31 distinct entries. I concentrated behavioural checks on D-016, D-019, D-020, D-024, D-026, D-028, D-029, D-030 and D-031. D-026 supersedes the original live-server write arrangement in D-017. I used the working-copy interpretation throughout.

No hard-coded Deer Isle, Chernarus, AlphaItem or Steam installation match appeared in the production-source search I ran. This limited search does not prove the absence of every hard-coded assumption.

P-01 and P-02 are recorded closed. The send-lock tests exercise the file switch, in-progress edit lock, duplicate send and pending-preview protections. A-01 remains an accepted stale-screen risk. L-01 remains the interim nominal/min limit. P-03 requires the owner's Windows check. I did not reopen the owner's choice to confirm R1 by file list and snapshot name under DV-067.

END OF PART 3 of 4

---

## PART 4 of 4: EXECUTABLE EVIDENCE AND LIMITATIONS

### TEST ENVIRONMENT
Node v24.22.3. Vitest 5.1.2. Linux cloud container. I used an isolated scratch export of the selected source, scripts and records, without exporting the project server-copy or facts database.

The ordinary global setup hashes the protected files. I replaced its guard invocation only in the scratch test copy with a no-op while retaining the temporary Git configuration provider. This means these results do not establish a successful full P2 guarded run. The first isolated attempt lacked the Git provider. After restoring that provider, the sandbox initially refused Git subprocesses with EPERM. I reran the affected selections with the required permission. Those environment failures are excluded from the product findings.

The independent tests use the project's existing synthetic temporary repositories. All code mutations were in scratch.

### COMMANDS AND KEY OUTPUTS
- npm run typecheck: passed on the requested project revision.
- node scripts/checks/records.mjs: `records check: ok`.
- Selected UI, core edit and exact tests ran in the isolated copy. The first mixed run after restoring the provider reported 375 passed and 109 failed. Its failures were in the service files affected by the Git restriction. The subsequent permitted service runs supersede that result.
- Selected service run covering R1, C4, batch, rollback, rollback-failure, after-tag and failure-guards, plus the first five independent probes: Test Files 1 failed | 8 passed; Tests 5 failed | 129 passed. All five failures were the independent probes.
- Selected C1b, C1c, C1d, C2 and C2b run plus independent service and UI probes: Tests 9 failed | 91 passed. The nine failures were the additional preservation and stale-preview assertions.
- Selected hook, Git-rule, reminder and preflight suites plus independent service probes: Tests 10 failed | 505 passed. The ten failures were the independent service probes. The additional hash round trip passed.
- Core selection excluding real-file and golden test filenames: Test Files 20 passed; Tests 283 passed | 2 skipped.
- Separate fallback UI probe: failed because the alert contained "git restore".

These selections overlap. Their totals must not be added into a claimed full-suite count.

### MUTATION TABLE
Each change was applied separately in scratch, its test selection run, then the original file restored.
1. core/src/edit.ts: disable the overlap check. Caught by "rejects overlapping and out-of-range edits". 1 failed, 5 passed.
2. core/src/edit.ts: return the original unsorted edit list. Caught by "accepts edits in any order". 1 failed, 5 passed.
3. ui/src/history/model.ts: replace Unavailable with Failed. Caught by "statusView gives it its own label and a warning tone". 1 failed, 1 passed.
4. ui/src/styles.css: replace pre-line with normal. Caught by the multi-line alert test. 1 failed, 1 passed.
5. ui/src/economy/EconomyScreen.tsx: remove the failed-preview condition from canSend. Caught by both latest-preview failure tests. 2 failed, 16 passed.

Five caught, zero survivors in these five mutations. The new fault probes show additional missing test cases despite this mutation result. Project `git diff --exit-code` and `git diff --cached --exit-code`: no output.

### APPENDIX A: REPRODUCIBLE SERVICE PROBES
In the isolated copy, create packages/service/test/fr.test.ts by copying the setup prefix of the existing test up to, but excluding, its first describe block:

`sed '/^describe(/,$d' packages/service/test/r1-fix.test.ts > packages/service/test/fr.test.ts`

Append the following test body. The project helpers in that prefix supply the temporary repository, failure simulation, cleanup and HTTP rig.

```ts
import {previewRollback} from '../src/index'
import {Store} from '../src/api/store'

it('apply cleanup',async()=>{
 const r=fresh()
 await caught(apply(r,[typesChange(r,'AlphaItem',30,20)],{
  afterWrite:p=>{r.write(p,'owner');throw Error()}
 }))
 expect(Buffer.from(r.read(TYPES_PATH)).toString()).toBe('owner')
})

it('rollback cleanup',async()=>{
 const r=fresh()
 await apply(r,[typesChange(r,'AlphaItem',30,20)])
 await caught(rollback(r,'studio/B-0001-before',{
  afterRestore:()=>{r.write(MARKET_PATH,'owner');throw Error()}
 }))
 expect(Buffer.from(r.read(MARKET_PATH)).toString()).toBe('owner')
})

it('index only',async()=>{
 const r=fresh(),{rec}=await stuckBatch(r),p=TYPES_PATH
 await fixFromSnapshot({...opts(r),testHooks:{beforeWrite:()=>{
  const old=r.read(p)
  r.write(p,'owner')
  r.git('add',p)
  r.write(p,old)
 }}},rec,(await preview(r,rec)).token)
 expect(r.git('show',':'+p)).toBe('owner')
})

it('later file',async()=>{
 const r=fresh()
 await apply(r,[
  typesChange(r,'AlphaItem',30,20),priceChange(r,'fal',45)
 ],{afterWrite:p=>{
  if(p===TYPES_PATH)r.write(MARKET_PATH,'owner')
 }})
 expect(Buffer.from(r.read(MARKET_PATH)).toString()).toBe('owner')
})

it('temp',async()=>{
 const r=fresh(),p=tmpOf(TYPES_PATH)
 await apply(r,[typesChange(r,'AlphaItem',30,20)],{
  afterWrite:()=>{r.write(p,'owner');throw Error()}
 }).catch(()=>{})
 expect(r.exists(p)).toBe(true)
})

it('stale restore',async()=>{
 const r=fresh(),target='studio/B-0001-before'
 await apply(r,[typesChange(r,'AlphaItem',30,20)])
 const view=await previewRollback({...opts(r),target})
 expect(view.files.map(f=>f.path)).toEqual([TYPES_PATH])
 await apply(r,[priceChange(r,'fal',45)])
 const before=r.read(MARKET_PATH)
 await rollback(r,target)
 expect(r.read(MARKET_PATH)).toEqual(before)
})

it('other staged',async()=>{
 const r=fresh()
 await caught(apply(r,[typesChange(r,'AlphaItem',30,20)],{
  afterWrite:()=>{
   r.write('README.md','owner')
   r.git('add','README.md')
   r.write('README.md','readme\n')
   throw Error()
  }
 }))
 expect(r.git('show',':README.md')).toBe('owner')
})

it('ledger temp',async()=>{
 const r=fresh(),p='studio/ledger/B-0001.json.tmp'
 r.write(p,'owner')
 await apply(r,[typesChange(r,'AlphaItem',30,20)])
 expect(r.exists(p)).toBe(true)
})

it('hash',async()=>{
 const r=fresh()
 const hash=()=>[TYPES_PATH,MARKET_PATH].map(p=>r.git('hash-object',p))
 const a=hash()
 await apply(r,[
  typesChange(r,'AlphaItem',30,20),priceChange(r,'fal',45)
 ])
 expect(hash()).not.toEqual(a)
 await rollback(r,'studio/B-0001-before')
 expect(hash()).toEqual(a)
})

it('mark fails',async()=>{
 const g=await makeRig()
 rigs.push(g)
 const p=(await g.post('/api/proposals',{
  kind:'types',file:API_TYPES,name:'Ratio',nominal:30
 })).body.id
 await g.post('/api/proposals/'+p+'/approve',{})
 vi.spyOn(Store.prototype,'markApplied')
  .mockImplementationOnce(()=>{throw Error('db')})
 const res=await g.post('/api/batches',{proposalIds:[p]})
 expect(g.repo.git('tag','--list')).toContain('B-0001-after')
 expect(res.body.error.message).not.toContain('Nothing was changed')
})

it('late cleanup',async()=>{
 const r=fresh(),{rec}=await stuckBatch(r),p=tmpOf(TYPES_PATH)
 unlock(r,p)
 const v=await preview(r,rec)
 expect(v.cleanup).toEqual([])
 await fixFromSnapshot({...opts(r),testHooks:{
  afterReset:()=>r.write(p,r.read(TYPES_PATH))
 }},rec,v.token)
 expect(r.exists(p)).toBe(true)
})
```

Run: `node_modules/.bin/vitest run fr.test.ts`. Result: 10 preservation or reporting assertions failed. The hash round trip passed.

### APPENDIX B: UI PROBES
Create the delayed-preview probe using the first 11 lines of packages/ui/test/history-screen.test.tsx, then append:

```tsx
it('late preview',async()=>{
 let resolve:any
 show(fakeApi({
  previewRollback:async()=>new Promise(r=>resolve=r)
 }))
 async function open(id:string){
  fireEvent.click(await screen.findByTestId('batch-'+id))
  const b=await screen.findByRole('button',{name:/Review restore/})
  await waitFor(()=>expect((b as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(b)
  return screen.findByRole('dialog')
 }
 const a=await open('B-0002'),old=resolve
 fireEvent.click(within(a).getByText('Cancel'))
 const b=await open('B-0001')
 old(preview({files:[{path:'OLD_FILE',change:'modified'}]}))
 await screen.findByText(/OLD_FILE/)
 expect((within(b).getByText('Restore now') as HTMLButtonElement)
  .disabled).toBe(true)
})
```
Result: expected true, received false.

For the command fallback, take the first 30 lines of packages/ui/test/r1-fix.test.tsx and append:

```tsx
it('fallback',async()=>{
 const {api}=stateful({
  listFailures:async()=>{throw Error('down')}
 })
 render(<ProposalsScreen api={api}/>)
 await approve()
 expect((await screen.findByTestId('failure-uid-1'))
  .textContent).not.toContain('git restore')
})
```
Result: the alert contained the terminal command.

### APPENDIX C: FIXED-SEED FUZZ SCRIPT
Run from the scratch directory with the import adjusted to its core source.

```ts
import {applyEdits,verifyEdits} from './packages/core/src/edit.ts'
import assert from 'node:assert/strict'
let s=170126
const n=m=>(s=(Math.imul(s,1664525)+1013904223)>>>0)%m
for(let i=0;i<10000;i++){
 const a=Buffer.from(Array.from({length:n(256)},()=>n(256)))
 const start=n(a.length+1),end=start+n(a.length-start+1)
 const replacement=Buffer.alloc(n(32),n(256))
 const e=[{start,end,replacement}]
 const b=applyEdits(a,e)
 assert.deepEqual(Buffer.from(b),
  Buffer.concat([a.subarray(0,start),replacement,a.subarray(end)]))
 assert.equal(verifyEdits(a,b,e),null)
}
console.log('10000 ok')
```
Output: `10000 ok`.

### APPENDIX D: RECORDS SCRIPT
```python
import re,pathlib
for path,prefix in [
 ('docs/charter.md','D'),
 ('docs/design/design-register.md','DV'),
 ('docs/records/requirements-register.md','R'),
 ('docs/records/parked-items.md','[AP]'),
 ('docs/records/findings-log.md','F')]:
 ids=re.findall(r'^\| ('+prefix+r'-\d+) \|',
  pathlib.Path(path).read_text(),re.M)
 print(prefix,len(ids),len(set(ids)),ids[-2:])
```
Output: D 31 31 ['D-030','D-031']; DV 64 64 ['DV-066','DV-067']; R 39 39 ['R-038','R-039']; [AP] 4 4 ['P-02','P-03']; F 194 194 ['F-238','F-239']. This checks matched table rows and uniqueness. It does not establish that every historical approval and cross-reference agrees.

### APPENDIX E: PW REPORTING REPRODUCTION
Use the reporting tail of scripts/clickthrough.mjs with this input instead of starting the browser.

```js
const shots='scratch'
const run={status:1}
const report={
 success:false,numFailedTestSuites:1,
 numPassedTests:0,numFailedTests:0,numPendingTests:1,
 testResults:[{name:'screen',assertionResults:[{status:'pending'}]}]
}
```
Append the original script from its "const files =" line onward and run with Node. Observed ALL CHECKS PASSED and exit code 0.

### LIFECYCLE SUMMARY
- Economy: Send locks, file switch, duplicate click, pending and failed preview, leave prompts and navigation exercised through component tests. Actual browser closure unverified.
- Traders: component selection exercised. Position validation concern X-13. Full manual navigation and real existing maximums unverified.
- Proposals: approval, failure, repair button and retry components exercised. Database failure X-8 and fallback X-10 remain.
- History: selection, confirmation and error components exercised. Cancellation and stale confirmation failed X-5 and X-6.
- Repair: stored failure restart, conflicts and retry exercised. Late cleanup and staged-only timing issues remain.

### OWNER WINDOWS CHECK AFTER THE BLOCKERS ARE FIXED
1. Use an approved disposable working copy and the ordinary Economy-to-Proposals-to-History journey. Verify the intended file changes and exact restoration.
2. Cancel a loading restore and select another batch. Confirm the earlier answer cannot enable the second dialog.
3. Preview a restore, complete another batch in a separate tab, then confirm the older preview. Require a fresh confirmation.
4. Use the agreed R1 failed-run fixture. Check the failure list after restart, the plain message, conflict refusal, partial retry and final working-copy state.
5. Confirm that a browser setup failure or unavailable required fixture cannot produce an all-passed result.

### WHAT I CHECKED
Exact requested commit, main instructions and clean project diffs. TypeScript, selected core, service, UI and hook tests. Ten independent service failure assertions and two UI failure assertions. Synthetic rollback hashes, partial failures, five mutations and 10000 byte-edit trials. Records automation and targeted approval comparisons. A separate same-reviewer fault-only pass (the prescribed main-to-HEAD diff was empty, limiting that pass).

### WHAT I COULD NOT CHECK
The complete unmodified guarded test suite, protected real server files, real maximums and real-file byte comparisons, because the review explicitly prohibited touching those locations. Actual Chromium execution, screenshot comparison, owner Windows behaviour, locks, antivirus and junctions. Exact-commit CI and real mod files. Exhaustive historical report verification, every register cross-reference, every input family's fuzz tests and every parked-item manual retry. Complete independent line-by-line verification of the entire repository. This review must not be recorded as exhaustive acceptance evidence.

Elapsed active review was approximately several minutes. The stale initial checkout, restricted Git subprocesses and the protected-data global setup required recovery and isolated test runs. No project changes were retained. No owner decision, merge or acceptance was made.

FINAL: R1 and the C1-C2b recovery work remain open until the blockers are corrected and independently retested.

END OF PART 4 of 4
