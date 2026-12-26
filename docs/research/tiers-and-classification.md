# Tiers and item classification

Status: agreed by the owner on 9 Dec 2026 (rewritten from the research review document). Binding reference for categories, tiers and prices. If it conflicts with the charter, the charter wins.

This document sets out how Studio will handle Deer Isle's nine loot tiers, uncategorised mod items and item prices, using the owner's real files, web evidence and the brazz-items data. Code work on S-04 stays on hold until the owner authorises it.

## 1. The approach in brief

1. Tiers are places, not quality. Deer Isle has nine tier zones, read straight from the owner's `areaflags.map`. Rarity comes from `nominal` and `min`, set as a separate step.
2. Studio reads each mod's own config files (parent class, slot, calibre, magazines, stats) into an SQLite item-facts table. This is the top-grade evidence and is built into Studio, not a separate app.
3. A mod item gets its category and tier set in this order: copy from its parent item; match its stats to the nearest vanilla Deer Isle item and take that item's tier set; apply the owner's written rules; use web research only for what is left.
4. brazz-items and the FOG wiki are reference data for stats and prices. The owner has given permission to reference and copy parts of brazz-items. It has no tiers, usages or nominals.
5. Prices: import vanilla and Expansion prices first, as proposals. Studio then prices other mods on its own scale. brazz prices stay visible and large differences are flagged. Trader positions are never taken.
6. AI proposes and the owner approves. Low-confidence suggestions are flagged and evidence shows under "Why?". Spend above the GBP 20 cap happens only with the owner's approval.

## 2. Deer Isle's tier zones, decoded from areaflags.map

The file is a 4096 x 4096 grid over a 16,384 m map, 4 m per cell. The header is 24 bytes (4096, 4096, 16384, 16384, 16, 0), followed by two 16-bit planes: a usage plane and a value plane. Every cell in the value plane holds exactly one of nine single-bit values, bit 0 = Tier1 up to bit 8 = Tier9. No cell is untiered, none has two tiers, and the usage plane is empty (one stray cell). This matches the owner's community map. The claim of 15 tiers from another tool is wrong for this file. The decode was done on a copy. The cell counts are in `docs/research/tier-map/deer-isle-tier-counts.json`, with a picture of the zones in `deer-isle-tiers.png` (north at the top). They are the known-good answer for Studio's own decoder to test against. The map file itself (64 MB) is not in the repository.

| Tier | Area (km2) | Where |
| --- | --- | --- |
| Tier1 | 7.9 | South coast |
| Tier2 | 30.4 | South interior |
| Tier3 | 138.7 | Most of the main island |
| Tier4 | 30.5 | North-west islands |
| Tier5 | 38.6 | North areas |
| Tier6 | 0.5 | Small east island |
| Tier7 | 0.07 | KMUC |
| Tier8 | 17.8 | North-east snow island |
| Tier9 | 3.9 | South-west quest area |

An item's tier flags say which zones may spawn it. The building must also match the item's usage and category and offer a valid loot point [6]. Bohemia describes `areaflags.map` as an optional file from the Central Economy Tool that limits loot to places, with `cfglimitsdefinition.xml` defining the names [7]. Deer Isle's author states it uses custom Tier1 to Tier9 assignment [8]. Vanilla data shows military items spread across a band of zones, for example the ACOG optic with Tier3 to Tier9 [10] and the KA-M 30-round magazine [14]. Declaration order in `cfglimitsdefinition.xml` is bit order in the map, so Studio never reorders flags, only appends (reported by the open-source DayZ Loot Run Planner for Chernarus's file, to be confirmed on the owner's). Community tier guides disagree with each other [11][12][13], so the owner's file and image are the authority.

## 3. Evidence sources

| Grade | Source | Gives | Reliability |
| --- | --- | --- | --- |
| A | Mod config read by Studio from the mod files (parent class, slot, itemInfo, attachments, magazines, ammo, weight, size) | Exact classnames and properties | Highest, once the PBO reader works on the owner's mods |
| A | Deer Isle mission files (types, limits, mapgroupproto, areaflags.map) | Valid names, vanilla tier sets, loot-point categories, tier geography | Highest for map decisions |
| B | Mod author files and changelogs [21][22][23]; FOG wiki | Author intent, variants, stats | High for intent; author tiers are written for other maps |
| B | Bohemia wiki and DayZ-Central-Economy repository | File meaning, vanilla types | High, thin on edge cases |
| C | brazz-items, community wikis and databases [24] | Stats, prices, attachments, real-world roles | Useful but uneven |
| D | Hosting guides, AI-generated docs, unsourced AI inference | Explanations | Low, never enough alone |

The web is good for intent and real-world meaning, poor for exact properties and map placement, and never overrides Grade A. A proposal needs two independent sources, or one Grade A or B source, to be high confidence.

### brazz-items, as checked

- It is the BRAZZ and BLOOD Deer Isle item database [1][2]. Their server-side mod writes every loaded item's values to a file, which a script shrinks into `data.json`. The mod itself is not in the repository.
- It holds 8,360 items from 387 mod sources, generated 7 Dec 2026, with about 61 stat fields: buy price, stock, sell percent, damage, fire rate, protection, slots, weight, size, attachments and magazines. 7,514 items have a buy price.
- It has no tiers, usages or nominals, so it is a stats and prices source, not a spawn source. Its default sell percent is 60; the owner's is 65.
- It covers 2,753 of the owner's 6,750 types entries (about 41%):

| Source | Owner's entries | In brazz-items |
| --- | --- | --- |
| Vanilla | 2,636 | 1,584 |
| Forward Operator Gear | 2,113 | 0 |
| SNAFU Weapons | 617 | 597 |
| DayZ-Expansion-Bundle | 581 | 220 |
| Mega Collectibles Pack | 319 | 309 |
| MBM_FordF350 | 136 | 0 |
| MMG Base Storage | 85 | 24 |
| TP_Apoc_SUV | 65 | 0 |
| DNA Keycards | 61 | 19 |
| TP_Apoc_Pickup | 54 | 0 |
| MBM_ApocalypticPAZ | 32 | 0 |
| My Delta Force Medical | 31 | 0 |
| MBM_ApocalypseTruck | 10 | 0 |
| Basic Chainsaws | 9 | 0 |
| ETMedical | 1 | 0 |

- It has no licence file and the site reserves its name and branding. The owner has given permission to use it as reference and copy parts, and Studio keeps credit to it. Asking MCCAM for written permission remains a sensible courtesy.
- Their site code (`maker-engine.js`, `economy-engine.js`) shows a workable method: read PBOs and configs, walk parent chains, group colour variants, copy types entries from a parent, and estimate prices from similar items. Studio's reader is written fresh in TypeScript and uses their code only as a reference.

### What we use from MCCAM's work

| Item | Use in Studio |
| --- | --- |
| BRAZZ Item Database data (`data.json`) | Reference for stats and prices. Parts are copied into an SQLite table as Grade C data, credited to BRAZZ & BLOOD. Permission to reference and copy parts is given by the owner. |
| `maker-engine.js` | Method reference for reading PBO and config files, walking parent chains, grouping colour variants, copying a types entry from a parent and estimating prices from similar items. Studio's reader is written fresh in TypeScript and built into the app. |
| `economy-engine.js` | Reference for scoring items by stats per kind (for example guns by damage and fire rate, armour by protection) and for fairness checks. Informs Studio's pricing tools. Studio uses its own price scale. |
| BRAZZ Item Database dump mod | Not in the repository. Studio's own reader comes first. If it cannot read some of the owner's mods, MCCAM is asked for the dump mod or for a run of it. |

## 4. How Studio assigns tiers

1. **Discover.** Parse the limits files, decode `areaflags.map` into a tier image and compare it with the owner's community image. List the categories, usages and tags that Deer Isle loot points actually use.
2. **Copy from parent.** A variant without its own entry follows its base item's tier set, with the count shown.
3. **Stats matching.** Match each mod item's properties (domain, calibre, armour, slot, capacity, damage) to the nearest vanilla Deer Isle item and propose that item's tier set. This runs once and may be slow; that is acceptable. The match score and the matched item show under "Why?".
4. **Owner's rules.** Editable policy on top, for example large calibres drop the lowest tiers of the anchor set. The tier map image is shown beside every proposal.
5. **Web research** only for the residue, with evidence grades and a confidence level.
6. **Approve by family**, then validate: names exist in exact case, Unique and nominal 0 items are untouched, no item is left without a valid tier, and nothing is reordered.

**Items can have several tiers.** A tier set holds any number of tiers, for example an AKM in Tier3, Tier4, Tier5 and Tier6. Matching to a vanilla item copies its whole set. Rules can add, remove or limit tiers in a set but never force a single tier unless the owner chooses that. The map image shows the full set, and the validator checks that every tier in a set is defined on Deer Isle.

A simple Chernarus-to-Deer Isle crosswalk does not work. Of 1,888 shared classnames, 431 have Chernarus tiers, and only 51 of those are identical on Deer Isle. Many Chernarus tier sets become no tier at all on Deer Isle (for example Tier1+Tier2 becomes none for 51 items). So the vanilla Deer Isle item is the anchor, not a translation table. The 1,320 vanilla entries with no tier tags are also unexplained until the no-tier test is done.

## 5. How Studio handles uncategorised items

1. Extract every classname with parent chain, slot, magazines, ammo, attachments, weight and size. This also finds dead entries.
2. Classify by rules first, for example magazines and ammo to weapons, vest-slot clothing to clothes. Use a category only if Deer Isle loot points carry it.
3. Group families so thousands of items become far fewer decisions (Forward Operator Gear has 2,113 entries).
4. Normalise names to Deer Isle's exact spelling and case. `tier1` is shown with "Change to uppercase to match". Undefined tiers become "unresolved". An empty category name shows as "No category", with an option to add a category.
5. Web research and AI only for the residue.
6. Keep three states distinct: Unique, Unknown, and deliberately unspawned (nominal 0).

Checked in the owner's files:

- **MBM Ford F350:** 129 of 136 entries have an empty category and all have nominal 0. They are deliberate non-loot parts and show as "No category (not loot)".
- **vehiclesparts and lantia:** Deer Isle's loot points carry 10 categories (tools, clothes, containers, weapons, explosives, food, books, industrialfood, lootdispatch, KMUCKeycard) and neither of these. Items in them cannot be placed by category, so Studio warns and does not count them as spawning.
- **Expansion Tier13 (62 entries):** 57 also name other tiers, but all of these numbers are of an older Deer Isle, so they are translated to today's (26 Dec 2026). 5 have Tier13 only and cannot spawn naturally.

## 6. Prices

- Import vanilla and Expansion prices first as proposals labelled with their source and date. Studio prices other mods with its own scale, with the brazz price shown for reference and large differences flagged.
- Sell percent is the item's own value if not -1, then the zone's, then the global value. Buy percent is zone only. Prices are fixed (min equals max).
- Trader positions are reference only. Hand-set and formula prices are not distinguished.

## 7. Engine behaviour still to be tested

None of this is documented by Bohemia in the sources found. All stays provisional until the install-day tests.

| Question | Best answer | Evidence |
| --- | --- | --- |
| Is `tier1` the same as `Tier1`? | Probably not; treat names as case-sensitive. Reports mention unknown-value errors and Expansion capitalising a name [15]. | Moderate. Normalising is harmless either way. |
| Undefined tier or category (Tier13, vehiclesparts) | The flag cannot be used. Reports differ: rejected, restocking stops, or the economy fails to load [16][17]. | Weak to moderate, conflicting. Never write undefined names. |
| vehiclesparts | Bohemia's Chernarus limits have no such category [18]. | Moderate. |
| No tier at all | Conflicting: spawns in all zones, or in none [19]. | Conflicting. Test. |
| Empty category name | No source. Likely deliberate non-loot. | None. Nominals checked, test anyway. |

Custom types files are registered through `cfgeconomycore.xml` [20]. After editing types or `areaflags.map`, delete the stored types files so the economy re-initialises [8].

## 8. Existing tools

Bulk types editors exist [25][26][27][28][29][30][31], as do validators [16][32] and the Central Economy Tool [33]. None translates tiers between maps or classifies items from evidence, so Studio's approach fills a gap. The ghosthex DayZ Studio reads Deer Isle zones [9][34] and has a similar name, which is not a problem but worth knowing. A community Expansion Deer Isle repository sets MMG types for military and all tiers except 2 and 3 [36]. No Deer Isle types files were found for FOG, Mega Collectibles, MBM, MMG or DNA Keycards.

## 9. Taxonomy

Bohemia publishes no category, subcategory and family taxonomy; the engine only knows the Central Economy category. The config class hierarchy is stable [37][38][39][40][41]. Studio uses two layers: Layer 1 is the category Deer Isle defines and its loot points carry. Layer 2 is Studio's own descriptive tree (domain, subtype, family) derived from config. Subcategories are Studio-only filters.

## 10. Keeping decisions across mod updates

Studio keeps a ledger of approved decisions keyed by classname, mod and a hash of the mod's entry. On a mod update it re-reads the config and reports changes (D-018). Unchanged items carry over, new items are queued and changed items are flagged. Results go to a Studio-owned types file registered in `cfgeconomycore.xml`, not into mod files.

## 11. Confidence levels

- **High:** Grade A evidence and the stats match agree.
- **Medium:** Grade A plus one Grade B or C source, or the match and the parent differ by one zone.
- **Low:** AI inference with only Grade C or D evidence, or conflicting sources.
- **Unknown:** no usable evidence; leave unspawned and flag.

## 12. Open items for the owner

- Decide the 5 Expansion entries that have only Tier13: give them real tiers or leave them as non-loot.
- Authorise step 6c (the mod config reader into SQLite) when ready. It runs on the owner's PC because the mod files are not in the repository.
- Not yet known: whether the owner's mods' PBO files can be read, and the Mega Collectibles lowercase `tier1` check (started, not completed).

## 13. Install-day tests

1. Case test: two items identical except `tier1` and `Tier1`; check logs and which spawns.
2. Undefined flag test: one item with Tier13 and one with category vehiclesparts; check logs and that other loot still spawns.
3. No-tier test: an item with a usage and no tier; check a low and a high zone.
4. Empty category test: only if any nominal is above 0.
5. Clear stored types files after economy edits, and test on a copy.
6. Check the Expansion Deer Isle mission template for Tier13 [15].

## Sources

1. brazzblood.github.io: https://brazzblood.github.io/
2. BRAZZBLOOD/brazz-items: https://github.com/BRAZZBLOOD/brazz-items
3. Steam Workshop, BRAZZ & BLOOD mod pack: https://steamcommunity.com/sharedfiles/filedetails/?id=3503948286
4. BRAZZBLOOD/brazzblood.github.io: https://github.com/BRAZZBLOOD/brazzblood.github.io
5. BattleMetrics server listing: https://www.battlemetrics.com/servers/dayz/33270715
6. DayZ Wandering Bot, tiers: https://dayzwanderingbot.com/crafting?tab=tiers
7. Bohemia wiki, CE setup for custom terrains: https://community.bistudio.com/wiki/DayZ:Central_Economy_setup_for_custom_terrains
8. Deer Isle Workshop change notes: https://steamcommunity.com/sharedfiles/filedetails/changelog/1602372402?p=8
9. ghosthex DayZ Studio alpha.8: https://github.com/ghosthex-dev/dayz-studio/releases/tag/v0.1.0-alpha.8
10. DeepWiki, Deerisle-Stable: https://deepwiki.com/johnmclane666/Deerisle-Stable
11. Northmen Deer Isle guide: https://thenorthmendayz.com/deer-isle-guide/
12. Tactica Deer Isle guide: https://tactica-deer-isle-guide.vercel.app/
13. DayZ Outland zones and loot: https://dayzoutland.com/zones-loot/
14. MyDayZ DB, KA-M 30rd magazine: https://db.mydayz.eu/weapons/attachments/magazine/30rd-ka-m-mag/
15. Expansion missions commit: https://github.com/ExpansionModTeam/DayZ-Expansion-Missions/commit/11cd19f6d463faf1d71fb91ec597d6d434a837c1
16. dzpage CE Doctor: https://dzpage.com/en/ce-doctor
17. dzservers types.xml guide: https://dzservers.host/articles/guides/dayz-types-xml-loot-economy-editing/
18. Bohemia Chernarus cfglimitsdefinition.xml: https://github.com/BohemiaInteractive/DayZ-Central-Economy/blob/master/dayzOffline.chernarusplus/cfglimitsdefinition.xml
19. StarDZ DayZ Modding Wiki, loot economy: https://stardz-team.github.io/DayZ-Modding-Wiki/en/09-server-admin/04-loot-economy
20. Bohemia wiki, CE mission files modding: https://community.bistudio.com/wiki/DayZ:Central_Economy_mission_files_modding
21. SNAFU Weapons_XML: https://github.com/SNAFU-Mods/Weapons_XML
22. Steam changelog 2443122116 p4: https://steamcommunity.com/sharedfiles/filedetails/changelog/2443122116?p=4
23. Steam changelog 2443122116 p3: https://steamcommunity.com/sharedfiles/filedetails/changelog/2443122116?p=3
24. DayZ Fandom, weapons project: https://dayz.fandom.com/wiki/DayZ:Projects/Weapons
25. Nexus DayZ mod 16: https://www.nexusmods.com/dayz/mods/16
26. Snow811 Dayz_Types_Editor: https://github.com/Snow811/Dayz_Types_Editor
27. DZconfig: https://dzconfig.com/
28. jj-mods tools: https://jj-mods.com/tools
29. dzpage types editor: https://dzpage.com/en/types-editor
30. DayZ File Toolbox: https://www.dayzfiletoolbox.com/
31. DayZ Loot Editor: https://dayzlooteditor.com/
32. Agentic-Z pull 109: https://github.com/DayZ-n-Chill/Agentic-Z/pull/109
33. Coconote CE tool notes: https://coconote.app/notes/fc8c247b-17da-4596-b8f3-a63cd72b1e4c
34. ghosthex DayZ Studio: https://github.com/ghosthex-dev/dayz-studio
35. Streamline Servers, Deer Isle and Expansion: https://billing.streamline-servers.com/knowledgebase/4400/How-to-install-Deerisle-and-Expansion-mods.html
36. Andrew-InTheBox Dayz-Expansion-DeerIsle: https://github.com/Andrew-InTheBox/Dayz-Expansion-DeerIsle
37. StarDZ clothing mod tutorial: https://github.com/StarDZ-Team/DayZ-Modding-Wiki/blob/main/en/08-tutorials/11-clothing-mod.md
38. StarDZ custom item tutorial: https://stardz-team.github.io/DayZ-Modding-Wiki/en/08-tutorials/02-custom-item
39. DayZ Scripts Wiki, weapons config: https://rogersau.github.io/DayZ-Scripts-Wiki/data-config/weapons.html
40. ravmustang class dump, dz config: https://github.com/ravmustang/DayZ_SA_ClassName_Dump/blob/master/CurrentConfigs/dz/config.cpp
41. ravmustang class dump, vests config: https://github.com/ravmustang/DayZ_SA_ClassName_Dump/blob/master/CurrentConfigs/characters_vests/config.cpp
