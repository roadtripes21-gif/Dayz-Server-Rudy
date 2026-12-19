# Codex FR9 tiny re-check (commit dc0191c)

Pasted by the owner on 18 Dec 2026, 21:43. Saved as received (two parts).

````
PART 1 of 2
FR9 — TINY DEEP RE-CHECK
Verdict: BLOCKED

Two parts in total. Part 1 contains the verdict, findings, evidence and checks. Part 2 contains the reproduction and mutation scripts.

Reviewed commit: dc0191cfb9859e0c4f19f1b5c4ebfb3eaee833bc
Branch supplied: claude/project-thread-baijmu
Base: 615aa39
Tier: DEEP, because packages/service/src/batch/commit.ts and fix.ts changed.

All three original FR8 reproductions now pass. Two variations of those same failures remain reproducible. Neither requires a second writer. The repair lock reproduction for X-97 is fixed.

FINDINGS LIST

X-86 BLOCKER — A single temporary loss of write access to the Studio refs directory still allows restore preview to erase a deliberately staged reversal.
X-96 BLOCKER — An inaccessible Studio refs directory makes healing and removal report success while a genuine unfinished staging note remains.
X-99 SHOULD FIX — A persistent pending-note lock makes the next save claim that staging is unfinished even when Studio has recorded that staging finished.

X-86 and X-96 retain their original numbers because these are remaining cases of the same defects. X-99 is a new message defect.

SOURCED ACCEPTANCE CHECKLIST

Written before examining the implementation and builder's report.

MET       X-86, original FR8 reproduction. A failed note deletion followed by release of its lock, deliberate staging and restore preview preserves the staged reversal.
NOT MET   X-86, completion of the index update must remain distinguishable from failure to remove bookkeeping. A shared directory permission failure defeats both records.
MET       X-96, original non-root unreadable loose-file reproduction. Neither healing nor removal reports success.
MET       X-96, original malformed-ref reproduction. A broken note is rejected.
NOT MET   X-96, absence must be established independently whenever Git returns an ambiguous answer. An inaccessible parent directory is mistaken for absence.
MET       X-97, persistent note lock through repair. Repair reports failure and retains recovery information.
MET       X-97, retry after releasing the lock. The permanent regression test passes.
NOT MET   Accurate messages for the newly introduced completed-staging state. See X-99.
MET       D-026 and GR-099 within the scoped changes. No new managed-file write path, live-server access or facts-database operation found.
MET       D-033 classification. The reproduced blockers require no simultaneous manual edit or sync process.

Sources: the owner's FR9 scope, docs/reviews/2026-12-18-fr8-recheck/review.md, particularly lines 68–167 and its reproduction appendix, the charter's D-026 and D-033, and the non-negotiables in CLAUDE.md.

FINDINGS IN DETAIL

X-86 — BLOCKER — Completed staging can still be replayed

Files:
packages/service/src/batch/commit.ts:87–96,197–201,217–224
packages/service/src/batch/rollback.ts:89

Trigger:
The index update succeeds, but Studio temporarily loses write access to .git/refs/studio. This prevents both removal of pending-staging and creation of staging-done.

Reproduced with a real Git repository, non-root UID 1000, Git 2.56.1.

1. Create the synthetic repository using makeRepo.
2. Save AlphaItem with nominal 30 and min 20.
3. When Git first attempts to remove refs/studio/pending-staging, set the temporary repository's .git/refs/studio directory permissions to 0555.
4. Keep those permissions through the retries.
5. Let the save return.
6. Restore directory permissions to 0755.
7. Run git restore --staged --source=HEAD^ against TYPES_PATH.
8. Confirm the reversal is staged using git diff --cached --name-only.
9. Call previewRollback for studio/B-0001-before.
10. Inspect the staged paths again and compare the working file's SHA-256.

Actual output:

readonly true
before server-copy/mpmissions/empty.deerisle/db/types.xml
after "" true

The first true means the save returned a staging warning. The empty string after preview means the owner's staged reversal disappeared. The final true means the working file's SHA-256 was unchanged.

The warning does not preserve the owner's staging decision.

The report discloses a residual involving two separate Git lock files. This reproduction needs only one failure affecting the common directory. Both refs depend on that same directory.

The original FR8 reproduction does pass with the pending-staging lock alone. Its output was:

stale undefined true server-copy/mpmissions/empty.deerisle/db/types.xml
after preview "server-copy/mpmissions/empty.deerisle/db/types.xml"

That confirms the new completion record works when it can be written.

Why this remains a blocker:
The original ownership failure remains possible under a single filesystem failure. Write access was restored before the owner staged anything. No simultaneous second writer is involved. The lost information is the owner's explicit staging decision.

Recommendation:
Ensure that an index update cannot leave behind a record which authorises a later automatic replay when completion cannot be recorded. If completion cannot be established safely, preserve the owner's staging and require explicit recovery. Add the directory-level failure reproduction alongside the existing single-lock test.

X-96 — BLOCKER — Inaccessible directory mistaken for no note

Files:
packages/service/src/batch/commit.ts:55–79,104–113,217–220

Trigger:
A genuine loose pending-staging ref exists, but the process cannot traverse its parent directory.

Reproduction:

1. Create a synthetic repository.
2. Hold .git/index.lock during save, producing a genuine unfinished staging note.
3. Release the index lock.
4. Set permissions on .git/refs/studio to 0000.
5. Run git rev-parse -q --verify refs/studio/pending-staging.
6. Call healIndex and clearPending.
7. Restore directory permissions to 0700.
8. Read pendingStaging and inspect the index.

Actual output:

dir { code: 1, stdout: <Buffer >, stderr: '' } true true
present true server-copy/mpmissions/empty.deerisle/db/types.xml
studio/ledger/B-0001.json

The two true values on the first line are healIndex and clearPending. Both report success. The genuine note remains and the index is still unfinished.

The original FR8 unreadable-file reproduction now gives the correct result:

uid 1000 read { code: 1, stdout: <Buffer >, stderr: '' }
heal false clear false
staged server-copy/mpmissions/empty.deerisle/db/types.xml
studio/ledger/B-0001.json
present true

The malformed-ref reproduction also correctly produced git-failed and healIndex false.

The difference is commit.ts:76. existsSync returns false when the process cannot inspect a path through an inaccessible parent directory. refAbsent treats that answer as evidence that there is no loose ref. An absent packed-refs file then completes the mistaken conclusion.

This also matters to X-97 because its new final verification relies on clearPending. I confirmed the false-success return directly. I did not rerun the entire repair sequence with the parent directory inaccessible, so I make no separate claim about that sequence.

Recommendation:
Use a filesystem operation which distinguishes a missing path from permission and other inspection errors. Treat inability to inspect the loose ref as an unresolved read. Cover both the pending and completed records. Add real non-root directory-permission coverage and a deterministic equivalent for environments that cannot reproduce it.

X-99 — SHOULD FIX — Wrong staging message after successful completion

Files:
packages/service/src/batch/commit.ts:200–204,224
packages/service/src/batch/batch.ts:119
docs/design/design-register.md, DV-074 items 3 and 4

Trigger:
The pending-note deletion lock remains held after a successful save. Studio successfully writes staging-done.

Reproduction:

1. Use the original X-86 save interception to hold pending-staging.lock.
2. Complete the save and leave that lock in place.
3. Confirm there is no attributed staging warning and git diff --cached --name-only is empty.
4. Attempt another save before releasing the lock.
5. Read the error.
6. Release the lock, stage the reversal and open preview.

Observed:

held false
retry Studio has not finished updating Git's staging area after the last save (another program may be using it, or Studio could not read its own note about it), so it saved nothing new. Close other Git programs and try again in a moment; if this keeps happening, ask for help.

The first save correctly recognised that staging had finished. The next save reads the matching completion record, fails to delete the pending note and tells the owner that staging has not finished.

The refusal to continue is conservative. Its explanation is wrong. Only bookkeeping remains.

After release, the staged reversal survived preview and the working file's hash was unchanged.

Recommendation:
Distinguish a completed update awaiting bookkeeping cleanup from an unfinished staging update when reporting the refusal.

This is a new reproducible wrong message. Under the owner's verdict restriction it is a should-fix finding, not an independent blocker.

CLAIMS TABLE

X-86 closed: PARTIAL. Original probe and permanent test pass. Directory failure still loses staging.
X-96 closed: PARTIAL. File-only permission, malformed and packed-ref tests pass. Directory permission probe fails.
X-97 closed: CONFIRMED for the specified persistent-lock reproduction and retry.
Completion uses a separate ref: CONFIRMED. commit.ts:86–99 and the single-lock reproduction.
No staging warning after completion: CONFIRMED for the first save. See X-99 for the subsequent refusal.
Failed reads are retried: CONFIRMED by the permanent retry test.
Four reads take about 1.5 seconds: Qualification: patiently waits 100, 200 and 400 ms between four attempts, totalling 700 ms plus Git execution time.
No new direct write site: CONFIRMED by scoped source inspection. The additional write is through Git update-ref.
FR8 test expectation changed: CONFIRMED. The old warning assertion is replaced and extra cleanup assertions added.
Seven new tests: CONFIRMED. fr9-fixes.test.ts contains seven passing tests.
Changes to four package files: CONFIRMED. 202 insertions, 12 deletions.
Full suite 3043 passed, 2 skipped: Builder evidence only. Not independently rerun under this tiny scope.
Browser and click-through results: Builder evidence only.
Windows and CI: Not independently confirmed.
DV-074 proposed: CONFIRMED in design-register.md.

The report correctly discloses the residual involving both bookkeeping writes failing. Its description understates the common failure mechanism demonstrated in X-86.

MUTATION TABLE

Five independent scratch copies of the reviewed code were deliberately broken.

1 Ignore the matching done record: CAUGHT — staged reversal disappeared.
2 Return success without markDone: CAUGHT — staged reversal disappeared.
3 Remove loose-ref existence check: CAUGHT — broken-note promise resolved null.
4 Ignore packed-ref contents: CAUGHT — heal returned true instead of false.
5 Ignore noteGone in repair: CAUGHT — expected failed repair succeeded.

All five mutations were detected by FR9 regression tests. No mutation was made in the project checkout. git diff --exit-code was clean.

SECOND PASS

A separate fault-only pass by the same reviewer examined the source diff against CLAUDE.md and the charter. I checked the shared dependency of the two refs, ambiguous filesystem answers, the completion-record cleanup branch and the final repair verification.

The review found no additional distinct defect within the three requested fixes beyond those listed above.

No screen implementation changed. The applicable lifecycle checks were interrupted save, retry, restore preview, delayed cleanup, failed repair, repeated repair and preservation of staged ownership.

END OF PART 1 of 2
````

````
PART 2 of 2
FR9 — REPRODUCTION APPENDIX AND CHECK RESULTS

Environment: Linux, non-root UID 1000, Git 2.56.1, Node v24.22.3, Vitest 5.1.2.

All repository-writing probes used makeRepo's synthetic temporary repositories. No project server-copy or facts database was copied into the scratch installation.

REVISION AND SETUP

Initial checkout f71701541b2bb8ea6711c0eeaac850385fc52065; target missing; local origin/main stale. A permitted fetch succeeded:
git fetch --no-tags origin refs/heads/main refs/heads/claude/project-thread-baijmu
main = f71701541b2bb8ea6711c0eeaac850385fc52065
branch = dc0191cfb9859e0c4f19f1b5c4ebfb3eaee833bc
AGENTS.md and the Codex review instructions read from refreshed main, then:
git checkout --detach dc0191cfb9859e0c4f19f1b5c4ebfb3eaee833bc
Package changes confined to commit.ts, fix.ts, fr7-fixes.test.ts, fr9-fixes.test.ts.

SCRATCH SETUP AND ORIGINAL PROBES

mkdir /tmp/fr9
cp -r packages scripts package.json tsconfig.json vitest.config.ts /tmp/fr9
ln -s "$PWD/node_modules" /tmp/fr9/
p=/tmp/fr9/packages/service/test/probe.test.ts
head -30 packages/service/test/fr9-fixes.test.ts > "$p"
sed -n "/^const ref=/,/^it('start'/p; /^it('persistent lock'/,/^it('late drift'/p" docs/reviews/2026-12-18-fr8-recheck/review.md |
sed "/^it('start'/d;/^it('late drift'/d;s/await pendingStaging(r.root),await healIndex/await pendingStaging(r.root).catch(e=>e.code),await healIndex/;s/^ await fixFromSnapshot(o,e.recovery,v.token)/ console.log((await caught(fixFromSnapshot(o,e.recovery,v.token))).message)/" >> "$p"
cd /tmp/fr9
node_modules/.bin/vitest run probe.test fr9-fixes fr7-fixes -t 'probe stale|access|broken|persistent lock|X-86|X-96|X-97|windows-premortem'

Result: Test Files 3 passed (3); Tests 12 passed | 33 skipped (45) (skips are the name filter only).

The four extracted probe bodies:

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
  await pendingStaging(r.root).catch(e=>e.code),await healIndex(r.root))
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
 console.log((await caught(fixFromSnapshot(o,e.recovery,v.token))).message)
 console.log('persistent',staged(r),!!await pendingStaging(r.root))
})

X-97 output:
Studio could not put everything back for rollback R-0001. Studio could not yet remove its own note about the failed run (another program may be using Git). Studio kept the snapshot "studio/R-0001-before" and its notes about the failure, so nothing is lost. If a program may be holding the files (an editor, antivirus, backup or sync tool), close it and press "Fix this for me" again.
persistent  true

ADDITIONAL PROBES AND FIXED-SEED FUZZING

cd /tmp/fr9
t=packages/service/test
p=$t/probe.test.ts
head -31 "$p" > $t/extra.test.ts
cat >> $t/extra.test.ts <<'EOF'
import {chmodSync} from 'node:fs'
it('directory',async()=>{
 const r=fresh(),d=join(r.root,'.git/refs/studio')
 lock(r,'.git/index.lock');await save(r);unlock(r,'.git/index.lock')
 chmodSync(d,0)
 try{
  console.log('dir',await G.git(r.root,
   ['rev-parse','-q','--verify',ref],{allowFail:true}),
   await healIndex(r.root),await clearPending(r.root))
 }finally{chmodSync(d,0o700)}
 console.log('present',!!await pendingStaging(r.root),staged(r))
})
for(const mode of ['readonly','held'])it(mode,async()=>{
 const r=fresh(),real=G.git,d=join(r.root,'.git/refs/studio')
 vi.spyOn(G,'git').mockImplementation(async(a,b,c)=>{
 if(b[0]==='update-ref'&&b[1]==='-d'&&b[2]===ref){
 if(mode==='readonly')chmodSync(d,0o555)
 else lock(r,'.git/'+ref+'.lock')}
 return real(a,b,c)})
 try{
 const s=await save(r)
 vi.restoreAllMocks()
 console.log(mode,!!s.stagingNote,staged(r))
 if(mode==='held')console.log('retry',(await caught(save(r))).message)
 }finally{chmodSync(d,0o755);unlock(r,'.git/'+ref+'.lock')}
 r.git('restore','--staged','--source=HEAD^',TYPES_PATH)
 const h=sha(join(r.root,TYPES_PATH))
 console.log('before',staged(r))
 await previewRollback({repoRoot:r.root,managedRoots:MANAGED,target:'studio/B-0001-before'})
 console.log('after',JSON.stringify(staged(r)),h===sha(join(r.root,TYPES_PATH)))
})
it('fuzz',async()=>{
 const r=fresh()
 let x=99
 for(let i=0;i<32;i++){
 x=x*16807%2147483647
 r.write('.git/'+ref,'!'+x.toString(36)+'\n')
 await expect(pendingStaging(r.root)).rejects.toThrow()
 }
})
EOF
node_modules/.bin/vitest run probe.test extra.test --disableConsoleIntercept --silent=false

Result: Test Files 2 passed (2); Tests 8 passed (8). Diagnostic probes: the logged wrong results establish the findings. Fuzz seed 99: all 32 malformed contents rejected.

Key output:
dir { code: 1, stdout: <Buffer >, stderr: '' } true true
present true server-copy/mpmissions/empty.deerisle/db/types.xml
studio/ledger/B-0001.json
readonly true
before server-copy/mpmissions/empty.deerisle/db/types.xml
after "" true
held false
retry Studio has not finished updating Git's staging area after the last save (another program may be using it, or Studio could not read its own note about it), so it saved nothing new. Close other Git programs and try again in a moment; if this keeps happening, ask for help.
before server-copy/mpmissions/empty.deerisle/db/types.xml
after "server-copy/mpmissions/empty.deerisle/db/types.xml" true

MUTATION SCRIPT

for i in 1 2 3 4 5; do
 d=/tmp/mut$i
 mkdir "$d"
 cp -r packages scripts package.json tsconfig.json vitest.config.ts "$d"
 ln -s "$PWD/node_modules" "$d/"
 (
 cd "$d"
 f=packages/service/src/batch/commit.ts
 case $i in
 1) sed -i 's/if (done === made)/if (false)/' "$f"; q='full reproduction';;
 2) sed -i 's/return markDone(repoRoot, made)/return true/' "$f"; q='full reproduction';;
 3) sed -i '/if (existsSync(join(dir, ...ref.split/d' "$f"; q='broken note';;
 4) sed -i '/return !packed.split/c\  return true;' "$f"; q='kept in packed';;
 5) sed -i 's/ || !noteGone) {/ ) {/' packages/service/src/batch/fix.ts; q='X-97';;
 esac
 node_modules/.bin/vitest run fr9-fixes -t "$q" >/tmp/m$i 2>&1
 ) &
done
wait

Key failure output:
1 expected '' to be 'server-copy/mpmissions/empty.deerisle…'
2 expected '' to be 'server-copy/mpmissions/empty.deerisle…'
3 promise resolved "null" instead of rejecting
4 expected true to be false
5 expected the call to fail, but it succeeded

OWNER WINDOWS CHECKS

1. In a disposable test checkout, run the FR9 permanent tests, including the repair retry, with Git for Windows.
2. In synthetic repositories only, repeat the directory access-denied and read-only cases using temporary Windows permissions. Confirm that unproven absence does not return success and preview preserves deliberate staging.
3. Hold the pending-note lock after successful staging and check the next save's wording against the actual completed state.

These checks do not require the owner's live server or production facts database.

WHAT I CHECKED

- Exact requested commit verified (rev-parse, cat-file, detached checkout).
- git diff 615aa39 dc0191c -- packages: four package files, 202 insertions, 12 deletions.
- FR9 report incl. Deviations and residuals, FR8 appendix and DV-074.
- node scripts/checks/records.mjs: "records check: ok".
- tsc --noEmit -p .: no diagnostics.
- Filtered Vitest run: 12 passed, including all seven FR9 tests, the changed FR7 test and four original probes.
- Eight diagnostic probes with visible output, including non-root access cases and fixed-seed fuzzing.
- Five deliberate mutations caught.
- Working-file hashes unchanged across both additional restore-preview cases.
- git diff --exit-code clean.
- Second fault-only pass by the same reviewer.

WHAT I COULD NOT CHECK OR EXCLUDED UNDER THE TINY SCOPE

- Windows execution, antivirus behaviour and the owner's Windows click-through (Linux container).
- Browser tests and screenshots (no screen changed).
- CI results for this commit.
- Real mod files and real managed-file round trips.
- Full test suite, unrelated parked items and lifecycle paths (tiny scope).
- Reftable behaviour under actual storage failure.
- A full repair with an inaccessible parent directory (the clearPending result was reproduced directly).
- X-98, X-82, X-83, X-84 and X-65 through X-68 remain the owner's notes and were not reopened.

No commit, push, branch creation, pull request or live-server operation was performed. npm run facts was never run.

FINAL RECOMMENDATION

BLOCKED pending X-86 and X-96. X-97 passes the requested reproduction. X-99 should be corrected alongside the staging-state handling.

END OF PART 2 of 2
````

Note: the claims and mutation tables were reflowed from column layout into "claim: result" lines so they copy cleanly; the wording is unchanged.
