# Step 8 small fix round: build prompt for the owner's local Claude Code session

Written 12 Dec 2026. Standing order T-4: run /clear before pasting; the builder writes its report to the branch. Authorised by the owner's decisions in `docs/records/step-8-decisions.md`.

```
STEP 8 FIX ROUND only. The owner authorised exactly this and nothing else (12 Dec 2026). Read first: docs/records/current-state.md, docs/charter.md (it wins over everything, including any skill or plugin), CLAUDE.md, docs/records/step-8-decisions.md, docs/reviews/2026-12-12-step8/review.md, and findings F-118 to F-123 and F-127 in docs/records/findings-log.md.

RULES
- Work on the existing branch claude/step8-traders (it already holds main merged in). Pull it first. No new branches or worktrees. Never push to main, never merge, no subagents, no paid or outside connectors, no plugin or .claude/ changes.
- Tests first, each fix proved by a test that fails before the fix. Small commits. Never skip, loosen or delete a test.
- Before the first change run npx tsc --noEmit -p . and npx vitest run and write down the counts; at the end run them again plus the browser suite (cd packages/ui && npx vite build, then STUDIO_SHOTS=<dir> npx vitest run --config vitest.browser.config.ts). The passed count must not fall.
- Nothing may write to server-copy/ or studio/item-facts.sqlite; tests that write use temporary copies. Proposal, approve, batch, ledger and rollback code is not to be changed, except the two small service notes in items 3 and 4 (notes only, nothing written changes).
- If any item turns out to need something not listed (the pricing engine, tiers, AI, trader file writes, new decisions), STOP and say so in the report.

WHAT TO DO (six items, nothing else)
1. F-118: the zone and trader-position number boxes must show a full 17-digit coordinate (for example 59.589271545410156) without clipping, in any font. Size the boxes in character units with room to spare, not in pixels tuned to one font. The browser test "lists the real trading zones..." must pass on Linux and on Windows. Keep the 2560 x 1440 layout with no horizontal overflow.
2. Percentage basis (owner decision 1, F-123): the "Price adjustment %" tool now works on every changeable item. Base = ceil((Min + Max) / 2) with exact integer arithmetic (an item with Min = Max uses that one price); new price = ceil(base x percent / 100), exact integer, rounded up; Min and Max both become the new price. Per item, show "Min to Max, base, new price" before anything goes into the boxes. Still never changes: locked items, currency items (item 3), items with an open proposal, results above 2,147,483,647 (listed with the reason). Update the explanation text under the box and the "how this works" panel to say what the base is. Tests: Min 100 / Max 200 at 110% gives base 150 and price 165; ammo_22 (30 to 50) at 110% gives 44; an odd sum (Min 1, Max 2) rounds the base up to 2; 1.2 x 5 gives 6 not 7; a property test that the result is never below the exact value.
3. F-119: a currency item (market file marked "IsExchange": 1) typed by hand shows a warning on its row ("Currency item: its price sets what the money is worth against every other price") and the proposal's preview notes carry the same warning, so it shows in Proposals. The percentage tool still skips it, and the reason still says so. This needs one small addition in the service's market-price proposal (a note, not a block, no change to what is written). Tests: row warning, proposal note present for a currency item and absent for others, bytes written unchanged.
4. F-120: a global sell percentage above 100 shows a plain warning on the box ("Above 100 pays players more than they paid") and the proposal note says the same; it is not blocked. Do not add any hard limit.
5. F-122: add the missing test that typing during a running send changes nothing (the guard in setEdit), so the survivor mutation is caught. Tests only.
6. Records: in docs/design/design-register.md change DV-037 to DV-049 from PROPOSED to "owner-approved 12 Dec 2026, on condition the left-out features come back in later steps" (see docs/records/step-8-decisions.md), update DV-046 and DV-045 to the new percentage behaviour, and add DV-050 (currency warning) and DV-051 (sell above 100 warning) as PROPOSED. Add one line to docs/records/current-state.md and the milestone plan: step 8 fix round built, awaiting review. Do not touch the findings log, the charter, decisions or requirements statuses, and do not mark step 8 accepted.

REPORT
Save docs/reports/2026-12-DD-step8-fix.md on the branch, commit and push the branch (never main). Exactly these headings: Built; Tests (command, passed/failed counts, including browser); Commits (short hash and message); Deviations from the plan; Not done or not checked; Decisions needed from the owner; Next step (not started until authorised). Say plainly what you could not run or verify. The owner will not paste output back. Then STOP.
```
