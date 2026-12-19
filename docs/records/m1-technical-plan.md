# DayZ Server Studio - M1 technical plan (final)

**Status:** Final plan, prepared by Claude and shown to the owner in chat. **M1 authorised by the owner on 8 Dec 2026, limited to a checkpoint: build steps 1 to 3 only** (section 11), tests first, then stop and report for review before the service API or any screens (see `milestone-plan.md`).
**Sources:** the real files in `server-copy/` (test data) and `reference/expansion-deerisle/` (reference only), the Expansion documentation in `reference/expansion-deerisle/docs/dayz-expansion/`, the charter v1.1, CLAUDE.md, the brief, and the design register v0.8. All owner answers of 8 Dec 2026 are applied.

## 1. Scope
- **Screens:** S-03 Proposals, S-04 Economy, S-05 Traders and S-06 History, all built to v0.8. The older version stamps on the mock-ups are stale labels.
- **Proposals:** manual and arithmetic only. There is no AI in M1.
- **Header widget:** the AI spend widget stays as designed, showing £0.00 of £20.00.
- **Out of M1:** AI, export and the stop-server reminder, subcategories, and the category screen.
- **Test data:** `server-copy/` is test data. `reference/.../traders.map` is the fixture for the positions parser. Real files arrive with the owner's install.

## 2. Writable fields
| File | Writable | Rule |
|---|---|---|
| `types.xml` and mod types files | `nominal`, `min` only | See section 5 |
| Market category JSON | `MinPriceThreshold` and `MaxPriceThreshold` together | Fixed price: both set to the same number |
| `MarketSettings.json` | global `SellPricePercent` | The only sell percentage Studio sets by default |
| Trader JSON | `Categories`, `Items` | What a trader offers; no price fields exist here |
| Trader zone JSON | name, `Position`, `Radius` | `BuyPricePercent` stays 100 unless the owner asks; zone `SellPricePercent` stays -1.0 |
| `traders.map` | positions | Pipe-delimited lines |

Read-only: limits files, `cfgeconomycore.xml`, duplicate entries such as `tantosword_Simple` (a notice, no edit), and files whose `m_Version` is not verified. Verified versions: Market 12, Trader 13, Zone 6, MarketSettings 17. The 43 unmatched market items are warnings only and never block a batch.

## 3. File formats found (from the real files)
- **`types.xml`:** 2083 entries, UTF-8 with BOM, CRLF, 2-space indent, no final newline, 12 child orderings, 879 at nominal 0, flags written `... />`.
  ```xml
  <type name="ACOGOptic">
    <nominal>15</nominal> <lifetime>7200</lifetime> <restock>1800</restock> <min>10</min>
    <quantmin>-1</quantmin> <quantmax>-1</quantmax> <cost>100</cost>
    <flags count_in_cargo="0" count_in_hoarder="0" count_in_map="1" count_in_player="0" crafted="0" deloot="0" />
    <category name="weapons" /> <value name="Tier3" /> ... <usage name="Military" />
  </type>
  ```
- **Mod types files:** LF or CRLF, tabs or spaces, comments (52 in `expansion_types.xml`, 23 in `FOG_Types.xml`, 18 in `TypesDNAKeyCards.xml`), partial entries (27 of 61 DNA keycard types have only `lifetime` and `flags`), and whole sets at nominal 0 (all 2021 in Forward Operator Gear). The `*spawnabletypes*.xml` files use the same `<type>` tag with a different schema and are out of scope.
- **`cfglimitsdefinition.xml` and its `user` file:** 10 categories (including a custom `KMUCKeycard`), 3 tags, 30 usage flags, value flags Tier1 to Tier9 plus Unique, and user groups such as `TownVillage`. Read-only validation lists.
- **`cfgeconomycore.xml`:** the `server-copy/` copy has no `<ce folder=...>` blocks, so it does not say which types files are loaded. The reference copy does (`<ce folder="db/mmg"> <file name="mmg_types_ADMINGEAR.xml" type="types" />`).
- **Market categories:** `m_Version` 12, LF, 4-space indent, no BOM, no final newline, 67 files, 992 items, float-style numbers (`-1.0`, `75.0`), 258 items with `Variants`, 2 fixed-price items.
  ```json
  { "ClassName": "fal", "MaxPriceThreshold": 10030, "MinPriceThreshold": 6020, "SellPricePercent": -1.0,
    "MaxStockThreshold": 100, "MinStockThreshold": 1, "QuantityPercent": -1,
    "SpawnAttachments": ["fal_oebttstck","mag_fal_20rnd"], "Variants": [] }
  ```
- **Traders:** `m_Version` 13, 17 files, `Categories` strings (`"Name"` or `"Name:3"`) and an `Items` map (0 to 3), no positions.
- **Trader zones:** `m_Version` 6. The test copy has only the World zone (position 7500/0/7500, radius 15000, empty `Stock`). The reference zones have a stock map and long floats such as `10511.400390625`.
- **`traders.map`:** pipe-delimited lines, reference only, for example `ExpansionTraderMirek.Weapons|5129.500000 59.479023 7988.390137|94.491951 0.000000 -0.000000|GorkaEJacket_Flat,...`.
- **`MarketSettings.json`:** `m_Version` 17, global `"SellPricePercent": 75.0`, `Currencies`.
- **Join:** market classnames are lowercase and match `types.xml` names only when case is ignored (0 of 992 exact, 949 case-insensitive).

## 4. Architecture (approved)
- **Packages:** `core` (pure TypeScript, no I/O), `service` (Node, current LTS, system `git`, SQLite) and `ui` (React and Vite). There is no `ai` package in M1.
- **Storage:** `studio/` in the repo holds Studio data. `server-copy/` stays pure server files. Pending proposals live in local SQLite. Approved batches and the ledger live in Git.

## 5. Rules decided by the owner
- **`min` when nominal rises from 0:** propose `min = ceil(0.6 x new nominal)`, shown in the before-and-after for the owner to change.
- **All other nominal changes:** `new min = ceil(old min / old nominal x new nominal)`, never above the new nominal, shown for override. Exact integer maths, not floating point. If the new nominal is 0, min is 0.
- **Groups on S-04:** group = `category`, with Tier and Usage as filters. Items with no category go in a group called "No category".
- **Fixed prices:** a price change sets Min and Max to the same number. Zone and item `SellPricePercent` stay -1.0 and zone `BuyPricePercent` stays 100.
- **Variants:** a variant without its own entry follows the base item's price, per the Expansion docs. Only the base entry is written. The before-and-after says how many variants follow, and how many have their own entry and do not.
- **Duplicates and unmatched:** `tantosword_Simple` shows a notice and is not edited. The 43 unmatched market items are warnings only.

## 6. Price mapping (owner-confirmed reading)
| Concept | File | Field | M1 behaviour |
|---|---|---|---|
| Zone buy | `traderzones/<zone>.json` | `BuyPricePercent` | Stays 100.0 unless asked |
| Zone sell | `traderzones/<zone>.json` | `SellPricePercent` (-1.0 = use global) | Stays -1.0 |
| Global sell | `settings/MarketSettings.json` | `SellPricePercent` | The one sell percentage Studio sets by default |
| Item sell | `Market/<category>.json` | `Items[].SellPricePercent` (-1 = use zone) | Stays -1.0 |
| Trader offer | `traders/<trader>.json` | `Categories`, `Items` (0 buy only, 1 buy and sell, 2 sell only, 3 hidden or attachment only) | Editable; no price fields exist here |
| Stock model price | `Market/<category>.json` | `MinPriceThreshold`, `MaxPriceThreshold` | A price change sets both to the same number |
| Stock model stock | `Market/<category>.json` | `MinStockThreshold`, `MaxStockThreshold` | Not touched |
| Stock level | `traderzones/<zone>.json` | `Stock` | Not touched |

- **Sell percentage chain:** item value (if not -1), then zone (if not -1), then global. **Buy percentage:** zone only. **Trader:** controls only which items are offered.
- **Example:** a carbine fixed at 20000 with global sell 65 sells back at 13000 (20000 x 65%).
- **Unverified (GR-027):** whether sell is taken before or after `BuyPricePercent`. It makes no difference at 100.
- **Validation rule:** an item's own `SellPricePercent` has limited precision (bfloat16 per the Expansion docs, about two to three decimal digits). Studio checks that a proposed item-level value is exactly representable. If not, the before-and-after shows the value the game will actually use and requires the owner's confirmation. Zone values are not limited this way, per the same docs. Studio does not set item-level values by default.

## 7. Lossless saving (GR-099)
- **Edit model:** span-based. A new value is spliced into the original bytes. Nothing is re-serialised, so `-1.0`, `75.0` and long floats survive.
- **File profile:** each file records BOM, line endings, indentation, trailing newline and sha256. Format is detected from content, not extension.
- **Checks on every write:** (1) a no-edit write reproduces the original bytes; (2) the byte diff stays inside the approved ranges; (3) the output is re-parsed; (4) the file is read back from disk (GR-049).
- **Write method:** temporary file in the same folder, then rename.
- **Unsafe files:** mixed line endings, invalid syntax, duplicate keys or an unverified `m_Version` make the whole file read-only, with a plain-language reason. Locking is per entry, not per file: a duplicate, partial or odd entry is locked on its own (with a reason) and the rest of the file stays editable (owner answer 9, 8 Dec 2026; wording fixed 9 Dec 2026).
- **Git:** `.gitattributes` (`server-copy/** -text`, `reference/** -text`) is on `main`. Studio also sets `core.autocrlf=false` for the repo (owner-approved).

## 8. Ledger and Git
- **Ledger entry:** item, file, field, old value, new value, source proposal, time, batch, status (in effect, replaced by B-x, rolled back).
- **Where:** one file per batch under `studio/ledger/`, committed with the change.
- **Batch protocol:** (1) check file hashes; if they changed, the proposals are stale (GR-100); (2) "before" commit and tag; (3) write; (4) read back; (5) "after" commit and tag with the ledger; (6) verify the snapshot restores into a temporary folder with matching hashes.
- **Rollback:** a new forward commit that returns the managed paths to the chosen point. The ledger marks the undone batches. A new snapshot comes first and the files are read back after. No reset or force.
- **Conflicts:** two pending proposals on the same field are flagged.
- **Approval screen:** shows the real byte-level before and after. "Apply all approved" uses the same diff.

## 9. Test plan (tests written before code)
- **Round trip:** parse, change nothing, write, require identical bytes, over every real text file.
- **Edit diffs:** random edits whose byte diff must stay inside the target ranges. Cover BOM, CRLF and LF, tabs and spaces, no final newline, comments and partial entries.
- **`min` rule:** raising from 0 gives 60% rounded up; the ratio rule; clipping at nominal; new nominal 0.
- **Rounding:** exact ceil, for example 1.2 x 5 must give 6 and not 7.
- **Prices:** a fixed-price write (Min and Max equal, exact JSON text) and bfloat16 representability.
- **Variants:** the follow count and the own-entry count.
- **Parsers:** `traders.map` parse and write against the reference file.
- **Duplicates and unmatched:** `tantosword_Simple` is not editable; unmatched market items warn without blocking.
- **Loop tests in a temporary Git repo copy:** the full loop, tags, snapshot restore, supersession, stale and conflicting proposals, an interrupted write, hand-edited files, and rollback.
- **Visual checks (later steps):** Playwright screenshots at 2560x1440 for the owner to compare with the mock-ups.
- **Windows run:** needed on the owner's PC before acceptance, for line endings and rename behaviour.
- **Fixtures:** synthetic and labelled as such (GR-033). Real-file tests read `server-copy/` and `reference/` in place.

## 10. Risks
- Lossless editing of mixed formatting in mod files.
- The unverified sell-after-buy order.
- Duplicate `types.xml` entries, where it is unknown which one the game uses.
- No real `traders.map` for `server-copy/`, so only the reference copy tests that parser.
- Install-day facts stay deferred (profile-folder mods load test, ADMParachute with Expansion-Core).

## 11. Build order
1. Tokenizers and profiles, with round-trip tests. **(authorised checkpoint)**
2. `types.xml` and market patchers. **(authorised checkpoint)**
3. Ledger, Git batches and rollback. **(authorised checkpoint)**

**Stop and report to the owner for review after step 3.** The steps below are not authorised until the owner says so.

4. Service API.
5. S-06 History.
6. S-03 Proposals.
7. S-04 Economy.
8. S-05 Traders.
9. Compliance register and owner acceptance review.
