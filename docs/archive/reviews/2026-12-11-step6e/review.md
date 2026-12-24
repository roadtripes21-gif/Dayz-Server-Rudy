# Review of step 6e (effective classes, F-091) - 11 Dec 2026

Reviewer: independent review thread. Build head reviewed: `7fb4a85` on `claude/fervent-curie-6e1udt`. I recommend; the owner decides. Nothing here is merged or accepted.

## Acceptance checklist (written first, from `docs/records/step-6e-decisions.md` and the authorisation)
| # | "Done" means | Source | Result |
|---|---|---|---|
| 1 | Several definitions of one class become one effective class (props combined, `+=` appended, nested classes merged) | Decision 1, rule A | Met (code + real files) |
| 2 | Only a property with different values is a conflict; the rest of the class stays readable | Decision 1 | Met (tests, X5, X7) |
| 3 | Order comes from CfgPatches `requiredAddons` (transitive); no order = flagged, never guessed | Decision 1 | Met (M5, M6, M9, M10) |
| 4 | Nothing about mods or items hard-coded | Charter GR-026; CLAUDE.md | Met: `grep` of the diff shows no mod, item or map names in `src` |
| 5 | One step, schema change accepted | Decision 2, 4 | Met: schema 3, `defined_in`, `conflicts` |
| 6 | The facts database is changed only by `npm run facts`; never deleted by opening, closing or starting the app | Owner condition, 11 Dec | Met in code and tests; see below |
| 7 | Result does not depend on read order | Brief | Met (reverse order on 104 real configs: identical hashes) |
| 8 | Nothing outside scope touched (classification, prices, screens, F-093) | Authorisation | Met: diff is `facts.ts`, `run.ts`, `scan.ts`, `store.ts`, tests, docs |

## Part A: runs
- `npm ci`, `npx tsc --noEmit -p .`: clean.
- `npx vitest run` (Linux): **54 files passed, 1 skipped; 1774 passed, 0 failed, 2 skipped.** Windows (yours, reported): 1773 / 0 / 3. The one-test gap is the Linux-only permission test, as in W3. No `studio-gitcfg-*` folder left behind.
- Builder's 18 mutations: I ran `docs/records/step6e-mutations.mjs` myself: **18 of 18 caught**, tree left clean.
- A trial merge of this branch with current `main` (which now holds PR 25) has no conflicts.
- Browser suite not run: no screen changed.

## Part B and C: what I tried
1. **Real vanilla and Expansion files (the proof that matters).** I copied the real PBOs through the read-only folder access (`dta/bin.pbo`, the vanilla `dz`, `sounds_hpp`, firearms, pistols, shotguns, melee, magazines, optics and others, plus the Expansion skins, override and gravecross PBOs; nothing committed) and ran the 6e merge on all 104 configs in them (`real-files-6e.mts`):
   - `Rifle_Base` is now one class built from three real definitions (dz full definition, the Expansion `inventorySlot +=` patch, the sound patch), with no conflict, and its slots come out `Shoulder, Melee, ExpansionHands` (the append is kept).
   - `AK74` and `AKM` resolve down to `Weapon_Base`, with weights 3070 and 2140 read, and both carry the appended slot.
   - `MeleeDamage` resolves through `Bullet_Base` (the F-091 example with three definitions above it).
   - Reverse read order gives identical hashes for all 1,062 items.
2. **Their numbers** (3,686 down to 780 ambiguous, 145 items in conflict, 693 merged classes, 5 unresolved) come from your PC run, which I can't repeat. Reported, not verified. The subset above agrees in kind with them.
3. **Man (777 items): investigated, see the decision below.**
4. **Own mutations** (X1 to X8, `extra-mutations-6e.md`): 7 of 8 caught. **X2 not caught**: removing the cost cap changes no test result (F-100).
5. **The database, the owner's condition.** `grep` for `DatabaseSync`, `FactsStore`, `FactsReader` across `src`: the facts file is touched only by `facts/store.ts` and `facts/run.ts`; the only other SQLite user is the batch history store, a different file. The reader opens read-only and refuses a missing file or another schema without changing it; the writer drops old tables inside the rebuild transaction, so a failed rebuild leaves the old data. Mutations M13 to M16 and M18 break exactly these and are caught. `studio/item-facts.sqlite` is git-ignored. Nothing in the service reads the database yet, so starting and stopping the app cannot touch it.
6. **Second pass without the report** (fallback allowed by step 18: diff, CLAUDE.md and the charter only, looking for faults): found F-101 (vanilla loses to mods only by luck of `requiredAddons`) and the cost-cap gap; nothing that breaks a recorded decision.

## Claim table (their report)
| Claim | Verified by |
|---|---|
| 24 + 13 new tests; 1773 passed Windows | Linux 1774 passed with same files; Windows reported only |
| 18 of 18 mutations caught | Ran it: yes |
| Unordered definitions flagged, not guessed | M6 caught; real `Man` stays flagged in my run |
| Result independent of read order (all 24 orders) | Test exists; I also reversed 104 real configs: identical |
| Reader read-only; file byte-identical after open/close; failed rebuild keeps rows | Tests + M13..M16, M18 |
| 500-definition cap | Test + M8 |
| Cost cap (4,000,000) | **No test** (they say so; X2 confirms) |
| Real run: 3,686 to 780, 145 conflicts, 5 unresolved | Reported, not verified (PC run) |
| Five chains (AK74, AKM, SKS, M4A1, Colt1911) resolved | AK74, AKM re-run by me on real files; SKS, M4A1, Colt1911 reported only |
| "Red first" | Weak by their own words: code was written before tests; core red 24 of 24 only because of a missing export (F-103) |

## The decision they asked: `Man` (777 items)
**What the real files show**
- `dta/bin.pbo` (the engine's base config) defines `Man: All` with 50 properties. It has an empty CfgPatches, so no addon name for anything to require.
- The vanilla `dz.pbo` re-opens `Man` as `Man: AllVehicles` (10 properties) and `AllVehicles: All` (7 properties). Its patch `DZ_Data` requires nothing (`requiredAddons[] = {}`). So no file anywhere puts the two in order, and flagging is what rule A says.
- `AllVehicles` holds only: `htMin, htMax, afMax, mfMax, mFact, tBody, driverFreelook`. **None of these is a fact Studio reads.** Both chains end at the same `All`.
- The 777 are survivors, zombies and animals (descendants of `Man_Base`), not trader or economy items.
- Experiment: I treated `bin.pbo` as loaded before everything and re-ran the 104 real configs. Ambiguous items went 42 to 0 (the subset I have; 777 on your PC). The only facts that changed were an empty `capacity.itemsCargoSize` (from `All`) on 42 items and `scope` on 5 items. These come from `All`, which both parents reach, so the same values would appear whichever parent the game actually uses.

**Options**
- **A. Leave `Man` flagged (my recommendation).** No guessing, nothing to build or review. Cost: 777 non-item classes show as "ambiguous" and miss two engine-default facts from `All`. I'd revisit only if the classification screen ever needs those classes.
- **B. A config with no CfgPatches counts as the engine base.** Resolves all 777. It is a general rule about how the engine loads, and I can't prove that from the files, so it would be labelled unproven. In the 104 files only `bin.pbo` has no CfgPatches, but I can't see your whole mods folder. If you pick B, the builder must first count how many other configs without CfgPatches define item classes, and stop and ask if there is any.
- **C. Do not decide; mark both parent chains as equal when they give identical facts.** More code than the problem is worth.

**BoxCerealCrunchin (3)** and **eAI scope (126)**: leave flagged. The first is a mod re-parenting a vanilla food; the second two AI mods that don't require each other.

## Findings
- **F-091: closed as a design question.** The merge is shown working on real vanilla and Expansion files (Rifle_Base, AK74, AKM, MeleeDamage). Residual items are listed as F-101 and the Man decision. The big numbers (3,686 to 780) rest on your PC run.
- **F-100 (note, tests).** The merge-cost cap (4,000,000) has no test; removing it passes every test (X2). The 500 cap is tested. Reproduce: `extra-mutations-6e.md`.
- **F-101 (note, design).** 19 of the 145 conflicts are vanilla against a mod (NBC hood, jacket, pants, gloves `itemSize`; FAL_Base `magazines`; ScientificBriefcase). They arise because the mod's patch doesn't list the vanilla patch in `requiredAddons`, so no order exists. In the game vanilla loads before mods, which would settle most of them, but that is not shown by any file I have, so I'd leave them flagged. The other 126 are the two AI mods. Reproduce: report's conflict table.
- **F-102 (note).** The `Man` decision above (777 items). Reproduce: `man-definitions.mts`.
- **F-103 (note, process).** Tests were written after the code; the "red first" evidence is weak. Same as earlier steps; no action unless the owner wants it.
- **M-35 (my miss).** Rule A said "no order means flagged", and my 6e prompt did not check the engine base config (`bin.pbo` has no CfgPatches). So 777 classes stayed unordered. Found only in this review, on the real files.

## Not checked
- The full-folder real run (needs your whole mods folder; I only have the PBOs I copied). Their figures are unverified by me.
- Windows run by me. Browser suite. A fresh-agent second reviewer (fallback used).
- Time and memory on a hostile mod with hundreds of huge definitions (the cost cap, F-100).

## Owner PC test (5 minutes, optional)
1. From the project folder: `npm test`. Expect all green.
2. Run `npm run facts -- <your two folders>` and read the summary: expect about 22,677 items, 780 ambiguous, 145 in conflict.
3. Run it a second time. The numbers should be identical, and the file `studio\item-facts.sqlite` should still exist after you close everything.
4. Start and stop the app (`npm start`, then close it). Check the file's date did not change.

## Recommendation
Accept 6e after step 3 above, leave `Man`, `BoxCerealCrunchin` and the AI conflicts flagged, and move on. Steps 8 and 9 stay unauthorised.
