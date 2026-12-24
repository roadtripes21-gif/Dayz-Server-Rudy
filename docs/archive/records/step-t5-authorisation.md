# Step T5 authorisation (Traders: add zone and place trader; block 3; 21 Dec 2026)

Written by the builder thread from the owner's own words, for the reviewer to check. If the owner meant something different, this record is wrong and the step stops.

- 21 Dec 2026, 00:27 UK, Ed (project chat, passed to this thread by the coordinator with his message attached): "All approved". He was answering a list that included: merge PR 6, the four block 2 deviations confirmed as built, and an overnight build of the "add zone" and "add trader" tools under D-035.
- There was no approved mock-up for these forms, so the builder stopped for design and sent two proposal mock-ups (`5-add-zone`, `6-place-trader`, kept in the project files under `mockups/add-zone-trader/`) and six questions.
- 21 Dec 2026, 00:36 UK, Ed (passed on the same way): "Yes approved to all."

## The six answers (all as the builder proposed)
1. The forms as drawn. Add zone: name, x, y, z, radius (default 150, 1 to 2000). Place trader: trader file (any trader file), character (names used in traders.map, or typed), x, y, z, facing in degrees (0 to 360, default 0), clothes (copied from an existing traders.map line, default none). Cancel, and Add zone / Place trader. What is added shows as "new, unsent" in Places, then goes to Proposals with Send.
2. A new zone file: BuyPricePercent 100.0 and SellPricePercent -1.0 (R-034), an empty Stock, m_Version copied from the zone files already there, in the same folder as the existing zone files, named after the zone ("North Harbour" becomes North_Harbour.json).
3. When the working copy has no traders.map, Studio creates it where the reference server keeps it: `mpmissions/<mission>/expansion/traders/traders.map` inside the working copy. To be confirmed on install day.
4. Character: the names already used in traders.map, or typed by the owner (nothing hard coded, D-016).
5. Clothes: none by default, or the clothes list of an existing line.
6. A position outside the zone: warned about, not refused.

## Scope (block 3 = T5 only, D-035)
Block branch: `claude/project-thread-i9f736` (restarted from main f40cf2d; D-031). One pull request into main.
- The engine gains one new write path: creating a new file (a zone file, or traders.map), with the same snapshots, ledger, rollback, failure clean-up and "Fix this for me" record as an edit. Adding lines to an existing traders.map is an ordinary edit.
- Two proposal kinds: `zone-new` and `trader-place`.
- The Traders screen: "+ Add zone" and "+ trader" become live, with the two forms.

## Not authorised
Deleting zones or traders (a later step). The engine refuse-vs-warn question (a later step). Stock, zone buy or sell percentages. Any write to `server-copy/` outside tests' own temporary copies, the facts database (`studio/item-facts.sqlite`, `npm run facts`), the live server, `launch.ts` and `start.mjs` restructuring.

## Review (D-035)
Writes server files, so the deepest Claude tier: a fresh Claude block reviewer at block end (full DEEP routine, a second fault-only pass, mutation checks), findings fixed and re-checked. Push, CI green, merge nothing overnight. A full DEEP Codex prompt is prepared for the morning. Merging needs the owner's typed yes.
