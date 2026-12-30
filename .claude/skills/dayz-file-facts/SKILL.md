---
name: dayz-file-facts
description: The checked facts about the file formats Studio reads and writes (types.xml, cfglimitsdefinition.xml, areaflags.map, Expansion Market, Traders and zones, the item facts file, BRAZZ & BLOOD's list). Not for the user to run; read it before writing or reviewing code that parses, matches or writes any of these files.
user-invocable: false
---

# What is known about the files

**The real files win.** This page was checked against them on 25 December 2026. The counts are those of `server-copy/` and `reference/`, the copies the tests read. The zip the owner sent that day is newer and differs in four files: `areaflags.map` is only there, `db/events.xml` and `cfgspawnabletypes.xml` have changed, and its `db/types.xml` has 2,082 entries, because the second `tantosword_Simple` is gone. If a file disagrees with it, the file is right and this page needs fixing. Do not guess what is not here: look at the files, or say that it is not known.

This page holds facts, not rules. What Studio may write, and how, is in `CLAUDE.md` (Non-negotiables) and in `docs/records/m1-technical-plan.md`, sections 2, 5, 6 and 7. How items, tiers and prices are worked out is in `docs/research/tiers-and-classification.md`, and its section 7 lists what is not known about how the game behaves. **In milestone 2, read `docs/records/milestone-2.md`, section 4, first:** the owner has since agreed to more kinds of writing than those pages name.

The counts are the owner's files on that day. They help to recognise a file. **Never write a count, a name from a mod, a category or a tier into Studio's code** (D-016): read them from the files.

## Loot: the types files
- **Vanilla `db/types.xml`:** 2,083 entries, UTF-8 with BOM, CRLF, 2-space indent, no newline at the end, 12 different orders of the child elements, 879 entries at nominal 0, flags written `... />`.
  ```xml
  <type name="ACOGOptic">
    <nominal>15</nominal> <lifetime>7200</lifetime> <restock>1800</restock> <min>10</min>
    <quantmin>-1</quantmin> <quantmax>-1</quantmax> <cost>100</cost>
    <flags count_in_cargo="0" count_in_hoarder="0" count_in_map="1" count_in_player="0" crafted="0" deloot="0" />
    <category name="weapons" /> <value name="Tier3" /> ... <usage name="Military" />
  </type>
  ```
- An entry has no more than one `category`, and any number of `value`, `usage` and `tag` elements, including none. 369 vanilla entries have no category and 1,320 have no tier. 129 entries of one vehicle mod have a category with an empty name. What the game does with those is not known.
- **Mod types files** differ from each other. Expect LF or CRLF, tabs or spaces or both, comments between and inside entries, whole entries inside comments, and partial entries. All of the owner's:

  | File | Entries | At nominal 0 | Partial | Names listed twice | Comments | Line ends, indent |
  |---|---|---|---|---|---|---|
  | Vanilla | 2,083 | 879 | 0 | 1 | 0 | CRLF, spaces, BOM |
  | Expansion | 483 | 252 | 87 | 1 | 52 | LF, both |
  | Forward Operator Gear | 2,021 | 2,021 | 0 | 19 | 23 | CRLF, spaces |
  | SNAFU | 472 | 0 | 0 | 2 | 1 | CRLF, spaces |
  | Mega Collectibles | 319 | 0 | 0 | 1 | 2 | CRLF, tabs |
  | MMG Base Storage | 85 | 4 | 28 | 2 | 0 | CRLF, both |
  | DNA Keycards | 53, and 8 more inside comments | 0 | 27 | 2 | 18 | CRLF, spaces |
  | My Delta Force Medical | 31 | 0 | 0 | 0 | 1 | CRLF, none |
  | Basic Chainsaws | 5 | 0 | 0 | 0 | 0 | LF, both |
  | ETMedical | 1 | 0 | 0 | 0 | 0 | LF, spaces |
  | MBM Ford F350 | 136 | 136 | 0 | 0 | 5 | CRLF, both |
  | TP Apoc SUV | 65 | 65 | 0 | 0 | 4 | LF, spaces |
  | TP Apoc Pickup | 54 | 54 | 0 | 0 | 4 | LF, spaces |
  | MBM Apocalyptic PAZ | 32 | 32 | 0 | 0 | 0 | CRLF, tabs |
  | MBM Apocalypse Truck | 10 | 10 | 0 | 0 | 0 | CRLF, tabs |

  Partial: at least one of the eight usual elements is missing. In all but one of them only `lifetime` and `flags` are there. (One Expansion entry misses only `restock`.) Only vanilla has a BOM, and some files end with a newline and some do not.
- **The same name twice** in one file: which entry the game uses is not known. SNAFU also has a pair that differs only in capitals (`SNAFU_AWM_Gun`, `SNAFU_AWM_GUN`).
- **Spelling:** all 319 Mega Collectibles entries say `tier1`, and the limits file defines `Tier1`.
- The `*spawnabletypes*.xml` files use the same `<type>` tag for something else. Studio does not edit them.

## The names the map allows: `cfglimitsdefinition.xml`
- 10 categories (one is custom, `KMUCKeycard`), 3 tags, 30 usages, and the values Tier1 to Tier9 and Unique.
- `cfglimitsdefinitionuser.xml` holds groups under a name of their own: two of usages (`TownVillage` is one) and one of values, `Tier1234`. In a types file a group is written `<value user="..." />`. It is used once in the owner's files, by an entry of MMG Base Storage, and names `Tier67`, which the map does not define.
- **The order of the values matters.** The k-th value is bit k of the map file below (from 0). Never reorder the file.

## Which types files are loaded: `cfgeconomycore.xml`
- Mod types files are listed as `<ce folder="db/mmg"> <file name="..." type="types" /> </ce>`. The reference copy has such lines.
- The owner's file has none, in `server-copy/` and in the zip. So nothing in the owner's files says which mod types files the server loads.
- **Tried on a real server, 30 December 2026** (1.30.164446, Chernarus, one small mod, read from the server's log; details and what was not tested: `docs/records/milestone-2/loot-files.md`, "What is known"):
  - It reads a mod's types file from `mod_loot/<Mod>/<file>` in the mission folder, when a line names it.
  - An item whose only tier the map does not define stays and is placed; the log says `Unknown value`. Where it lies was not checked.
  - The same item in two extra files: the amount in the file whose line stood last counted. In the map's own file and an extra one: the amount in the extra one. No other value was looked at.
  - Not tried: an undefined category or usage, an item with a real and an undefined tier, the same item twice in one file.

## The tier zones: `areaflags.map`
- Little-endian. A header of six 32-bit numbers: cells across, cells down, metres across, metres down, bits per cell, 0. The owner's file says 4096, 4096, 16384, 16384, 16, 0, so a cell is 4 m.
- Then two blocks of 4096 x 4096 16-bit numbers: usages first, then values. 67,108,888 bytes in all.
- In the value block, bit k stands for the k-th `<value>` of `cfglimitsdefinition.xml`. Every cell of the owner's file has exactly one tier, and the last value, Unique, is not used.
- The usage block is empty except for one stray cell.
- **The first row is the south edge.** Column = x / 4, row = z / 4. Checked against the building positions in `mapgrouppos.xml`: read this way, the two smallest zones, Tier7 and Tier6, hold 302 and 229 buildings (the barracks, the prison). Turned over they would hold 8 and 1.
- The known answer: `docs/research/tier-map/deer-isle-tier-counts.json`, with a picture (north at the top). The file is not in `server-copy/`; tests find it packed in `reference/deer-isle-map/`.
- Only this one file has been seen. Any other layout is refused, not guessed.

## Expansion Market, Traders and zones
All are JSON with LF, 4 spaces, no BOM and no newline at the end. Numbers keep their written form (`-1.0`, `75.0`, `10511.400390625`).
- **Market categories** (`Market/*.json`): `m_Version` 12, 67 files, 992 items, 258 of them with `Variants`, 2 with a fixed price. Every item's `SellPricePercent` is -1.
  ```json
  { "ClassName": "fal", "MaxPriceThreshold": 10030, "MinPriceThreshold": 6020, "SellPricePercent": -1.0,
    "MaxStockThreshold": 100, "MinStockThreshold": 1, "QuantityPercent": -1,
    "SpawnAttachments": ["fal_oebttstck","mag_fal_20rnd"], "Variants": [] }
  ```
- **Names:** Market names are in small letters and match the types files only when capitals are ignored: 0 of 992 match exactly, 949 when ignored, 43 not at all.
- **Traders:** `m_Version` 13, 17 files. `Categories` holds texts, `"Name"` or `"Name:3"`. `Items` maps a name to 0 (buy only), 1 (buy and sell), 2 (sell only) or 3 (hidden, or only as an attachment). No positions and no prices.
- **Trader zones:** `m_Version` 6. `server-copy/` has only the World zone (position 7500/0/7500, radius 15000, empty `Stock`). The four other zones in `reference/` have a filled `Stock`, 235 to 2,361 item names in small letters, each with a number.
- **`traders.map`:** one trader per line, parts divided by `|`: class and trader file, position, direction, clothes. Only `reference/` has one: `ExpansionTraderMirek.Weapons|5129.500000 59.479023 7988.390137|94.491951 0.000000 -0.000000|GorkaEJacket_Flat,...`
- **`MarketSettings.json`:** `m_Version` 17, the global `SellPricePercent` (75.0), `Currencies`.

## Item facts: `studio/item-facts.sqlite`
- Written only by `npm run facts`, on the owner's PC, in the **program** folder and not in the data folder. Layout version 3 (`SCHEMA` in `packages/service/src/facts/store.ts`). Everything else opens it for reading only, through `FactsReader`.
- One row per class and section (`CfgVehicles`, `CfgWeapons`, `CfgMagazines`, `CfgAmmo`): what several mods say about one class is already merged into that row. Where they differ, the mod that loads later wins (worked out from `requiredAddons`) and nothing is noted. Only where no order can be worked out is the fact left empty and listed in `conflicts`. So an empty `conflicts` does not mean that all mods agree. Lists that mods add to (`+=`) are put together, unless a later mod sets the whole list. Where mods name different parents and no order can be worked out, `chain_status` is `ambiguous`, with those mods in `ambiguous_mods`, and nothing in `conflicts`. The chain stops at that class: its own `parent` is empty, the classes below it keep theirs but are `ambiguous` too, and all of them lack what they would have copied from further up. `defined_in` lists the places (not the empty declarations, `class X;`). A name has a second row only when it stands in another section too. Lists and records are stored as JSON text. A field that could not be read is named in `unreadable`; an empty field and an unreadable one are different things.
- `CfgVehicles` also holds things that are not items, such as buildings and zombies (F-031). (F-026 in the findings log, "patched classes are separate rows", is from before layout version 3 and no longer true.)
- The owner's file (12 December 2026, looked at on 25 December): 22,677 rows, 8,994 of them with `scope` 2. 51 of 52 mods were read; the one left out is protected by its author. 780 rows are `ambiguous`, 5 `unresolved`, 145 have a conflict. It never goes in this repository.
- **`section` keeps the capitals of the mod's own file:** for example `CfgWeapons` 380 rows and `cfgWeapons` 510. The other sections vary too. Compare it without capitals.
- **`mod` is only the first place in `defined_in`:** not whose values win, and not whose item it is. It is a Workshop number or a folder name. The game's own AKM, M4A1 and SKS carry the number of a mod that changes them, so it cannot tell game items from mod items (48 with `scope` 2 are like that). `defined_in` can: it lists every place, the game's own included. The game's own folders are `DayZServer`, `nasdara` and `sakhal`, and they are among the 52.
- A weapon's `chamberable_from` names ammunition items (`Ammo_762x39`), and for 102 of 862 weapons also a clip, a loader or a quiver (`Mag_CLIP762x39_10Rnd`). Ammunition has `Ammunition_Base` in its `parent_chain`. A magazine's `ammo` names a bullet (`Bullet_762x39`), not the item that goes in.

## BRAZZ & BLOOD's list: `data.json`
- https://brazzblood.github.io/brazz-items/, made by MCCAM. **Never in this public repository**, with credit wherever it is used. Tests find it packed in `reference/brazz-items/<date>/`.
- JSON, about 6 MB, 8,389 items on 18 December 2026. `meta.date` is the date of the list.
- An item: `k` = class name, `n` = the name players see, `c` and `m` = place in the lists `cats` and `mods`, `s` = facts, by place in the list `fields` (for example Rounds, Fire Rate, Damage), each a text.
- **Facts hold the names players see, not class names.** The AKM's Rounds are "7.62x39mm Rounds, 7.62x39mm Tracer Rounds". The class behind such a name is found through `n`, and a name can belong to several items.
- `prices`: class name in small letters to [lowest price, highest price, sell percentage, a stock mark]. The two prices differ for 3,257 of 8,491 names. Some items have a price only here and none among their facts.
- `traders`, `menus` and the sell percentages are in the file too. Studio never uses them.
- It has no tiers, usages or loot amounts, and nothing of Forward Operator Gear.
