# Review of the real 6c run on Ed's PC (11 Dec 2026)

Evidence reviewed: the two summaries Ed pasted (run 1: mods folder only; run 2: mods folder plus the vanilla `DayZServer` folder) and his `git status` (clean). Code: `claude/fervent-curie-6e1udt` at `41c19d3` (unchanged since the W2 review, so the Linux test result there stands: 1668 passed, 0 failed, 2 skipped; I did not re-run it). I have no access to his mod files or his `studio/item-facts.sqlite`, so everything below is either proven from the summaries and the code, reproduced on synthetic bytes, or marked as a question for his PC. No paid or outside connector was used. Public files (GitHub, scratch folder, never committed) were read for the format checks. Recommend only; nothing changed in the app.

## Outcome

**The reader works on a real 48+ mod install and is safe: it read 49 of 52 mod folders, wrote nothing but its own database, and left the working copy clean.** I would not call 6c finished yet. Two real faults and one unexplained gap showed up, and each one is the sort of thing only real files reveal:

1. **Studio cannot read 64-bit whole numbers in a binary config (F-087). This is a Studio fault, proven.** The "unknown value type (6)" in Collectibles_13CiaInk is almost certainly this. One such number makes Studio throw away the whole config, and here the whole mod. Three independent public parsers list subtype 6 as a 64-bit integer.
2. **Studio refuses a PBO whose header holds a long text value (F-088). The limit is Studio's own and is stricter than the format.** I reproduced the exact message. Whether DCW_HUD actually has such a header is not proven; it needs one look at the first bytes of that file.
3. **Compressed configs cannot be read (F-089).** Known limit, not a fault: 2 files (BetterVendingMachines is a whole mod, JMC_AreaTriggerEvents is one file in a mod that was otherwise read).
4. **The vanilla firearm and animal base classes are not found even with the vanilla folder added (F-090). Unexplained.** It is not Studio skipping a file: I ran a real vanilla `AK74` config through Studio and `AK74_Base` resolves. So those vanilla PBOs most likely never reached Studio. I need a few read-only facts from his PC.

## What the numbers say

| | Run 1 (mods) | Run 2 (+ vanilla) | Reading |
|---|---|---|---|
| Mod folders found / read / not read | 49 / 46 / 3 | 52 / 49 / 3 | The extra 3 are `DayZServer` itself and its 2 sub-folders. The same 3 fail both times. |
| Config files read | 436 | 579 | 143 vanilla configs read. |
| Classes read | 33,117 | 195,249 | |
| Items with facts | 6,034 | 12,858 | 6,824 vanilla items added. |
| Unresolved parent classes (items) | 150 (5,937) | 26 (325) | Vanilla fixed 5,612 items. 325 still stop at a missing base. |
| Items with a parent defined in several mods | 96 | 934 | Not guessed (F-026). See F-091. |
| Items with a value Studio could not read | none listed | 1 | Not named in the summary (F-092). |

Run 2 reads the vanilla game as one mod called `DayZServer`. 16 vanilla PBOs had no config (data only, normal). The summary is internally consistent (52 = 49 + 3, read + not read adds up, same 3 failures both runs).

## The three unreadable mods and the one unreadable file

| Mod | Studio's message | What it really is | Studio fault? |
|---|---|---|---|
| 2777701910 BetterVendingMachines | config.bin stored compressed | The PBO packs its config with the game's compression ("Cprs") | No, missing feature (F-089) |
| 1602372402 JMC_AreaTriggerEvents (one file; mod otherwise read) | same | same | No, missing feature (F-089) |
| 3413437705 Collectibles_13CiaInk | config.bin unknown value type (6) | Subtype 6 is a 64-bit integer, which the format allows | **Yes (F-087)** |
| 3649982364 DCW_HUD | a name in the header never ends | Studio's header read gives up at 1,024 bytes without a terminator, for values as well as names | **Probably (F-088), unproven for this file** |

### F-087 proof (type 6)
- Three unrelated public parsers agree: Derapifier.kt in LeMyst/enforce-script-intellij ("Value and array element subtypes: 0 string, 1 float, 2 int32, 3 nested array, 4 a bare word, 6 int64"), arma3-mcp `rapify.ts` ("Subtype 6 is uncommon but load-bearing"), and dayzmake (`Int64Entry`).
- I built two tiny binary configs (one number, one array element) holding a 64-bit value and ran them through `parseConfigBin` on the build branch: both fail with exactly Ed's message ("unknown value type (6). It is damaged or newer than Studio understands."). See `int64.mts`. The message is also wrong for a valid file.
- Not proven: that Collectibles_13CiaInk's config holds an int64 and nothing else wrong. It is the only reading I can find that fits the message. A repaired reader and a re-run would settle it.

### F-088 proof (header)
- The reader (`packages/core/src/pbo.ts`) reads each header key and value as a text string and stops with "never ends" past 1,024 bytes. I built a PBO with one header value of 100, 1,000, 1,100 and 5,000 bytes: the first two read, the last two fail with "far too long" and "never ends (the header properties)" (`hdr.mts`). The format has no such limit.
- Not proven: that DCW_HUD's header has a long value rather than being truly damaged or a different layout. The first few hundred bytes of the file would tell (see the PC checks).

### F-089 (compressed)
Public readers exist for this (LZSS-style: dayzmake `lzss.rs`, the Bohemia CWR source `pbo.rs`, hemtt, Citadel tools). A decoder is a contained piece of work. It must not guess: tests need a real compressed sample, and Ed has one (BetterVendingMachines) that he can use on his PC without committing it.

## F-090: why the vanilla weapon bases do not resolve
- The unresolved bases in run 2 are mostly vanilla firearm bases (`AK101_Base`, `AK74_Base`, `AKM_Base`, `Colt1911_Base`, `SKS_Base`, `Mosin9130_Base`, and so on), plus `Animal_CanisLupus`, `Animal_GallusGallusDomesticus` and `Flaregun`. Run 1 and run 2 show the same counts for them (AK74_Base 24, AK101_Base 12), so the vanilla firearm items were not added in run 2 at all.
- A public dump of a vanilla `weapons_firearms/AK74/config.cpp` (ravmustang/DayZ_SA_ClassName_Dump) defines `class AK74_Base: Rifle_Base` inside `cfgWeapons`. I ran that file through Studio's own parser and fact builder: `AK74_Base`, `AK74`, `AKS74U` and their colours all appear and chain to `AK74_Base` (`ak.mts`). So Studio handles a real vanilla firearm file and does not skip it.
- Therefore the vanilla firearm and animal PBOs did not get into the scan. Possibilities to separate on his PC: they are not in `DayZServer\addons` on his install, they sit in one of the 2 "folders that look like mods" that were split off, or a config problem was dropped. I cannot tell which from the summary alone. The read-only questions are in the PC checks.
- This matters: firearms and ammo are the items whose facts (ammo, magazines, attachments) the classification step needs.

## F-091: 934 items whose parent is defined in several mods
Studio never guesses between two definitions of the same base class (F-026), so these items have an incomplete chain. Run 1 had 96; adding vanilla raised it to 934 (7% of items), most likely because many mods re-declare vanilla base classes. It is not a fault, but it needs a rule before classification uses facts (vanilla first? load order? `CfgPatches` requirements?). I cannot see which bases from the summary; the PC checks ask for the top ones. This is an owner decision later, not now.

## Safety and cleanliness
Read-only confirmed in code: the scanner opens files with `openSync(path, 'r')`; the only writes in the facts code are creating `studio/` and the database inside it. Ed's `git status` was clean, which fits (the database is git-ignored). I cannot see his mod folders' timestamps; the code says nothing there was changed.

## Findings

| # | Severity | What | How to reproduce |
|---|---|---|---|
| F-087 | Should fix | Binary configs with 64-bit integer values (subtype 6) fail to read; the message wrongly calls the file damaged. A mod whose only config has one is lost. | `int64.mts` |
| F-088 | Should fix (likely) | PBO header text longer than 1,024 bytes (name or value) makes the whole PBO fail with "never ends"; the format has no such limit. Whether DCW_HUD hits it is unproven. | `hdr.mts` |
| F-089 | Feature gap (known) | Compressed ("Cprs") config entries cannot be read: 2 files in Ed's real mods. | Ed's run |
| F-090 | Must understand before accept | Vanilla firearm, animal and flare-gun base classes stay unresolved even with the `DayZServer` folder scanned; Studio parses a real vanilla firearm file correctly, so the vanilla files likely never reached it. | Ed's run; `ak.mts` |
| F-091 | Note (design) | 934 items (7%) have a parent defined in several places and no chain; needs a rule (load order / required addons) before classification. | Ed's run |
| F-092 | Note (summary text) | The summary says "1 item with values Studio could not read" without naming it; the "2 folders that look like mods" are not named; the compressed and type-6 messages do not say what to do. | Ed's run |

Closed: none. F-053, F-055, F-058 to F-063, F-066 to F-072 stay open and are still not blockers.

## Can 6c be accepted?
Not yet. The reader is safe and mostly right on real data (about 99.9% of config files and 49 of 52 mod folders), which is a good result for a first real run. But two of the four failures are Studio's own limits (F-087, probably F-088), one is a missing feature on a mod Ed may care about (F-089), and the vanilla firearm gap (F-090) must be understood, because firearms are the first thing balancing needs. I recommend accepting 6c once: F-087 and F-088 are fixed, F-090 is explained and either fixed or accepted by Ed, and the run is repeated with the failures gone or explained. F-089 (compression) can be accepted as "not yet" if Ed does not need BetterVendingMachines for the first server; it would then be listed as a known gap.

## Order of next steps (recommendation)
1. **Now, no authorisation needed: read-only checks on his PC** (below). Takes minutes and decides what the fix step has to cover.
2. **Step 6d (reader fixes), then re-run `npm run facts`:** F-087, F-088, F-092, whatever F-090 turns out to need, and the compressed-config decoder (F-089) if Ed wants it in this step. Tests first, with a real compressed sample verified on his PC.
3. **Step W3** (junk files, test isolation; already authorised to run after the real run) afterwards. It does not touch the reader, so it neither blocks nor depends on 6d; running it second keeps the reader fix small and the real re-run quick.

## PC checks (read-only, nothing committed)
Everything is read-only. Ed's local Claude Code session can do them; none may change any file except printing.
- A. First 300 bytes of `3649982364\Addons\DCW_HUD.pbo` as readable text and hex (header only).
- B. In `<steam-library>\steamapps\common\DayZServer`: list the top-level folders and files, and the names of the PBO files in `addons` that contain `weapon` or `animal`.
- C. From `studio\item-facts.sqlite`: the `mods` row for `DayZServer`; the `config_sources` rows with `weapon` or `animal` in `source_file` (status and error); the 2 folders that were split off; the 10 most common parent names in items whose `chain_status` is `ambiguous`; which item has unreadable values.

## Checked / not checked
Checked: both summaries and their arithmetic; reading code for write calls; the exact error paths for type 6 and the header (reproduced with synthetic bytes); three public parsers for subtype 6; a public vanilla firearm config through Studio's real parser and fact builder; the existence of public decoders for compression.
Not checked: the real mod files, the real database, the real vanilla install (not available to me); whether Collectibles_13CiaInk really contains an int64 and DCW_HUD really has a long header value; the code test suite (unchanged branch); a fresh second reviewer (no code changed in this round, so I did not repeat it).

## Owner decisions, 11 Dec 2026 (after this review)
- F-089: the compressed-config decoder goes into step 6d (owner: "yes").
- PR for this review approved for merge (owner: "yes").
- Step 6d itself is **not authorised yet**: it waits for the owner's read-only check results (A, B, C above), then a prompt is written and the owner authorises it.
- Step W3 stays authorised to run after 6d (see `step-W3-authorisation.md`).
