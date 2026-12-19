# FR8 - Codex short DEEP re-check (as pasted by the owner)

Saved from the owner's paste of 18 Dec 2026 (20:12 UTC). Reviewed commit 615aa39b6845c2ec9ff215ea27948449f43a3c54. Verdict: BLOCKED (X-86, X-96; X-97 should fix; X-98 note). My check of each finding is in `verification.md` next to this file. The reproduction appendix is kept in full; the long acceptance and claim tables are kept as pasted.

PART 1 of 1

FR8 — SHORT DEEP RE-CHECK
Verdict: BLOCKED

Commit 615aa39b6845c2ec9ff215ea27948449f43a3c54
Base 4b5d9a2
Branch claude/project-thread-baijmu

Two fixes remain incomplete. Both failures were reproduced against the requested commit. Neither requires somebody to edit a managed working file while Studio is running.

FINDINGS LIST

X-86 BLOCKER — A failed staging-note deletion now produces a warning, but opening restore preview still removes a deliberately staged reversal after the lock has cleared.
X-96 BLOCKER — A genuinely unreadable staging note can still be mistaken for no note, with both healing and removal reporting success.
X-97 SHOULD FIX — Fix this for me ignores a failed staging-note removal and can report successful repair while the failed run's note remains.
X-98 NOTE — A second writer changing a managed file during staging reconciliation can still leave a restore reported as verified.

X-86 retains its original number. X-96 onward are findings from this re-check.

TIER AND SCOPE

DEEP. The whole diff includes packages/service/src, including the commit, recovery, rollback, repair and API paths.

I applied the owner's short re-check scope. I did not reopen unrelated FR7 findings, gameplay behaviour, reader coverage, parked browser journeys or visual acceptance work. I found no demonstrated worsening of X-82, X-83, X-84 or X-65 through X-68.

I used D-033 for the second-writer distinction. Git lock failures, incorrect ownership decisions and misleading completion results remain in scope.

REVISION CHECK

The initial checkout was f71701541b2bb8ea6711c0eeaac850385fc52065.
The local origin/main was stale. git ls-remote confirmed that the initial checkout matched remote main and that the requested branch pointed to the requested commit.

I read the governing AGENTS.md and Codex review instructions from that main revision before checkout. The requested object was initially absent. I fetched the named branch once, checked out the exact commit detached and confirmed git rev-parse HEAD.

I used the owner's specified diff base.

ACCEPTANCE CHECKLIST

Sources: FR7 review of 18 Dec, owner's FR8 scope, charter and D-033, CLAUDE.md Non-negotiables, DV-073 and proposed DV-074.

MET       X-85. Conditional snapshot-tag deletion preserves a replacement.
NOT MET   X-86. Deletion failure is reported, but the original staging-loss reproduction still works.
MET       X-87. A later committed reversal is respected. Unchanged paths can still be healed.
MET       X-88. Both original repair sequences restore staging correctly after locks are released. See X-97 for a remaining lock case.
MET       X-89A. Missing index retains the pending record and produces a warning.
MET       X-89B. Failed Git comparison retains the record and reports incomplete healing.
MET       X-90. Working-file drift detected before staging leaves the index unchanged.
MET       X-91. Ledger replacement during reconciliation prevents verified success.
MET       X-92. Both commit-failure tests pass with the revised expectation.
MET       X-93. The originating API error uses Save not confirmed and omits stale.
MET       X-94. The old no-op test has been replaced with actual failure cases.
MET       X-95. The streaming Git reader sets GIT_OPTIONAL_LOCKS=0.
NOT MET   Pre-mortem unreadable-note protection. See X-96.
MET       Git process startup failure returns 255.
MET       C1c F-215 checks the pending record, subsequent healing and clean Git state.
MET       C2 pinned results retain their assertions and pass. Timeout is now 240 seconds.
MET       Playwright 1.63.0 is pinned as a development dependency with matching lockfile entries.
MET       Both temporary-folder cleanup sites request ten retries with 200 ms retry delay.
NOT CHECKED  Actual Windows EPERM recovery and clean Playwright installation.

FINDING DETAILS

X-86 — BLOCKER — The staged reversal still disappears

packages/service/src/batch/commit.ts:153-156,165-191
packages/service/src/batch/rollback.ts:89
packages/service/test/fr7-fixes.test.ts:208-216

Trigger: Git cannot remove the pending note during a successful save. The lock subsequently clears. The owner deliberately stages a reversal before opening restore preview.

Reproduction, using the original FR7 probe in a temporary test repository:

1. During save, intercept update-ref -d refs/studio/pending-staging and create the corresponding .lock file.
2. Allow the save and its retries to finish.
3. Release the lock.
4. Run git restore --staged --source=HEAD^ against TYPES_PATH.
5. Check git diff --cached --name-only.
6. Call previewRollback for studio/B-0001-before.
7. Check git diff --cached --name-only again.

Observed:

stale [staging warning] true server-copy/mpmissions/empty.deerisle/db/types.xml
after preview ""

The warning is new and correct about unfinished staging. The pending record survives. Nevertheless, the owner's deliberate staged reversal disappears merely from opening preview.

The working file is unchanged. The loss is the owner's staging decision. The staging update had already succeeded before note deletion failed.

The replacement test stops after checking the warning and pending record. It never stages the reversal or opens preview.

The report discloses this residual. Disclosure does not close the original reproduction. There is no simultaneous second writer here. The original Git lock is gone before the owner stages anything.

Recommendation: distinguish completion of the index update from removal of its bookkeeping record. Do not replay a completed update merely because deleting the record failed. Add the complete FR7 reproduction to the regression test.

X-96 — BLOCKER — An unreadable note still means no note

packages/service/src/batch/commit.ts:48-55,60-67,165-168
packages/service/test/fr7-fixes.test.ts:194-207

Trigger: Git starts successfully but cannot read the existing pending-staging ref.

Reproduced on Linux, Git 2.56.1, non-root user.

1. Create a synthetic repository with makeRepo.
2. Hold .git/index.lock during save so Studio leaves a genuine pending-staging ref.
3. Release the index lock.
4. Remove read permission from the temporary repository's .git/refs/studio/pending-staging file.
5. Run the same rev-parse invocation used by pendingStaging.
6. Call healIndex and clearPending.
7. Restore read permission and inspect the note.

Actual output:

uid 1000
read { code: 1, stdout: <Buffer >, stderr: '' }
heal true
clear true
staged server-copy/mpmissions/empty.deerisle/db/types.xml
studio/ledger/B-0001.json
present true

Both functions report success while the pending record remains and the index is still unfinished.

A separate malformed-ref probe, writing "bad" followed by a newline to the temporary ref, produced:

code: 1
stdout: <Buffer >
stderr: 'warning: ignoring broken ref refs/studio/pending-staging\n'
pendingStaging: null
healIndex: true

The existing test substitutes exit 255. That covers a Git process that cannot start. Real Git can return exit 1 with empty stdout and even empty stderr for an inaccessible existing note. Checking stderr alone would therefore be insufficient.

This directly contradicts the pre-mortem acceptance criterion. No concurrent writer is needed.

Recommendation: establish absence independently when Git's answer is ambiguous, covering loose and packed refs. If absence cannot be established, preserve the unfinished state. Add a real unreadable-ref test where supported and a deterministic equivalent for Windows.

X-97 — SHOULD FIX — Repair ignores failed note removal

packages/service/src/batch/fix.ts:140,175-176,204-209

Trigger: the pending-ref lock remains held through Fix this for me.

Reproduction:

1. Save B-0001.
2. Lock the R-0001-after tag.
3. During rollback's beforeTagRetry, lock the main branch and pending-staging ref.
4. Capture the failed rollback recovery record.
5. Release the tag and branch locks only.
6. Leave the pending-staging lock held.
7. Call previewFix and fixFromSnapshot with its token.
8. Inspect the index and pendingStaging.

Observed:

persistent  true

The empty field is the staged-path list. Repair returned successfully and staging was clean, but the failed run's pending note was still present.

clearPending returns a boolean. fixFromSnapshot discards it.

The original X-88 reproductions pass after unlocking, including the sequence that opens restore preview before repair. This additional case does not demonstrate lost file content or an incorrect restored index. The failed commit is ordinarily no longer on the branch, so later healing can discard the obsolete record once the lock clears.

The remaining consequence is misleading completion and a possible refusal of the next save or restore while the lock persists.

Recommendation: account for the failed removal in the repair result and retain an accurate retry or outstanding-cleanup message.

X-98 — NOTE — Late managed-file drift during staging

packages/service/src/batch/rollback.ts:193-216

Trigger: another program changes a managed working file during update-index, after the working-copy check.

I intercepted update-index during rollback and replaced TYPES_PATH with "draft" in the temporary repository.

Observed:

late drift true draft

The first value is restoreVerified. The outside edit survives, but the verified result no longer describes the final working file.

Likelihood under D-033: very low. This requires the excluded second writer during the reconciliation window.

Consequence: misleading verification, without demonstrated overwrite of the outside edit in this reproduction.

This is the disclosed residual, classified as a NOTE under the owner's instruction.

CLAIM CHECK (as pasted)

X-85 guarded: confirmed, tag-swap probe and mutation. X-86 removal retried and warning shown: confirmed; original staging-loss outcome remains. X-87 per-path healing: confirmed. X-88 original Codex sequence: confirmed. X-88 always clears failed note: incomplete, X-97. X-89 missing index and Git failures: confirmed. Unreadable note never means absent: disproved, X-96. Git startup failure becomes 255: confirmed with empty executable search path. X-90, X-91, X-92 (Git 2.56.1), X-93, X-94, X-95: confirmed. C2 assertion unchanged: confirmed. Playwright and licence: confirmed. EPERM cleanup retries: confirmed in both helpers, Linux tests passed. Builder's eleven mutations: five independently repeated, remaining six unverified. 3036 passed and two skipped: reported, not repeated. 66 browser checks and click-through: reported, not verified. Windows EPERM resolved in practice: unverified.

The report's earlier statement that the only later change was a licence line does not describe the final requested revision. The report's later cleanup addendum identifies the two subsequent helper changes.

MUTATION CHECK

Five deliberate changes in a separate disposable source copy, each restored before the next test: X-85 remove expected object from deletion, X-87 bypass later-history filtering, X-89 treat missing index as success, X-91 delete final ledger comparison, X-93 restore stale wording. Each caught, one failure. Restored source comparison clean.

SECOND FAULT-ONLY PASS

The first pass identified X-86 and X-96. The second pass identified the ignored clearPending result in repair, subsequently reproduced as X-97, and confirmed the disclosed late-write window X-98.

Check proposed: automatically require the complete stale-marker reversal sequence and real Git read-failure behaviour. Checking only the existence of a warning misses the ownership failure.

DATA SAFETY AND LIFECYCLE

No new approval bypass, mod or map hard-coding, nominal-zero behaviour, live-server path or production database-writing path was identified in the scoped changes. No screen implementation changed. DV-074 remains PROPOSED. The wording decision remains with the owner.

REPRODUCTION APPENDIX

All probes used temporary synthetic repositories. Scratch setup copied packages, package.json, tsconfig.json, vitest.config.ts and scripts to /tmp/fr8check with node_modules linked. Probe bodies (after the fr7-fixes.test.ts preamble):

```
const ref='refs/studio/pending-staging'
it('probe stale',async()=>{
 const r=fresh(),real=G.git
 vi.spyOn(G,'git').mockImplementation(async(a,b,c)=>{
  if(b[0]==='update-ref'&&b[1]==='-d'&&b[2]===ref)
   lock(r,'.git/'+ref+'.lock')
  return real(a,b,c)})
 const s=await save(r)
 vi.restoreAllMocks()
 unlock(r,'.git/'+ref+'.lock')
 r.git('restore','--staged','--source=HEAD^',TYPES_PATH)
 console.log('stale',s.stagingNote,!!await pendingStaging(r.root),staged(r))
 await previewRollback({repoRoot:r.root,managedRoots:MANAGED,target:'studio/B-0001-before'})
 console.log('after preview',JSON.stringify(staged(r)))
})

import {chmodSync} from 'node:fs'
it('access',async()=>{
 const r=fresh(),ref='refs/studio/pending-staging',p=join(r.root,'.git',ref)
 lock(r,'.git/index.lock')
 await save(r)
 unlock(r,'.git/index.lock')
 chmodSync(p,0)
 try{
  console.log('uid',process.getuid(),'read',
   await G.git(r.root,['rev-parse','-q','--verify',ref],{allowFail:true}),
   'heal',await healIndex(r.root),'clear',await clearPending(r.root),'staged',staged(r))
 }finally{chmodSync(p,0o600)}
 console.log('present',!!await pendingStaging(r.root))
})

it('broken',async()=>{
 const r=fresh()
 r.write('.git/'+ref,'bad\n')
 console.log('broken',
  await G.git(r.root,['rev-parse','-q','--verify',ref],{allowFail:true}),
  await pendingStaging(r.root),await healIndex(r.root))
})

it('start',async()=>{
 const r=fresh()
 console.log('start',(await G.git(r.root,['status'],{allowFail:true,env:{PATH:''}})).code)
})

it('persistent lock',async()=>{
 const r=fresh()
 await save(r)
 const a='.git/refs/tags/studio/R-0001-after.lock'
 const b='.git/refs/heads/main.lock',c='.git/'+ref+'.lock'
 lock(r,a)
 const e=await caught(back(r,{beforeTagRetry:()=>{lock(r,b);lock(r,c)}}))
 for(const l of [a,b])unlock(r,l)
 const o={repoRoot:r.root,managedRoots:MANAGED}
 const v=await previewFix(o,e.recovery)
 await fixFromSnapshot(o,e.recovery,v.token)
 console.log('persistent',staged(r),!!await pendingStaging(r.root))
})

it('late drift',async()=>{
 const r=fresh()
 await save(r)
 const real=G.git
 vi.spyOn(G,'git').mockImplementation(async(a,b,c)=>{
  if(b[0]==='update-index')r.write(TYPES_PATH,'draft')
  return real(a,b,c)})
 console.log('late drift',(await back(r)).restoreVerified,text(r,TYPES_PATH))
})
```

The other original FR7 appendix probes were reused from review.md lines 644, 652-661, 671-683 and 689-725, excluding out-of-scope cases. Fuzz seed 78: the original six extreme targets and thirty generated targets were refused without moving HEAD.

OWNER WINDOWS CHECKS

1. In a disposable test checkout, repeat the history, journey and proposals click-throughs and check teardown for EPERM.
2. Run C2 pinned results with the new timeout and verify unchanged snapshots.
3. Confirm a clean dependency installation supplies Playwright and run the documented Chromium setup and click-through.
4. Use a disposable Git fixture to check unreadable staging refs and persistent locks on Windows, including antivirus interference.

WHAT I COULD NOT CHECK

Windows execution, actual antivirus/indexing timing, Windows EPERM recovery and the owner's PC. Browser suite, screenshot comparison, clean Playwright installation and CI results for this exact commit. Full repository suite and genuine server/mod-file checks. The missing continuation of the FR7 script appendix and the builder's remaining six mutations. The precise Windows equivalent of the Linux permission-denied ref result.

Final recommendation: BLOCKED pending X-86 and X-96. X-97 should be corrected. X-98 remains a D-033 note.

END OF PART 1 of 1
