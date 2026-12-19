# 3. The nine new screenshots: screen-by-screen evaluation and a blended layout spec (second pass)

Redone in depth on 16 Dec 2026. Recommendations only; nothing is authorised, built or committed. Mock-ups of the blend are in `/mnt/project-files/mockups/blend-16dec/` (four 2560 x 1440 pictures plus their HTML, built on the approved v0.9 stylesheet, all numbers are sample values and each picture says so).

## 0. Could I see them, and what are they?
Yes, all nine load and are readable at full size: 02 Simple Economy, 03 Intermediate Economy, 04 Advanced Economy, 05 Mod Management, 06 Trader Overview, 07 Pricing and Stock, 08 Item Assignment, 09 Review and History, 10 Install and Operate. There is no 01 (Home or Main). They are AI-generated pictures of one product, so some numbers disagree with each other (see section 9). I treated them as layout and wording ideas, not data.

Compared against: v0.8 binding screens, v0.9 Economy and Proposals look (approved for look only, on hold), Traders layout A (seven mock-ups from 15 Dec, `/mnt/project-files/mockups/trader-redesign/`), the built screens' control list (`docs/design/v0.9-draft/control-trace.md`, 57 rows) and the real Expansion files in `server-copy/`. Charter checked: D-001 to D-031, GR rules in CLAUDE.md (nothing hard coded, never touch the live server, nominal 0 never skipped, round up, AI proposes and owner approves, £20 cap, dark and 2560 x 1440 only, cross-links labelled unproven).

## 1. What the real files can and cannot back (the test every control must pass)
Checked in `server-copy/mods/DayZ-Expansion-Bundle`:
- **Market item** has only: ClassName, MaxPriceThreshold, MinPriceThreshold, SellPricePercent, MaxStockThreshold, MinStockThreshold, SpawnAttachments, QuantityPercent, Variants. **Market category** (67 files) has DisplayName, Icon, Color, IsExchange, InitStockPercent, Items.
- **Trader file** (17 files, for example `Weapons.json`) has: DisplayName, MinRequiredReputation, MaxRequiredReputation, RequiredFaction, RequiredCompletedQuestID, TraderIcon, Currencies, DisplayCurrencyValue, DisplayCurrencyName, UseCategoryOrder, **Categories** (a list such as `"Vehicle_Parts:3"`; 69 of 81 have no number, 12 have `:3`) and **Items** (class name to a number). So "a trader profile" in the images = one trader file, which is one shared list used wherever that trader stands.
- **Zone** (`traderzones/World.json`): m_DisplayName, Position, Radius, BuyPricePercent, SellPricePercent, Stock. Only the World zone exists in the working copy.
- **Not found anywhere in the market, trader, zone or settings files:** restock interval, stock variance, a condition (wear) price table, buy-only or sell-only switch, global price multiplier, per-trader resale percentage, per-location overrides, black-market flag.
- `traders.map` (positions) is read by the built Traders screen but there is no traders.map in the working copy, so positions in the images are demo data.
- Types: 2,083 items in the real `types.xml`; category, tier set and usage are read; locked entries exist (partial entries, Unique, nominal 0 rules).
Rule used below: **ADOPT** = backed by files and the charter; **ADAPT** = good idea, change the wording or mechanics; **LATER** = valid but needs a new write kind, a new decision or an AI milestone; **DROP** = conflicts with the charter or has no file behind it.

## 2. Global shell (all screens)
| Image control | Verdict | Spec |
|---|---|---|
| Header: logo and "Server Configuration & Management", project pill with dropdown | ADAPT | Keep v0.9 side-bar brand plus "Deer Isle Hardcore PvE". Drop the dropdown and **New project** (one owner, one server; multi-project is a data model the brief never asked for). |
| "Local (Secure)" and "AI Connected" pills | DROP | Decorative claims (GR-027, GR-098). Keep the real **AI spend £x of £20.00** meter from v0.8 and v0.9 (D-007, D-021). |
| Notification bell with 3 | ADAPT | The side-bar **Review and History** badge already carries the open count (v0.9 row 3). No bell. |
| Settings gear | LATER | Needed for the folder paths and the AI key eventually; not M1. |
| Top tab strip (Overview, Mods, Loot & Economy, Traders, AI & Loadouts, Missions & Events, Map & Tiers, Activity) | DROP for now | Duplicates the side bar; Missions, Loadouts, Survival are out of scope. Keep the side bar only. "Map & Tiers" returns when O-016 (tier map) is designed. |
| Side bar groups Home, Mods, Gameplay (Central Economy, Loot & Spawns, Traders & Economy, AI Loadouts, Missions, Map, Survival), Review & History, Install & Operate | ADAPT | Side bar: Home, Mods, Mod settings, Economy, Traders, Review and History, **Export and Validate** (replaces Install & Operate). Unbuilt items shown greyed (current behaviour). No Gameplay group until there are 3+ gameplay screens. "Loot & Spawns" duplicates Economy. |
| "Development Progress M1 to M7, 29%" panel | DROP | Invents milestones (the plan defines M1 only, M2+ "not planned") and shows false progress. |
| Breadcrumb "Gameplay > Central Economy" | ADOPT | Cheap orientation, helps the Economy and Traders sub-views. |
| Title banner with forest photo | DROP | Asset we do not own, decoration over data at 2560 x 1440; v0.9 look is restrained. |
| Right panel "AI Advisor / Economy Advisor / Mod Insight" with Analysis, Recommendations, Quick Actions | ADAPT | Keep as the **"How this works"** panel (already built, DV-048) with three fixed sections: arithmetic rules, checks before sending, "Why?" placeholder for the AI milestone. Recommendations and Run AI Review only when AI exists, with cost, sources and confidence. |
| Sticky bottom action bar | ADOPT | Already built (the "Send N changes to Proposals" footer). |

## 3. Central Economy (images 02, 03, 04) against the built Economy
What exists: item list from the real types file, nominal and min boxes, min rule, chips (Group, Tier, Usage) now folding under "Show filters" (v0.9), search, unsent-edit protections, 0 to 999 limit (L-01). What is deferred: percentage targets (R-018, D-009).
**Mode switch Simple | Intermediate | Advanced** (ADOPT, it is D-009 made visible). Today's built list becomes **Advanced** unchanged; its controls and messages (control-trace rows 1 to 45) stay exactly as approved.

### 3.1 Simple (image 02)
| Image control | Verdict | Spec |
|---|---|---|
| Tile row: Total Entries 2,083, Configured 2,042 (98%), Protected 41, Tiers detected, Pending changes 18, Last indexed | ADAPT | Tiles: **Items in this file** (real count), **Locked** (the existing locked-entry count), **Tiers used** (from cfglimitsdefinition), **Unsent changes**, **Nominal total now to after**. Drop "Configured %" (no meaning in the files) and "Last indexed" (there is no index to age; show the types file name and its modified time instead). |
| Global Percentage Adjustment slider +20% with Preview Adjustment | ADAPT | D-009: each category target is independent (100% = today's amount). A global control exists only as **"Set every category to ___ %"** that fills all category sliders (visible, editable afterwards). It must not stack with the categories (the image says "relative to global", which multiplies and hides the result). |
| Category sliders Weapons, Clothing, Tools, Medical, Ammo, Food & Drink | ADAPT | Groups come from the types file's own categories (D-016), never a fixed list. Steps are whole percent, range limited to results within 0 to 999 (L-01). A box beside each slider for typing. |
| Table with Category and Tier pill (single), Availability "World, Mission, Trader", Status Reviewed | ADAPT | Show the **tier set** (O-015) not one tier. "Availability" (where the item comes from) is not in types.xml; drop until a reader provides it (the mission and trader parts are in other files). Status uses our real states (Ready to send, Locked, No change, In Proposals P-xxxx). |
| Suggestions (3) with chevrons ("Increase Weapons by +15-25%") | LATER | AI advice. Needs the AI milestone and must show cost and sources. Not before. |
| Quick Actions: **Apply Recommended Changes**, Review Pending Changes, Check Tier Balance, Find Duplicates | ADAPT | "Apply" becomes **Send N changes to Proposals** (the owner approves, D-020 only after review). **Find Duplicates** is real value: the real files have 28 duplicate types names (step 8 note); keep as a read-only report. **Check Tier Balance** is a count per tier (arithmetic), later. |
| Search, Category, Tier, Availability, Status filters, Columns, Filters | ADAPT | Already built (chips, search, Show filters). **Columns** chooser is new; low value now. |
| Pagination 1 to 417 of 2,083 | DROP | The built list is one scroll with group headings and 2,083 rows redraw only the edited row (measured in 7c); paging would break "edited rows stay visible". |
| Row checkboxes and a ⋮ menu | ADAPT | Checkboxes only if a bulk action needs them (bulk is the percent controls). No menu yet. |

### 3.2 Intermediate (image 03)
| Image control | Verdict | Spec |
|---|---|---|
| "Category adjustments are relative to baseline" note | ADOPT | Use our wording: "100% = today's nominal". Baseline = what the file holds now (not a vanilla value) unless the owner sets a baseline (D-012, later). |
| Active category card: Weapons with 7 subcategories and per-subcategory sliders (Rifles, Carbines, SMGs, Shotguns, Pistols, Snipers, Launchers) | ADAPT | Subcategories are **Studio-only filters** (CLAUDE.md): never written to a types file. They come from the taxonomy in `docs/research/tiers-and-classification.md` (not hard coded by name). A percentage on a subcategory applies to the items classified into it; items with no subcategory stay in the category's "Other" row. Needs the classification step (O-011) first, so **Intermediate is blocked on classification**; Simple is not. |
| "Preview (Other Category)" Medical card | ADAPT | Collapsed category cards; one open at a time. |
| Table columns Icon, Classname, Display name, Subcategory, Tier, Nominal, **Adjusted**, **Change**, Source, Status | ADAPT | Columns: Item, Tiers, Nominal now, **New nominal** (editable, shows "3.75 rounded up" under it), Min (computed), Status. **Source** (Vanilla, Expansion, CUP) is real: the facts database knows each item's mod; adopt later. Icons and display names: LATER (icons live in packed textures; display names need stringtable parsing). |
| Quick actions Apply Category Changes, Preview Change Impact, Reset Category to Baseline, Compare with Medical | ADAPT | **Preview** is built into the table (the New nominal column), so no separate button. **Reset category** = set the slider back to 100%. **Compare** LATER. |

Arithmetic spec the build must test (the images get this wrong: +40% on 8 shows 11, +10% on 12 shows 13, but 11.2 and 13.2 round up to 12 and 14):
- New nominal = ceil(nominal x (100 + p) / 100). Always round up. Nominal 0 stays 0 and is listed, never skipped.
- Min: raising nominal from 0 proposes min = ceil(60% of new nominal); otherwise keep the existing min-to-nominal ratio, ceil, never above nominal; always shown for the owner to change.
- Locked and partial entries are not changed; the count is shown.
- Result outside 0 to 999 (L-01) refuses the row with the existing message.
- Percent targets and totals show before and after, and the sum of rounding drift is displayed ("+3 from rounding up").

### 3.3 Advanced (image 04)
| Image control | Verdict | Spec |
|---|---|---|
| Dense table with Nominal, Minimum, Restock, Lifetime steppers | ADAPT | Today's list. **Restock and Lifetime** are real types.xml fields but **M1 writes only nominal and min** (CLAUDE.md). Show them read-only (greyed) now; making them editable is a new write kind needing its own authorisation and DV. |
| Tag column (Meta, Silent, HighTier, Camo) | LATER | Free tags are Studio-only metadata and need storage; no decision yet. |
| Lock icon per row, Protected 41 | ADAPT | We already have "Locked" with the reason. |
| **Change Inspector** (Overview, XML (Full), Diff, References, History(3)) with Pending Edits (Exact Changes) and an XML diff in red and green | **ADOPT, best idea in the set** | It is the same data as Proposals' "Exact file change" (DV-011: bytes 120 to 122, text around). Put it under the table for the selected row: Overview (class, tiers, usages, locked reason), Diff (red and green of the exact bytes), History (ledger entries for this item, from the real ledger). References (where else the class name occurs) LATER. |
| Protected Overrides box: Preserve protected fields, Lock restock & lifetime, Inherit from base (mod), Override scope | DROP/LATER | Fields with no rule behind them yet. "Preserve" is simply what the patcher does (it changes only the digits of nominal and min). |
| Validation panel: No XML errors, No duplicate classnames, Protected overrides valid, N pending changes | ADOPT | Real, cheap checks we already run in the patcher; fill in the "Check before sending" section of the right panel. |
| Bottom bar: Add Entry, Bulk Edit, Import / Sync, Export, Validate, **Stage Changes (18)** | ADAPT | **Add Entry** (insert a type) is a new write kind (O-008): LATER. **Import / Sync** LATER. **Export** moves to Export and Validate. Stage Changes = **Send to Proposals** (our staging is Proposals then Apply). |

Mock-up: `1-economy-intermediate.png`.

## 4. Mods (image 05) against D-016, D-025 and what exists
Built: nothing on screen; the facts reader exists (49 of 52 mods read, 12,858 items). v0.8 has S-02 Mods and S-02b Mod import (never built).
| Image control | Verdict | Spec |
|---|---|---|
| Sub tabs: Installed Mods (8), Discover Mods, Dependencies, Configurations, Load Order, Mod Sets | ADAPT | **Mods in your folder**, **Dependencies**, **Config files** (this is the **D-025 mod health view**: broken files, mods with no files). Drop Discover. Load Order and Mod Sets: read-only advice only (Studio does not start the server). |
| Tiles: Installed, Discovered 27, Dependencies 12 (10 met), Config Files 26 (6 generated), Unknown files 3 | ADAPT | Real numbers from the reader: mods read (49 of 52), items found, **mods not read** with the reason (2 compressed, 1 obfuscated DCW_HUD: already a recorded finding), unresolved classes, ambiguous classes (780, 777 are "Man"). "Generated" and "Unknown files" need a definition we do not have yet. |
| Table: icon, name and author, Source (Steam Workshop / CF / GitHub, "Authorized"), Version, Dependencies 5/5, Config files, Unknown, Status (Compatible / Review needed / Needs dependency) | ADAPT | Columns: Mod (folder name; the real name only if the mod's own file states it), Items, Config files read, Problems, Status from our own checks. **Source and "Authorized"** and popularity: DROP (needs the internet or Steam scraping; D-025 says workshop dates "only if easy"). Version: only if the mod's meta file states it. |
| Install Mod(s), Update All, Check Dependencies, Discover New Mods, Sync Configurations, Validate Setup, **Harmonise & Apply (8)** | mixed | **Install, Update, Discover: DROP** (Steam does that; the workshop folder is guard-protected and D-026 says Studio never touches the live server). **Check Dependencies / Validate**: ADOPT as read-only checks. **Sync Configurations**: that is D-018 (re-read config after a mod updates, report changes, then suggest). ADOPT as "Re-read mods" = `npm run facts` with a before/after change report. **Harmonise & Apply**: LATER, it is the baseline-copy feature (D-012). |
| Mod Insight panel: SNAFU Weapons v1.9.6, Research & Readiness, "Baseline Harmonisation Readiness 96%" | LATER | AI text and a made-up percent. Show per mod: facts read (classes, items, parents), problems, the "unresolved parent" counts. |
| Auto-sort (dependencies) toggle | DROP | Would imply Studio edits load order; it does not. |
Mod names in the images (SNAFU, FOG, DNA Keycards, VPPAdminTools, Windstrides, Base Building Plus) are demo only; nothing may be hard coded (D-005, D-016).

## 5. Traders: images 06, 07, 08 against layout A and the real trader files
### 5.1 What layout A already settles (15 Dec decisions)
Tree of zones and traders on the left, one list per trader on the right, tick-list "+ Add items", default price = price on file, positions typed by Ed, sell-back stays global, nothing written until Send then approve.

### 5.2 Trader Overview (image 06)
| Image control | Verdict | Spec |
|---|---|---|
| Tiles: Trader Profiles 5, Physical Locations 6, Shared Inventory Enabled, Shared Pricing Enabled, Location Overrides Supported, World Loot Allowed | ADAPT | Tiles: **Zones**, **Traders in zones**, **Items offered here**, **Sell-back %** (global, you set it), **Unsent changes**. The "Enabled/Supported/Allowed" tiles are statements about features, not data: drop. |
| Trader profiles list (Main, Vehicle, Boat, Helicopter, Black Market) with Shared Inventory / Shared Pricing tags | ADAPT | This **is** the model: a trader file is one shared list used at every position (D-023: main traders share prices). Show it as the layout A tree, and add the line **"also used at N other positions"** under the trader name. "Shared Pricing" is not a setting; it follows from the file. |
| Physical Map Locations table with coordinates and a Deer Isle map picture | ADAPT | The **coordinates table** (name, trader file, x y z) stays: positions are typed by Ed and never invented (D-023, DV-042). The map picture needs a map asset we do not have; the only map Studio can draw is the tier-zone picture from `areaflags.map` (O-016). LATER. |
| Trader System Rules strip, Architecture Overview flow | DROP | Explanatory art; the "How this works" panel does this in words. |
| Recommendations ("10 to 15% price increase on high-tier weapons") | LATER | AI advice. |
| Quick Actions: Edit Trader Profiles, Manage Locations (Map), Review Pricing & Inventory, Check Economy Balance, Run AI Balance Review | ADAPT | = layout A's tree, "+ Add zone", and the footer. Balance check LATER. |
| Black Market tile "specialist and restricted equipment, not available at other traders" | ADOPT as a concept | D-023. Mechanically it is a trader file whose items are not in the others. The screen shows **"also on: Main, Boat"** per item in the Add dialog (done in mock-up 3) so exclusivity is visible and Studio does not need a flag. |

### 5.3 Item Assignment (image 08) against "+ Add items"
This is the strongest Traders idea. It is a four-step flow (target trader, assignment type, scope tree, item table) with an **Assignment Review** (selected, already assigned, new, resulting total) and per-row result chips (Will Assign, No Change, Protected). Adopted in a shrunk form:
- Step 1 (target trader) is the layout A selection; the dialog opens already "adding to" that trader with a "+ also add to another trader" link (layout A, kept).
- Step 2 (assignment type: category, subcategory, mod, individual) collapses into the scope tree's checkboxes: ticking a category adds all its items; ticking a subcategory adds its items one by one (layout A decision); "By mod" lists the mods read from the folder (the facts data), not a fixed list.
- Step 4 table: Item, Source mod, **Price on file**, Result chip. Chips: Will add, Not ticked, **Already on this trader**, **Also at <other trader>**, Protected (locked or currency).
- **Assignment Review panel** (adopt as is): Ticked N, Already on this trader N (skipped), Protected N, New total N. Plus "Players may" (Buy and sell, Only buy from trader, Only sell to trader; the number after the colon in the file written in words) and "Starting price" (Use price on file, or one price for all).
- **"Include future matching items automatically"**: DROP. It writes rules for items that do not exist yet; Studio would have to apply them on each mod update (D-018 says re-read and report, then suggest). Offer as a suggestion after a mod re-read, never automatic.
- **"Exclusive to Trader"** toggle: becomes a read-only "also at" indicator, as above. Making an item exclusive means removing it from other trader files: a bulk write, shown as separate proposals if ever added.
- Buy / Sell toggles (Enable Purchases, Enable Sales): ADAPT to the "Players may" dropdown (the file's `:N` mode).
Mock-up: `3-traders-add-items.png`.

### 5.4 Pricing and Stock (image 07)
Seven blocks on one page. Control by control against the real files:
| Block | Verdict | Why |
|---|---|---|
| Pricing Controls: Global Price Multiplier, Buy Price Adjustment, Sell Price Adjustment, Resale Percentage | ADAPT | A bulk **Price adjustment %** exists already (DV-045 to DV-052: base is the middle of Min and Max, rounded up, sets Min = Max). **Sell-back** is the global SellPricePercent (item, zone, then global; the zone's BuyPricePercent is the buy side). "Resale Percentage 60%" per trader does not exist; it is the global sell percentage. |
| Condition-Aware Pricing (Pristine 1.00x to Ruined 0.40x) | **DROP** | Not in any real file; would be invented. If Ed has seen it in-game (a mod, or a newer Expansion), tell me which and I will check the real files before design. |
| Stock Policy: Unlimited / Managed (Base stock, Restock amount, **Restock interval 30 min**, Stock variance +-20%), Buy-Only, Sell-Only | ADAPT, mostly DROP | Real stock fields: **Min and Max stock threshold per item**, **InitStockPercent per category**, QuantityPercent. No interval or variance. A Stock tab limited to those three is buildable (DV-038 deferred it). Buy-only/sell-only = the `:N` mode. |
| Item Comparison: Price Harmonisation (vanilla item vs mod equivalent, price delta %) | LATER | Needs item matching (O-014 pricing engine) and the stats from the facts database. A real, valuable feature, but a separate milestone. Keep the idea: show it as proposals with the rule used and the evidence (CLAUDE.md "cross-links are unproven advice"). |
| Category Pricing (grouped multipliers and stock policy per category) | ADAPT | = bulk adjustment over ticked categories (built in step 8: it changes every item it can, shows "Min to Max, base, new price" per item before anything is sent). The per-category "Stock Policy" column is the stock thresholds above. |
| Mod-Level Pricing Overrides (SNAFU 1.05x / 0.60x; Apply to All items / Weapons / Vehicles) | LATER | A bulk tool by mod; needs the mod to be read per item (facts data has it). Valid, but a later step and it must write fixed prices item by item. |
| Item Exceptions (individual buy, sell, stock) | ADOPT | = the per-item Price box in layout A (and the per-item sell percentage with its bfloat16 check, DV-045). |
| Black Market Policy and Exclusivity (price premium +150%, resale 40%, exclusive items only) | LATER | A bulk rule built on the above, with each result shown. Not a setting. |
| Economy Impact footer (Avg buy price +6.8%, Avg sell -11.2%, stocked items, high-value items) | ADAPT | Plain counts of changes and the average price change of what is about to be sent. Cheap and honest. |
| Sub tabs Overview, Pricing & Stock, Categories, Mod Overrides, Item Exceptions, Policies; top tabs Traders, Item Assignment, Pricing & Stock, Locations & Access, Profiles, Import/Export | ADAPT | Two tabs only, as built: **What it sells** and **Prices**, plus a **Zone and positions** tab. **Locations & Access**: the real "access" fields are MinRequiredReputation, MaxRequiredReputation, RequiredFaction and RequiredCompletedQuestID on the trader file (read-only line in the right panel in the mock-up; editing is LATER). Profiles and Import/Export: DROP. |
Overall: **do not build image 07's page**. It repeats the density that failed the 8b click-through, and about half its controls have no file behind them. Take Item Exceptions, bulk price adjustment, sell-back, and the impact footer.

### 5.5 Blended Traders screen (spec)
- **Left**: tree of places (zones, traders under them, "+ trader", "+ Add zone"), the World-zone note, "Other trader files not placed in a zone: N".
- **Top**: tile row (zones, traders in zones, items offered here, sell-back %, unsent changes).
- **Centre**: trader header with "also used at N other positions" and **+ Add items**; category rows (name, count, Buy-and-sell mode, "Price for all", Remove) that expand to items with a price box and "was N"; single items at the bottom.
- **Right** "How this works": selling back example, **This trader today** (currency, reputation limits, faction, quest: read-only), "Not in this version".
- **Footer**: "N changes ready · Undo last" and Send.
- **+ Add items** opens the three-panel dialog of 5.3.
Mock-ups: `2-traders-main.png` and `3-traders-add-items.png`.
Still open from the 15 Dec design: adding and removing zones and traders from Studio (layout A has the buttons; images 06 and 08 do not), subcategory handling, exact Git error text.

## 6. Review and History (image 09) against Proposals + History
| Image control | Verdict | Spec |
|---|---|---|
| Grouped Change Approvals: cards Economy, Traders, Mods, AI Research with status (Needs Review, Approved, Staged, Draft) | ADAPT | Tiles per group (Economy, Traders; Mods later), counts by status, using our real statuses (Ready, Approved, Needs confirmation, Conflict, Stale, Applied, Restored). No "AI Research" group until AI exists. This satisfies O-006 (grouped bulk review). |
| Alert cards: External File Changes, Stale Drafts, Protected Exceptions, Linked Gameplay Impact | ADAPT | **External file change** (stale: the file changed since the proposal was made, already a status), **Stale**, **Locked items touched**, **Conflicts**. "Linked impact" is advice, labelled unproven. |
| Change History table (CH-1784 ...) with Group, Summary, Items, Status, By, Date | ADAPT | = Proposals (P-numbers) and History (batches B-numbers). One table with both, filterable; "By" is always the owner (no multi-user). |
| Comparison Preview tabs Summary, Economy (4), Traders (1), Files (1) | ADOPT | Our Proposals panel (exact file change) grouped by file; keep the byte-position lines. |
| Cross-System Impact Summary (Economy Impact Medium, Trader Impact, Mod Impact, Gameplay Impact High) | LATER | Ratings are AI-style judgement; if shown they must say "advice, unproven" and show how they were worked out. |
| Recommendation card ("Approve with changes") | DROP | The app does not approve; the owner does. |
| Strip Review → Approve → **Stage → Deploy**; "Stage Approved Changes (12)", **Deploy to Server** | DROP the last two | D-026. New strip: **Review → Approve → Apply** (writes the working copy, Git commit before and after = the GR-098 snapshots) **→ Export** (copy by hand, stop-the-server reminder). Button "Approve N selected" as built (DV-015). |
Mock-up: `4-review-and-history.png`.

## 7. Install & Operate (image 10) → Export and Validate
Whole page conflicts with D-026 as drawn. Keep, rename and shrink:
| Image block | Verdict | Spec |
|---|---|---|
| Deployment Target (Local Machine), Access Local-Only / Home Network / Secure VPN, Deployment Preview cards | DROP | Not in the brief; D-002/D-003 (SFTP only a possible later feature). |
| Start Server, Stop Server, Launcher Status, Server Status (Uptime, Players 6/60, FPS 50, Tick 50), Runtime Logs (live), Live Server Test, Diagnostics (CPU, memory, disk, network) | DROP | The app never starts, stops or watches the live server (D-026, guard hook). |
| Installation & Deployment steps (Prepare, Install SteamCMD, Deploy Server, Apply Mods, Configure, Validate), Installation Journal | DROP | SteamCMD login must never be committed or used; install is the owner's job. |
| Startup Checks, Validation Summary (Binaries, Mod integrity, Configuration, Economy classnames, Network ports, Permissions) | ADAPT | A **read-only Validate** of the working copy: XML and JSON parse, duplicate class names, every tier and category defined, market and trader cross-references, protected files unchanged. Ports and permissions: DROP (live server). |
| Backup & Restore (Create Backup Now, Restore from Backup, Manage Backups), Rollback / Recovery (Rollback to Previous Build, Recovery Mode, Rebuild Deployment) | ADAPT | Already built in History: Git snapshots and rollback to a chosen batch (D-019). Show them here too as links; "Create Backup Now" = a Git tag. |
| (missing in the image) | **ADD** | **Export**: the list of files changed since the last export (from Git), a copy-ready folder, and the **stop-the-server reminder** (D-026 requires it at export). |

## 8. Where the new images beat the approved designs, and where they lose
Win: mode switch; tile row; Change Inspector; validation panel; grouped approvals; Assignment Review counts; the idea of profile and locations; the right panel structure; breadcrumbs.
Lose: they assume a different product (a deployment and live-ops console plus mod manager) where the approved product is an editor of a working copy; they hide the min rule and nominal-0 rule; they show one tier per item; they invent file features; the density of 07 and 10 repeats the 8b problem; decoration (photo banner, map, icons) competes with data.

## 9. Real mismatches found in the images (so they are not copied)
Demo numbers disagree: 8 installed mods vs your 48; Install says 2,382 classnames, Economy says 2,083; "Unknown Files 3" and "0 Unknown Files" on the same page; M2 ticked as done in "Development Progress"; rounding down in Economy; "Tier 4" for M4A1 where the real item carries a set of tiers.

## 10. Blended layout spec in one page
- **Shell:** v0.9 dark look; side bar (Home, Mods, Mod settings, Economy, Traders, Review and History, Export and Validate); AI spend meter; breadcrumb; right panel "How this works" 640 to 700 px; sticky footer.
- **Economy:** tile row; mode tabs Simple / Intermediate / Advanced; Show filters; percent sliders per real category (Simple) and per subcategory (Intermediate, after classification); today's list as Advanced with a Change Inspector (Overview, Diff, History) under it; validation in the right panel; footer Send to Proposals. Restock and Lifetime read-only.
- **Traders:** layout A with tile row, "also used at N positions", Add-items dialog with Assignment Review, "This trader today" panel, Send footer. No condition pricing, no restock interval, no buy-only toggle.
- **Review and History:** group tiles, one table (proposals and batches), exact file change, Review, Approve, Apply, Export strip.
- **Mods:** health view (folders read, items, problems, unresolved, mods not read), dependencies, config files, re-read with change report; no install, update or discover.
- **Export and Validate:** read-only validation, backup and rollback links, Export list with the stop-the-server reminder.
- **Dropped everywhere:** Deploy, Start/Stop, VPN and LAN, New project, bell, Missions and other tabs, progress panel, photo banner, "AI Connected", live logs, auto-apply.

## 11. Order of build (rough, relative; each is its own authorisation)
1. Records: write the blend (this file) into the repo design register as v0.10 draft, decide Traders. 2. Shell and v0.9 restyle plus Traders layout A (they share the stylesheet). 3. Economy mode tabs, tile row and Simple percent (round-up arithmetic tests). 4. Change Inspector. 5. Review and History grouping. 6. Export and Validate. 7. Classification, then Intermediate. 8. Mods health view. 9. Stock tab (min/max thresholds and InitStockPercent only). 10. Pricing engine and price harmonisation. AI features last.

## Decisions for Ed
1. Approve the blend in section 10 as the direction (layout A for Traders, v0.9 look, the borrowed parts listed). Mock-ups are in `/mnt/project-files/mockups/blend-16dec/`; say which parts to change.
2. Confirm the drops: Deploy and Start/Stop, VPN and LAN, mod install, update and discover, New project, bell, Missions and other tabs, progress panel, photo banner, "AI Connected" pill, live logs. (My rec: all dropped.)
3. Economy percentages: independent per category with the global control only filling all sliders. (Rec yes.)
4. Intermediate (subcategory) mode waits for classification (O-011): OK to build Simple first? (Rec yes.)
5. Is "condition-aware pricing" or a "restock interval" something you actually see on your server? If yes, name the mod or Expansion version so I can check the real files. (Rec: leave out until proven.)
6. "Include future matching items automatically" and "Exclusive to trader": leave out (suggest-only after a mod re-read). (Rec yes.)
7. Map picture on Traders and item icons: skip for now. (Rec yes.)
8. Was image 01 (Home) meant to be sent? Do you want a Home design in the blend?
9. Should Export and Validate (with the stop-the-server reminder) be part of M1? (Rec yes: D-026 requires the reminder.)
