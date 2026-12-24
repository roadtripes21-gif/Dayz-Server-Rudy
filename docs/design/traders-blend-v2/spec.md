# Traders screen: approved blend v2 (binding spec)

Approved by the owner on 16 Dec 2026 ("so much better, across the board"). Layout A (15 Dec) in the v0.9 look (D-030), with the Item Assignment flow borrowed from the other-AI images. Mock-ups in this folder: `2-traders-main`, `2b-traders-expanded`, `3-traders-add-items`, `4-review-and-history`, `1-economy-intermediate` (each .html and .png). Analysis: `docs/archive/reviews/2026-12-16/03-new-screenshots-evaluation.md` (section 5.5 and 10). Sample data only. D-026 applies: working copy only. Mock-up wording is a guide; the builder shows exact text for the owner's check (GR-007).

## Traders main (2 and 2b)
- Left: tree of Places. Zone, then traders under it, each with its item count. "+ trader" under a zone, "+ Add zone" at the bottom. A note counts trader files not placed in a zone, and says the World zone is a note, not a trading place.
- Header tiles: Zones, Traders, Items offered here, Sell-back (global, owner sets), Unsent changes.
- Right: the chosen trader's categories. Columns: Category, Items, Players may (Buy and sell, Only sell, Only buy as the real files allow), Price range, Remove. "Single items" is one row listing loose items. A green dot marks an edited row. Clicking a category opens its items (2b): Item, Mod, On file, Price (typed, fixed, Min and Max equal), Players get back with the level that supplied it (item, zone, global), and a dashed "Suggested (later)" column that is not in the build.
- "Set all prices by a percentage" with Preview (the step 8 tool, rule from F-123: middle rounded up, 100 % = off).
- Side panel: "Selling back" explanation, "This trader today" (currency, reputation, faction and quest as read from the file), "Not in this version" (stock levels and price suggestions).
- Bottom bar: "N changes ready", Undo last, "Send N changes to Proposals". Nothing is written until approved.
- Variants without their own price follow the base item and the count is shown (owner rule, 8 Dec 2026).

## Add items (3), four steps
1 choose the traders (several at once, including files not in a zone), 2 choose a category (or a mod, read from the folder; subcategories are Studio filters and tick one by one), 3 tick items (Will add, Not ticked, Also at, Already on this trader; Tick all, Tick shown, Clear), 4 review (ticked, to how many traders, already there and skipped, protected; counts before and after; Players may; Cancel). Items go in under their own category; prices are set afterwards on the main screen. "Nothing changes until you press Add, then Send."

## Review and History (4, unchanged)
Grouped approval (Economy, Traders), counts for Needs review, Ready, Stale, Conflicts, Locked, a list with P-numbers and B-numbers, the exact file change, a cross-system advice line labelled unproven, and Review, Approve, Apply, Export steps. No Deploy or Stage. Export is by hand with the stop-the-server reminder (D-026).

## Economy intermediate (1)
Simple, Intermediate (percent per category and subcategory), Advanced (every item). A category row; per-subcategory percent sliders; "Set every category to" fills all sliders and does not stack; an items table with tiers, nominal now and new, computed min with the rounding shown, and status; "Check before sending". Percentages are independent per category (D-009). Simple is built first; Intermediate waits for classification.

## Not in the spec (dropped, 16 Dec)
Deploy, Start/Stop, VPN and LAN, mod install, New project, bell, Missions tabs, progress panel, photo banner, "AI Connected", live logs, condition pricing, restock interval, auto-include, exclusive-to-trader, map, icons. Home screen later.

## Build notes
- Engine and API: the step 8b code on `claude/step8b-trader-offers` (PR 48) is reused, not its screen. F-141 (bind to the Market entry), F-145 (re-check after a failed live check), F-150 (two untested planner safety checks) are fixed in the rebuild; so are T14 (`.gitattributes`, BOM) and the F-163 approve failure (to be re-tested).
- Zone and trader positions are typed by the owner; sell-back percentage stays global; default price is the price on file (decisions of 15 Dec).
