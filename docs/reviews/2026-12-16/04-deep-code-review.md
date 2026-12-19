# Deep code review of the whole repo (16 Dec 2026)

Scope: `main` at 73a858b. Step 8b trader-offer editing (PR 48) is not in main, is not accepted and is NOT reviewed here.
Mode: read-only. No code, commits, branches or merges (D-031). All experiments ran in /tmp copies.
Tier: DEEP (review-routine.md). Numbering starts at **F-168**: main's findings-log ends at F-162, and open PR 57 already holds F-163 to F-167.

## 1. Answer to "has a full in-depth review been done?"
No. Before tonight only a quick state summary existed (files 01 to 03 in this folder). This is the first real read of every source file.

## 2. Verdict
The core design is sound and well guarded. Edits are byte-exact, there is a stale check, a read-back, an external-change check, and snapshots that are verified twice. In 6,000 fuzz cases the parsers never threw and never produced a file that fails to re-parse. I found **no way for a normal apply to silently corrupt a file.**

I did find three **failure-path** problems that matter for GR-097/098/099 (ledger truth, snapshots, rollback), one **performance** problem that will hurt on the real server copy, and a set of smaller correctness, UI and test-gap items. None needs an emergency fix. I recommend one small "failure paths and rollback" step (F-168 to F-170, F-175) and one "performance" step (F-171 to F-173) before real daily use.

## 3. What I did
- Read in full: every file in `packages/core/src`, `packages/service/src` (batch, api, facts), the UI model/screen files for Shell, Proposals, History, Economy, Traders, and `scripts/*.mjs` (except `scripts/guard.mjs`, existence only). Read charter GR list, review-routine, findings-log, parked-items, current-state.
- Baseline: Node 22.23.5, `npx vitest run` = 71 files passed, 1 skipped; 2253 tests passed, 2 skipped (49 s). `tsc --noEmit` clean.
- Experiments E1 to E11, fuzz, mutation checks, perf timings (sections 5 to 7). Scripts are in /tmp/scratch and will be lost; every result below says how to repeat it.

## 4. Findings

Severity: **Should fix** = real defect on a plausible path. **Consider** = worth doing, low risk. **Note** = awareness only.

### F-168 Failed rollback leaves a staged ledger file and blocks Studio. Should fix.
`packages/service/src/batch/rollback.ts:77-95` (ledger written and `git add` at 83-84; the catch at ~90 restores the managed roots and deletes the "before" tag only).
Repro (E1): lock `.git/refs/heads/main.lock` so the commit fails, then run a rollback. Result: `studio/ledger/R-0001.json` stays on disk and staged. `readLedger` then shows a rollback that never committed ("B-0002 rolled back"). The next apply fails with "Something is already staged in Git" and Studio is stuck until someone fixes Git by hand.
Fix idea: in the catch, `git reset -q -- <ledger file>` and delete the file, as apply already does.
Charter: GR-097 (ledger must be true), GR-099.

### F-169 Rollback to a point before an earlier rollback gives wrong ledger statuses. Should fix.
`rollback.ts:21-41` (`plan`) and `ledger.ts:57-69` (`computeStatuses`, `effectiveValue`).
Repro (E2): B1, B2, rollback to B1, B3, rollback to B2-after. Files correctly hold B2's values (Item1 = 40). History still shows B-0002 "rolled back" (it stays in the first R record's `undone`) and `effectiveValue(Item1 nominal)` returns undefined while the file says 40. The restore dialog only mentions B-0003 as undone.
The files are right; the ledger and the preview are wrong. Fix idea: compute status from the git ancestry of each batch's after-tag at read time, not from accumulated `undone` lists. Add a test for rollback across a rollback.

### F-170 Failed restore after a failed batch is swallowed. Should fix (medium).
`batch.ts:122` `atomicWrite(...).catch(() => {})`.
Repro (E6): make restore fail (a directory at the `.studio-tmp` path). Result: types.xml left modified (30 vs committed 15), uncommitted, "before" tag deleted, and the error returned is an unrelated EISDIR. The next apply says "changed outside Studio". Realistic Windows trigger: antivirus or a file lock during rename.
Fix idea: collect restore errors and return them in the failure message ("files could not be put back: ..."), and leave the "before" tag in place so the owner can recover.

### F-171 Apply and snapshot verify are slow on the real working copy. Should fix (performance).
`verify.ts:14-33`: one `git cat-file blob` spawn per file, plus a write and read-back to a temp dir. It runs twice per apply and again for every `/api/snapshots/verify` call (History calls it on open and reload).
Measured on the real server-copy (411 tracked files, 34.4 MB, Linux): one verify 12.9 s; `applyBatch` of ONE edit 24.5 s (other jobs were running, so maybe inflated); `/api/snapshots/verify?batch=B-0001` 29.6 s. Windows is expected to be slower (process spawn and antivirus). Not measured on Windows.
Fix idea: `git cat-file --batch` (one process), hash compare instead of write-and-read-back, verify only files in the batch for the History call.

### F-172 Approving proposals gets slower with every pending proposal. Should fix (performance).
`service.ts` `view()` and `currentStatus` re-read and re-hash each proposal's files on every call; conflicts are O(P squared). Shell badge, Economy and Traders each call GET /api/proposals again.
Measured (1.64 MB types.xml, 12,000 entries): create 219 ms (first) to 432 ms (120th); GET /api/proposals with 120 pending 610 ms. 250 types proposals: approve about 1.2 s each (5.2 min for all); extrapolated (not measured) 500 pending about 2.4 s each, about 20 min. Market proposals are fine (about 55 ms each).
Fix idea: cache file hash by (path, mtime, size) within a request; one status query; use a SQLite transaction for batch updates (F-183).

### F-173 `computeStatuses` scales badly. Consider.
`ledger.ts:57-69` is O(entries x batches x entries). Measured: 10 batches x 500 entries 0.37 s; 20 x 1000 2.43 s; 30 x 2000 16.6 s, on the event loop (also used by /api/history). Not an issue at today's size; will be after months of use.

### F-174 History "Restore" dialog is not the shared modal and can send a different target than shown. Should fix (low to medium).
`ui/src/history/HistoryScreen.tsx:185-212`. `ConfirmDialog` has no focus trap or inert, and `modalIsOpen()` is false, so back and sidebar are not guarded. Title uses the current `batch` prop but the body uses a stale preview.
Repro (jsdom scratch test): open restore for B-0003, select B-0001 behind the dialog. Title changes to "Restore to before B-0001?" while the body still lists B-0003's preview, and Restore sends `rollback studio/B-0001-before`. In a real browser the scrim blocks mouse clicks, so the trigger is keyboard Tab out. NOT verified in a real browser.
Fix idea: use the existing `ModalDialog` and freeze the target in dialog state.

### F-175 Rollback preview file list is garbled if a file was renamed. Consider.
`rollback.ts:48-55` parses `git diff --name-status -z` pairwise; rename entries (`R100`, old, new) misparse. `git.ts` BASE does not set `diff.renames=false`.
Repro (E10): hand-rename one file and edit another. Preview showed `[{"path":"server-copy/db/other.xml"},{"path":"M"}]`. The rollback itself worked and verified. Display only, but it is the screen the owner trusts before restoring.

### F-176 Misleading "Two changes overlap" message. Consider.
`json-fields.ts:30-39` `formatNumberLike` throws RangeError for a decimal against an integer-style lexeme, or exponent output; `service.ts` maps any RangeError to 409 "Two changes overlap and cannot both be applied". Repro (E8): decimal sell % or radius against an integer lexeme; global sell 1e20. The text should say the value does not fit the file's number style.

### F-177 No upper bounds on sell %, radius or positions. Consider.
`api/proposals.ts` `num()` accepts any finite number. Repro (E8): radius 1e15 and position 1e10 accepted (201). Types are capped at 999 (R-039). Add sane limits (sell % 0 to 1000 or as the owner decides, radius, map size). Real-data check (E11): across 15 real types files (5,850 entries) the maximum nominal is 120 and the maximum min is 90, so the 999 cap is generous. 135 entries are locked as partial-entry and 56 as duplicate-name, which is expected behaviour.

### F-178 Bad %-encoding in a URL returns 500. Consider.
`service.ts` `route()` calls `decodeURIComponent` without a catch. Repro (E8): `/api/proposals/%E0%A4%A` gives 500 "internal". Should be 400.

### F-179 Lowering nominal below the existing min gives no warning. Consider.
`core/src/types-doc.ts:206` warns min > nominal only when `c.min` is supplied. A nominal-only change to 3 with min 10 passes silently. The owner rule says keep the ratio, so this may be intended; confirm.

### F-180 Duplicate / odd cleanup lines in apply failure path. Consider (dead code).
`batch.ts:124-125`. Line 125 `rm(join(o.repoRoot, ledgerRel ?? 'x-none'))` duplicates line 124. This is why mutation M07 survived.

### F-181 Test gaps shown by mutation checks. Should fix (cheap).
Survivors so far (section 6): M03 `verifyEdits` call in apply, M04 EOL/BOM/final-newline guard in `checkResult`, M07 ledger cleanup, M09 rollback post-restore verification, M10 rollback failure cleanup (this is the F-168 path), M11 `autocrlf=false` removed (Windows-only effect). Also missing: no rollback failure-path tests, no rollback-across-rollback test, `skipIf` guards on real-file tests skip silently if the reference files are missing.

### F-182 Market proposals bind only to the target file's hash. Note.
A duplicate classname appearing in another market file later, or variant changes, does not stale a pending market proposal. Same class as F-141 (GR-100/GR-041).

### F-183 Event-loop blocking from SQLite and history. Consider.
`store.update` runs once per proposal after apply with autocommit (an fsync per row). `/api/history` returns every ledger entry each call and spawns one `git rev-parse` per tag in parallel (see F-188).

### F-184 `pbo.ts:61` `new DataView(src.read(pos,20).buffer)` ignores byteOffset. Note (low).
Safe today because `fileSource` uses `Buffer.alloc`; fragile if the source changes to a pooled Buffer.

### F-185 `traders-map.ts:36-37` name byte-length computed after TextDecoder strips a BOM. Note (very low).
A mid-file BOM at a line start would shift spans.

### F-186 `config.ts` ignores `delete X;` silently. Note (low).
No warning. Related to F-026 (multi-defined parents).

### F-187 Records are stale. Consider (docs).
F-015 is listed open but is fixed (E8: min-preview with a null body returns 400 "A file path is needed"). current-state.md "In progress" still lists 7e, 7f, 8b. CLAUDE.md line 3 says D-001 to D-026 (known F-110). The D-030 gap is recorded on PR 61.

### F-188 `/api/history` is not exclusive. Note (low).
A tag deleted by a failing apply mid-request could give a 500.

### F-189 `engines >=22` but `node:sqlite` is only unflagged from 22.13. Note (low).
Ed's PC runs Node LTS, so likely fine; add the minimum to `package.json` or the start script check.

### Known and still true (not renumbered)
F-143 (`verifyEdits` second-view check wrongly refuses a pure deletion whose bytes equal the following bytes, `core/src/edit.ts:62-69`): latent in main, live if 8b merges. F-124 (`ui/src/traders/model.ts:4` imports core by relative path).

## 5. Experiments and measurements
| ID | What | Result |
|---|---|---|
| E1 | Rollback commit fails (ref lock) | F-168 confirmed |
| E2 | Rollback across earlier rollback | F-169 confirmed |
| E3 | `computeStatuses` scaling; types proposal cost | F-173, F-172 |
| E4 | 300 market-price proposals (60 files) | create 20 to 88 ms, approve about 55 ms, apply 3.9 s: fine |
| E5 | Real 411-file server copy, one-edit apply, verify | 24.5 s, 12.9 s (F-171) |
| E6 | Restore fails after failed batch | F-170 confirmed |
| E7 | 250 types proposals | approve about 1.2 s each (F-172) |
| E8 | API edge checks | F-176, F-177, F-178 |
| E9 | Real data endpoints | workspace 356 ms, market 279 ms, history 51 ms; verify 29.6 s |
| E10 | Rename in rollback preview | F-175 confirmed |
| E11 | Real types files value ranges | max nominal 120, min 90 |
Timings were taken with background jobs running on a 4-core Linux container; treat as upper-ish bounds on Linux and a floor for Windows.

## 6. Mutation checks
Method: one small change at a time in a /tmp copy, run the owning test files, restore. Harness is /tmp/scratch/mut.mjs (35 defined). **12 of 35 had finished when I wrote this** (M13 also caught). The run continues; I will append the rest below only if it completes before Ed reads this.
| ID | Change | Result |
|---|---|---|
| M01 | stale check removed | caught |
| M02 | assertManagedClean removed (apply) | caught |
| M03 | `verifyEdits` call removed | **survived** (redundant guard, nothing proves it is called) |
| M04 | EOL/BOM profile guard removed | **survived** |
| M05 | restore of originals removed | caught |
| M06 | read-back comparison removed | caught |
| M07 | ledger cleanup on failure removed | **survived** (duplicate line, F-180) |
| M08 | rollback managed-clean check removed | caught |
| M09 | rollback post-restore verification removed | **survived** |
| M10 | rollback failure cleanup removed | **survived** (F-168 path untested) |
| M11 | git autocrlf=false removed | **survived** (no effect on Linux; Windows-only) |
| M12 | min rule 60% to 50% | caught |
| M13 | ceilDiv rounds down | caught |
M14 to M35: not reported (still running or not finished). Not checked.

## 7. Fuzz
Seeded generator (seed 12345), 1500 mutations x 4 targets = 6000 cases: types.xml (first 200,000 bytes only), an Expansion market file, MarketSettings.json, traders.map. 967 parsed, 937 planned, **zero throws, zero verifyEdits failures, zero results that fail to re-parse.** Weakness: types.xml mutations were mostly truncations, so types coverage is thin.

## 8. Charter and records cross-check
- GR-096 (owner approval): proposals pending/approved/applied, nothing writes without approval. OK.
- GR-097 (ledger): append-only, but F-168 and F-169 break "ledger tells the truth" on failure paths.
- GR-098 (verified snapshots): done twice per apply. OK, but slow (F-171).
- GR-099/GR-100 (lossless, stale proposals): OK for types; F-182 for market.
- GR-044/049/079, GR-041, GR-093: nothing contradicted in the code I read.
- D-026 (working copy only): nothing in the service touches the live server. OK.
- D-031 (commit rule): followed; this review is not committed.
- Parked items (P-01, P-02, A-01, L-01, P-03): not retried in this run. Not checked.

## 9. Windows pre-mortem (not run; Linux only)
1. Antivirus or Defender holds a file during the atomic rename. Today this reaches F-170 (swallowed restore).
2. Process spawn is slow on Windows, so F-171 could mean minutes per apply.
3. `node:sqlite` needs Node 22.13 or later (F-189).
4. Global `core.autocrlf=true` could change the ledger JSON; M11 shows the guard is untested.
5. Paths with spaces or very long mod names near MAX_PATH in `server-copy/mods/...`.
6. Locked temp dir for verify (a file open in another program).

## 10. Owner PC test list (only if Ed wants real evidence)
1. Time one approve and apply of a single nominal change; note seconds.
2. Open History and time how long it takes to load.
3. Roll back one batch; confirm values and History agree.
4. Open a file in another program, apply a change to it, confirm the error text is clear and the file is intact.
5. In History, open a restore dialog and press Tab repeatedly; note whether focus leaves the dialog.
6. Run `git status` after a failed apply; it should be clean.

## 11. Not done or not checked
Browser suite (needs Chromium); real-browser check of the History dialog; Windows run; mutations M14 to M35; independent real-file CRLF round trip (existing tests cover it); parked-items retry; a fresh second reviewer (routine step 18; CLAUDE.md forbids subagents unless Ed asks, so I did a documented second pass myself, which is weaker); `scripts/guard.mjs` not read.

## 12. Decisions for Ed
1. Authorise a small "failure paths" fix step: F-168, F-169, F-170, F-175, plus tests (F-181). My recommendation: yes.
2. Authorise a "performance" step: F-171, F-172, F-173, F-183. Recommendation: yes, before heavy daily use.
3. History restore dialog: switch to the shared modal (F-174)? Recommendation: yes.
4. Accept F-176 to F-179 as one small "validation" step, or leave as notes?
5. Merge a docs-only PR with this review and the F-168 to F-189 numbers (and fix F-187 stale records)? Nothing is committed until you say so.
6. Should I run a Codex-style second pass later with a fresh reviewer (needs your OK for a subagent)?
