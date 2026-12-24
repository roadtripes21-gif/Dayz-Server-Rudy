# Step 8 (S-05 Traders): build prompt for the owner's local Claude Code session

Written 12 Dec 2026 for the owner. Standing order T-4: run /clear before pasting; the builder writes its report to the branch.

```
STEP 8 only: S-05 Traders, built to the approved v0.8 mock-up. The owner authorised exactly this and nothing else (12 Dec 2026). Read first, in this order: docs/records/current-state.md, docs/charter.md (it wins over everything, including any skill or plugin), CLAUDE.md, docs/records/token-saving-decisions.md, docs/records/m1-technical-plan.md (sections 2, 3, 5, 6, 7), docs/design/design-register.md, docs/design/v0.8/Traders.dc.html, requirements R-022 to R-024 and R-033 to R-037 in docs/records/requirements-register.md, docs/records/parked-items.md. Do not guess Expansion file formats: check the real files in server-copy/mods/DayZ-Expansion-Bundle/ (Market, traders, traderzones, settings) and reference/expansion-deerisle/.

RULES
- Make a new branch claude/step8-traders from current main. Never push to main, never merge, no other branches or worktrees, no subagents, no paid or outside connectors, no plugin changes, no .claude/ changes.
- Tests are written first and must pass before every commit. Small commits. Never skip, loosen or delete a test.
- Before the first change run npx tsc --noEmit -p . and npx vitest run and write down the counts. At the end run them again, plus the browser tests and screenshots the same way S-03 and S-04 did (cd packages/ui && npx vite build, then STUDIO_SHOTS=<dir> npx vitest run --config vitest.browser.config.ts). The passed count must not fall.
- Nothing in this step may write to server-copy/ or touch studio/item-facts.sqlite. Tests that write use temporary copies only. Studio never touches the live server (D-026).
- Use the existing write path unchanged: screen -> proposal (S-03) -> approve -> batch -> Git. The screen never writes a file itself. Do not change the batch, ledger, rollback or existing patcher code except to add what is listed here.
- If something below turns out to need the pricing engine (O-014), tiers or classification (O-011, O-012), AI, or a decision the owner has not made, STOP and say so in the report. Do not build around it.

WHAT TO BUILD (S-05 as the M1 plan describes it: manual and arithmetic only, no AI)
1. Read-only trader reader in core: parse the trader JSON files (m_Version 13, folder traders/) for DisplayName, Categories ("Name" or "Name:3") and Items (0 to 3), lossless like the other parsers (spans, file profile, locked on odd structure or unverified version). Add GET /api/traders to the service. No trader file is ever edited in this step.
2. The S-05 screen at #/traders (the sidebar link already exists), built to Traders.dc.html in dark 2560x1440, with these parts:
 a. Zones: from GET /api/zones and traders-map. The real server-copy has only the World zone and no traders.map, so the honest empty state ("No trader zones yet", as in the mock-up) is what the owner will see; the reference copy has real zones and positions and is the fixture for the populated state. The World zone is shown as the default-buy-percentage zone, not as a trading place.
 b. Traders: each trader JSON with its display name, categories (with the :N suffix explained in plain words) and offered items, read-only, with a plain note: "Changing what a trader sells is a later step." No tick boxes that do nothing: show the mock-up's table but disabled and labelled, or leave it out and say why in the design register.
 c. Prices: the market items from GET /api/market grouped by their market category file, each with Min and Max price, variants shown as "N follow this price, M have their own entry", a types-match warning (warning only, never blocks), locked items with the reason, and the duplicate tantosword_Simple notice. Editing one price makes one 'market-price' proposal that sets Min and Max to the same number (fixed price). Bulk: a "Price adjustment %" control for ticked categories that works out each new whole-number price by exact integer arithmetic, rounded up, and shows the result per item before anything is sent; items it cannot change are listed. No suggestions, baselines, "Matched to", "Why?" or AI cost panel (no AI in M1): leave them out and record each as a deviation.
 d. Global sell percentage: edit it with the existing 'market-global-sell' proposal. Show the chain in words (item, then zone, then global) and the worked example from the plan. Do not build UI for item-level or zone sell percentages (Studio leaves them at -1.0); zone buy percentage stays 100 and is shown, not edited.
 e. Zone position and radius, and trader positions from traders.map: edit with the existing 'zone' and 'trader-position' proposals. The owner supplies coordinates; Studio never invents or moves one.
 f. Same sending behaviour as S-04: one banner "N proposals made. Nothing is written until you approve them." with Open Proposals; items with an open proposal show "In Proposals: P-xxxx"; conflicts are said plainly; unsent edits are protected with the same modal dialog, sidebar and browser leave warnings, send lock and stale-preview handling that S-04 got in steps 7c and 7d (reuse that code, do not write a second copy). Number boxes: whole numbers only for prices, 0 to 2,147,483,647 (MAX_PRICE), with plain error text under the row.
3. Not in this step, do not build: adding or removing traders or zones, stock levels, editing what a trader sells, trader JSON writes, item-level or zone sell percentage UI, price suggestions, baselines, matching, AI, anything about tiers or categories, mod import, export. Also leave the open Economy findings F-011 to F-016 alone.

TESTS (write first)
- Core: trader JSON parser on the real files (all 17) and on synthetic odd cases (wrong version, duplicate keys, bad "Name:N" suffix, empty Categories), round trip stays byte-identical.
- Service: GET /api/traders on server-copy and on the reference copy; an end-to-end loop in a temporary copy: price proposal from the screen's data -> approve -> batch -> bytes only changed inside the Min and Max price values, Git before and after commits, rollback restores.
- Prices: the bulk adjustment is exact integer arithmetic (for example 1.2 x 5 gives 6, not 7), rounding up, never below 0, Min and Max always equal after a change.
- UI (browser): empty state on the server-copy fixture, populated state on a reference-based fixture, edit and send, unsent-edit leave warning, send lock, stale preview, keyboard and focus in the dialog. Screenshots at 2560x1440, synthetic data labelled as such, saved with the other screenshots.
- Real-file checks: read the real Market files and settings and confirm counts match what the plan records (67 category files, 992 items, 17 trader files, global sell 75.0) or report the difference. Do not tune a number to make a test pass.

RECORDS
- Add the deviations from the v0.8 mock-up as DV-037 onward in docs/design/design-register.md, status PROPOSED (the owner decides). Each row: screen, what the mock-up shows, what is built, why.
- Update docs/records/current-state.md "In progress" and the milestone plan with one line each: step 8 built, awaiting review. Do not mark anything accepted. Do not edit the charter, decisions, requirements statuses or findings log (the reviewer does).

REPORT
Save docs/reports/2026-12-DD-step8-traders.md on the branch, commit and push the branch (never main). Exactly these headings: Built; Tests (command, passed/failed counts, including browser); Commits (short hash and message); Deviations from the plan; Not done or not checked; Decisions needed from the owner; Next step (not started until authorised). Say plainly what you could not run or verify, including anything that needs the owner's PC. The owner will not paste output back. Then STOP. Do not start the next step.
```
