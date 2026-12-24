# Review of step 6d (reader fixes after the real run), 11 Dec 2026

Branch reviewed: `claude/fervent-curie-6e1udt` at `5b77709` (6d commits 9872963, bd844b1, 17096e0, report 5b77709; merge a9f724e of main). Reviewer: Claude (independent). Windows numbers are Ed's evidence; everything else I re-ran on Linux. This time I also had **read-only access to Ed's real mod and vanilla files** (folder approved by Ed). I copied 13 PBO files into a scratch folder outside the repo (never committed) and ran Studio's own reader on them. Recommend only; nothing merged, nothing accepted.

## Outcome

**6d works on the real files. I found no blocker and no new fault that affects Ed's use.** On real data it does what the report says: both compressed mods now read and every compressed entry unpacks with a correct checksum; all vanilla weapon configs are now read; the obfuscated mod is reported plainly; the 64-bit number no longer loses a mod. Tests: Linux 1717 passed, 0 failed, 2 skipped; `tsc` clean; Ed's Windows run 1716 passed, 0 failed, 3 skipped (reconciles: one Linux-only permission test). I found one guard with no test (F-094) and three small notes.

**Answer to the builder's question (checksum and distance 0): confirm both, no hard stop.** I recommend Ed says yes.
- *Unsigned checksum.* I checked it myself on the real files: all 16 compressed entries (8 in BetterVendingMachines, 8 in JMC_AreaTriggerEvents) unpack with the unsigned sum and match; the signed sum would have failed on 8 of them. Real data decides it. (The two readings can only differ on a config whose byte total passes 2 billion, which a real config never reaches.)
- *Distance 0 is an error.* A distance of 0 would mean "copy the byte I have not written yet", which cannot be valid; all 16 real entries unpack with this rule, and in my fuzz run of 30,000 damaged copies the rule only fires on damaged data. The other public decoder fills zeros instead. Strict is the safer choice; the worst case is a clear "damaged" message on a file that is genuinely odd.

## What I checked on the real files (Ed's PC, read-only)

| Check | Result |
|---|---|
| Every compressed entry in BetterVendingMachines (8 of 122) and JMC_AreaTriggerEvents (8 of 8) | **16 of 16 unpack and match the unsigned checksum** (58,556 + 33,530 bytes); signed sum would differ on 8 |
| Config files per PBO, counted two ways (Studio's reader; a raw search of the PBO's file table) | weapons_firearms 33, weapons_pistols 15, weapons_shotguns 6: **identical, nothing missed** (1 root stub plus 32, 14 and 5 nested) |
| Run `npm run facts` on 13 real PBOs with Studio's own code | BetterVendingMachines reads (2 configs, 56 items: BVM_ATM and others); JMC_AreaTriggerEvents reads; DCW_HUD gives exactly "This PBO is deliberately protected (obfuscated) by its author. Studio does not read protected PBOs, so any items in it are missing from the facts."; 33 vanilla firearm configs read (AK101, AK74, AKM, SKS, M4, MP5, mosin9130, ...); `AK74 > AK74_Base > Rifle_Base > RifleCore` now chains upward; the unreadable weight is named: `DayZServer/ChelatingTablets: weight` |
| Fuzz: 30,000 damaged copies of the biggest real compressed entry (bit flips, five random bytes, truncations, extra bytes, wrong declared sizes) | **0 crashes**; every failure is the plain "damaged" error; 41 pass (a flipped unused bit in the last flag byte, harmless); 5.8 seconds |
| The other thread's counts (36 nested firearm configs, 15 nested pistol configs) | Both are one too high by my two counts; Studio reads every config entry that is there. Not a Studio fault |

## What I checked in the code
- **Diff read in full** (core: `pbo.ts`, `config.ts`, `facts.ts`; service: `scan.ts`, `run.ts`; both new test files). It matches the report.
- **Decoder:** declared size is the exact output size and is capped at 64 MB; an impossible claim (more than 9 bytes out per byte in) is refused before allocating; input never read past its end, output never written past the size; truncated, short, extra data, distance 0 and bad checksum are all plain errors; a reference before the start reads as spaces (the correction the other thread found).
- **Nested configs:** any depth, case-insensitive, `config.bin` beats `config.cpp` in a folder, sorted, capped at 5,000 per PBO and 256 MB declared per PBO, with a row saying what was skipped. Lookup order: same file, same PBO, same mod, other mods; several definitions at one level are never guessed.
- **Protected PBOs:** any header value "obfuscated" (any case) or a header text over 1,024 bytes.
- **Safety:** still read-only (files opened with `'r'`); only `studio/item-facts.sqlite` is written.
- **Records:** merge of main left no conflict markers and kept the 7c acceptance note. Findings log not edited by the builder (I update it).

## Mutation check (mine, in addition to the builder's 17)
14 further breaks, none in the builder's list: length +2, flag bit inverted, distance shift, config cap off by one, subtype 6 in arrays removed, no row for configs over the cap, unreadable items not listed, "obfuscated" case-sensitive, multi-config count wrong, distance 0 allowed, header value not checked, extra data after the checksum allowed, `.cpp` beating `.bin`, same-file preference removed. **13 caught; 1 not caught: allowing extra data after the checksum (F-094)**, so that guard has no test. The check still works in practice (my fuzz run hit it).

## Claim table

| Claim in report | How verified | Result |
|---|---|---|
| tsc clean; 1716 passed, 0 failed, 3 skipped on Windows | Linux `tsc` clean; 1717 passed, 0 failed, 2 skipped | Confirmed (counts reconcile) |
| 17 mutations caught | Re-ran none of theirs; ran 14 of my own, 13 caught | Confirmed, with F-094 |
| Both compressed mods now read | Real files, Studio code | Confirmed |
| Unsigned checksum settled by the real files; signed differs on 8 | Re-computed on the same 16 entries | Confirmed (1 + 7) |
| 33 vanilla firearm source rows | Counted twice | Confirmed (33 including the root stub) |
| DCW_HUD reported plainly | Real file | Confirmed |
| 51 of 52 mods read; 23,607 items; 5 unresolved bases | Ed's run; cannot repeat without all 48 mods | Accepted as Ed's evidence |
| Items ambiguous: 2,827 in several mods, 859 inside one mod (833 in DayZServer) | Ed's run | Accepted; see F-091 |
| "Red first": 45 failed, 4 passed | History cannot be re-run; mutations show the tests bite | Accepted |
| No studio-gitcfg leftovers | Not re-checked | Accepted |

## Findings

| # | Severity | What | How to reproduce |
|---|---|---|---|
| F-094 | Note (tests) | Nothing tests that extra data after a compressed entry's checksum is refused (breaking the guard passes every test). | `extra-mutations.mjs`, N14 |
| F-095 | Note | Any PBO header text over 1,024 bytes is called "deliberately protected (obfuscated)", even if the file is simply corrupt. The message may blame an author for damage. A genuinely damaged file with a short header still says "damaged". | Code reading |
| F-096 | Note (robustness) | A compressed entry's packed size is not capped before it is read into memory (only the unpacked size is). A hostile PBO could make Studio read a very large block. Real files are far below this and the PBO must really be that large. | Code reading |

Closed by this review: **F-087** (real file: authorID read; CfgMods mod reads), **F-088** (as plain reporting, real file DCW_HUD), **F-089** (16 of 16 real entries; both mods read), **F-090** (real vanilla PBOs; counts match two ways), **F-092** (names the unreadable item, wording split, next-step text; the split-off folders line is covered by tests and not visible in my subset). **F-091 stays open and has grown**: with vanilla fully read, 2,827 + 859 = 3,686 of 23,607 items (15.6%) have a parent defined more than once, and Ed's report says firearms such as AK74, AKM, SKS and Colt1911 are among them. 833 of those are inside vanilla itself, so "vanilla first" alone does not settle it. **F-093** (the "200g" weight) unchanged and open.

## Is 6c ready to accept?
**Yes, with its known limits written down, in my view.** The reader now reads what it was built to read: every config in every PBO, compressed or not, with plain reasons for the one mod it will not read. What is left is not a reader fault:
1. **F-091, which definition wins when a class is defined more than once.** This is the next design decision and the real blocker for classification and balancing, not for 6c. Studio never guesses; it records the class as ambiguous.
2. DCW_HUD (protected by its author), F-093 (one item), encrypted PBOs (none seen).
3. Notes F-053, F-055, F-058 to F-063, F-066 to F-072, F-094 to F-096 do not block.

## Sensible next steps (in this order)
1. **Ed's call:** accept 6c (my recommendation) or ask for more.
2. **Step W3** (already authorised): small, tests and junk-file only, does not touch the reader. It can run now.
3. **F-091 analysis, then a rule.** First a read-only look at which classes are ambiguous and why (I suggest the PC check below), then the owner decides the rule (vanilla first, load order, or `CfgPatches requiredAddons`), then a small step builds it. Not before the analysis.
4. Step 8 and 9 are not authorised.

## PC check for F-091 (read-only; a local Claude Code session can run it)
Open `studio/item-facts.sqlite` read-only and print: (1) the 15 most common parent names among `ambiguous` items, with the mods that define each; (2) for `AK74`, `AKM`, `SKS`, `Colt1911` and `M4A1`: the full `parent_chain`, the class where the chain stops as ambiguous, and which sources define it; (3) of the 833 inside DayZServer, the top 10 class names and the source files that define them.

## Checked / not checked
Checked: Linux `tsc` and 1717 tests; the whole diff; 16 real compressed entries and all real configs of three weapon PBOs; Studio's own scan on 13 real PBOs; a 30,000-case fuzz of the decoder; 14 extra mutations; the other thread's counts; records after the merge.
Not checked: the full 48-mod run (Ed's numbers taken as given); why exactly AK74 and others come out ambiguous (needs his database); the Windows browser suite; run time of the full scan; a fresh second reviewer (no new design, and the real-file checks above replace it this time).
