# Review of step 8 (S-05 Traders), 12 Dec 2026

Branch `claude/step8-traders` at `bff955a`, report `docs/reports/2026-12-12-step8-traders.md`. **DEEP review** (the diff touches `packages/*/src` and the proposal path that writes server files). Reviewer: Claude (cloud, Linux). Recommends only; nothing merged or accepted.

## Verdict
**Step 8 works and is safe to accept after the owner's Windows click-through.** No blocker. Every edit goes through the existing proposal, approve, batch, Git path, and the real-file loops changed only the intended bytes and rolled back exactly. Three small should-fix items (F-118, F-119, F-120) and a decision the owner must make (what number a percentage works from, F-123). Nothing in the step needed the pricing engine, tiers or AI.

## Acceptance checklist (written before reading the build)
| # | Item | Source | Result |
|---|---|---|---|
| 1 | Only authorised scope: S-05 over existing proposal kinds plus a read-only trader reader and `GET /api/traders`; no trader file writes, no add/remove, no stock, no suggestions/AI | `step-8-authorisation.md`, PR 39 | Met (diff has no trader writer, no new proposal kind) |
| 2 | Built to v0.8 with deviations recorded as proposed DV rows | CLAUDE.md, design register | Met: DV-037..049, all PROPOSED |
| 3 | Fixed prices: one price sets Min and Max equal | D-011, R-034 | Met (loop test, bytes) |
| 4 | Sell chain item > zone > global; zone buy stays 100; item and zone sell left at -1 | R-033, R-034 | Met (screen shows, only global is editable) |
| 5 | Owner supplies coordinates; Studio never invents or moves one | R-022, D-011 | Met (boxes start from file; no auto placement) |
| 6 | Variants without own entry follow the base price, count shown | R-036 | Met (notes column, API counts) |
| 7 | Nothing written without approval; byte-exact; Git before/after; rollback | GR-099, D-019, D-026 | Met (loops below) |
| 8 | Nothing about mods, items or map hard-coded (D-016) | D-016 | Met, one Expansion naming convention (`World.json`) noted under F-130 |
| 9 | No writes to `server-copy/` or the facts DB by the step | D-026, owner rule | Met (grep of diff; tests use temp copies; `git status` clean after my runs) |
| 10 | No paid or outside connectors, no subagents | CLAUDE.md | Met (report says none; I used none) |
| 11 | Earlier screens not changed in behaviour (Economy now shares send and leave code) | owner standing rule | Met by tests and screenshot comparison (below), click-through still owed |
| 12 | Item-level and zone sell percentages: no UI | D-011 pricing clarification | Met |
| 13 | Real-file counts match plan: 67 files, 992 items, 17 trader files, global 75.0 | m1-technical-plan | Met (re-run through the API) |
| 14 | Records agree, nothing marked approved early | review routine step 5 | Met, with the stale lines below (F-128) |

## What I ran (Linux, Node 22, fresh `npm ci`)
- `npx tsc --noEmit -p .`: clean.
- `npx vitest run` on the branch: **2106 passed, 2 skipped, 0 failed** (64 files). Main: 2029 passed, 2 skipped (61 files). +77 tests. No test removed; the only removed assertion lines are three that listed the sidebar links or used "Traders" as the not-built example, rewritten to include `#/traders` and use "Mods".
- Browser suite (`vite build`, then `vitest.browser.config.ts`): **49 passed, 1 failed**. The failure is real, see F-118. **Main's browser suite cannot run at all** (all 41 skipped because the test Git set-up was not loaded); the branch's one-line config fix (60d13b2) repairs that. With that line applied to main I got 41/41, so the old screens were fine before the step.
- CI on `bff955a`: Ubuntu, Windows and gitleaks all green (the earlier run on `e3a365e` shows cancelled, replaced by the final one).

## Screenshots (viewed)
`s05-1-empty` (committed, Windows): left column of 17 trader files, a note that World covers the whole map at 100% and is not a trading place, a "No trader zones yet" card, and a line saying no traders.map exists. Honest, matches the real server copy. `s05-3-prices`: category checkboxes (all ticked), a global sell box at 75, a price adjustment box at 100 with a disabled "Put new prices in the boxes", two amber notes (28 duplicate names, 43 market items without types), then a table with Min and Max today, empty "New price" boxes and a variant note on `ammo_308win`. `s05-7-zones` (reference data): zone list, "The Spire" with x, y, z and radius boxes, buy 100% and sell "global", and a table of seven trader positions with editable coordinates. All three read clearly. I could not produce `s05-7` on Linux (F-118), so I viewed the committed Windows one.

## Regression (routine step 14)
Built the 27 screenshots of the old screens on main (with only the config fix) and on the branch, same machine. Run twice on main to find the noise: 8 of them wobble between identical runs (s03-6, s04-8/10/11/16, s06-1/2/4: timestamps and ids). Branch versus main: all 27 differ **only** in the sidebar "Traders" item (box 45,577 to 134,597, now a link, intended); the four that also differ elsewhere (s04-16, s06-1, s06-2, s06-4) are exactly the noisy ones. `git diff` on the approved screenshots in `docs/reports/screenshots` shows only new `s05-*` files.

## Break-it and real-file checks (scripts in `scripts/`)
- **API fuzz** (`fuzz.mjs`, 49 odd requests: negative, decimal, string, null, array, object, NaN, 1e21, full-width digits, 100 KB class name, path escapes, bad JSON, unknown kinds): every one refused with 400 or 422 and a plain sentence; none crashed; only valid global-sell values made proposals. One surprise: a global sell of 1,000,000,000 is accepted (F-120).
- **Price loop on the real market files** (`loop.mjs`): three prices proposed (an LF file, a **CRLF copy**, and the currency item), approved, applied as one batch. Only the Min and Max digits changed (6 lines); CRLF stayed CRLF (0 lone LF); snapshots verified; rollback to the before tag restored the exact bytes (hash compare: restored).
- **Zone and trader-position loop on the reference copy** (`refloop.ts`): a zone radius and two coordinates and one trader position changed, only those numbers differ in the diff, the long float `59.589271545410159` of the unchanged Y stayed as written, rollback restored the hashes, an out-of-range line number and `1e400` were refused.
- **Browser on the real files** (`ui.cjs`): 992 price rows render; one keystroke plus frame averages 16 ms. Bad price text ("-5", "1.5", "abc", 2147483648, full-width digits, "1e3") shows the plain message and keeps Send off; " 12 " is trimmed and accepted. A sidebar click with an unsent price opens the modal dialog and Escape returns; double-click on Send made one proposal; no console errors; no native dialogs. Bulk percentage: "abc", "-5", "100000" refused; "0" and "99999" accepted (F-121).
- **Real limit** (routine step 22): the largest real `MaxPriceThreshold` is 600,000,000, below the 2,147,483,647 cap; no real price is 0; no item has its own sell percentage.

## Claim check (report versus evidence)
| Claim | How verified |
|---|---|
| 2105 passed, 3 skipped on Windows | Not reproducible on Linux (I got 2106/2); the extra skip is platform. Count rises by 77 on both. CI green on Windows. |
| Browser 49 passed, 1 failed, failures pre-existing | The one failure I saw is NOT pre-existing and is in the new Traders test (F-118). The report's two named failures (aborted requests, EPERM on temp folders) did not appear on Linux; Windows-only, unverified. |
| Real counts 67 / 992 / 17 / 75.0 / 43 unmatched / Furnishings empty / 28 duplicates | Confirmed through the API. |
| Bulk changes 1 of 992 | Confirmed: 2 items have Min = Max, one is the currency item (excluded). |
| Price loop changes only digits, commits, rollback | Confirmed twice (above). |
| `server-copy/` and facts DB not written | Confirmed: no write path in the diff; my runs used copies. |
| Economy behaves the same after sharing code | Existing Economy unit and browser tests pass; screenshots unchanged except the nav item; read the refactor line by line and found no change in order of state updates. Click-through still owed. |
| Stale-preview handling not needed for Traders | Agreed: the percentage preview is computed in the page from current state. |
| Chrome favicon workaround | Unverified (no Windows). F-127. |
| No decision settles percentage on a range | Correct. I should have caught that when writing the prompt (M-40). |

## Lifecycle checklist (every screen touched)
| Action | Traders | Economy (shared code) |
|---|---|---|
| Switch file | n/a (tabs and zone/trader switches keep every edit; code and unit tests) | tested (browser suite, 7c tests) |
| Switch screen | modal dialog; Escape stays (run) | tested |
| Reload / close tab | `beforeunload` set only with unsent work (mutation M9 caught by 8 tests; not run live) | tested |
| Stale data | not refreshed after a send; list of open proposals is; a change by another tab is not seen (A-01 class, accepted) | same |
| Service error | alert shown, edits kept (code read, unit test) | tested |
| Double click | one proposal (run) | tested |
| Back button | goes through the shared history guard (code read; browser history tests of 7c still pass) | tested |
| Send in progress | boxes and checkboxes disabled, leave dialog (unit tests) | tested |

## Mutation check (15 deliberate breaks, `scripts/mut.sh`)
Caught (a test failed) every time except one. Breaks: floor instead of round up (4 failures); price-range check removed (4); currency exclusion removed (2); open-proposal check removed (2); price cap raised (2); unchanged price sent (2); zone choice by first match (1); leave guard ignoring a running send (1); no `beforeunload` (8); trader mode 0 to 9 allowed (2); trader item value any digit (1); duplicates not reported (2); currency flag always false (2); World zone counted as a trading place (1). **Survivor: M10**, removing the `if (busyRef.current) return;` in `setEdit` (F-122). Code restored after each; `git status` clean.

## Fresh second reviewer
Not started as a separate agent: CLAUDE.md says no subagents unless the owner asks. I did the routine's fallback instead: a second pass over the diff, `CLAUDE.md` and the charter only, looking only for faults, and then compared with my first list. The second pass added F-125 (long coordinates shown differently from the file), F-126, F-129 and F-130. It found nothing that changes the verdict. This is a fallback, not an independent reviewer.

## Parked items and accepted risks (routine step 17)
P-01 (switch file mid-send): Economy only; the send lock tests (7c/7d) still pass on the shared code, not reproduced. P-02 (two weak tests): still not identified, still parked. A-01 (file changed on disk): unchanged, Traders behaves the same way. L-01 (0 to 999): untouched. Findings F-011 to F-016 left alone as instructed.

## Findings (new, numbered from F-118; full rows in `findings-log.md`)
| # | Severity | Finding |
|---|---|---|
| F-118 | Should fix (low) | Zone and position boxes are too narrow for 17-digit coordinates: on Linux Chromium the Y box is clipped (`59.589271545410156`) and the browser test `lists the real trading zones...` fails; on Windows it only just fits. |
| F-119 | Should fix | A currency item's price (the banknote, Min = Max = 1) can be typed and sent with no warning on the row or in the proposal notes. The unit of account would change. |
| F-120 | Should fix (low) | Global sell percentage accepts any number (750, even 1,000,000,000 through the service). No "above 100" warning, though above 100 pays players more than they paid. |
| F-121 | Note | The bulk box accepts 0 and 99999; 0 would set every changeable price to 0 (effect of a 0 price in game unverified). "Put new prices in the boxes" silently replaces prices already typed. |
| F-122 | Note (tests) | Mutation M10 survives: typing while a send runs is stopped only by disabled inputs; the guard in `setEdit` has no test. |
| F-123 | Note (owner decision) | The percentage tool changes 1 of 992 items; 990 have a Min to Max range. It is idle until the owner says what number a percentage works from. |
| F-124 | Note | The UI imports `../../../core/src/exact` by relative path and keeps its own copy of `MAX_PRICE` (a test keeps them equal). Works; bypasses the package boundary. |
| F-125 | Note | The screen shows `59.589271545410156` where the file says `59.589271545410159` (same number; the file text is untouched unless that coordinate is edited). |
| F-126 | Note (a11y) | `role="tab"` buttons have no arrow-key behaviour. The browser tab title says "History and backups" on every screen (static, before this step). |
| F-127 | Note | The Windows favicon workaround for the browser suite is by hand in `dist` and not in the repo; a fresh Windows run may show the Economy console-error test failing again. Not verified. |
| F-128 | Note | The branch conflicts with main in `current-state.md` and `milestone-plan.md` (both docs, both edited after PR 39); `current-state.md` on the branch still lists step 8 as not authorised. Resolve at merge. |
| F-129 | Note | Zone attribution of traders is worked out from positions (the smallest zone wins); no file states it. The report says so; unproven. |
| F-130 | Note | `World.json` is recognised by file name (Expansion's own convention); fine for the Expansion-only adapter, would need care for another. |

## Misses
M-40 (mine): I wrote the step 8 prompt without checking the real prices for how many items have a Min to Max range, and said "bulk percentage" as if it would work. 990 of 992 are ranges, so the tool is idle. I also said the sidebar link "already exists"; it was a greyed placeholder and the builder made it a link. Rule going forward: before a prompt names a feature that works on real data, count what it would touch on the real files.

## Pre-mortem: first use on Windows (to the owner's list)
1. Long coordinates clipped or the layout off at the real font (F-118). 2. The browser suite's favicon console error (F-127). 3. Windows file locks: apply with Studio running and an editor open on a market file. 4. CRLF market files from a mod: only checked on my CRLF copy of `Ammo.json`. 5. A `traders.map` with a different name or location than `expansion/traders/traders.map` is not found. 6. Mods with their own folder named `traders` show up as read-only trader files (harmless, noisy). 7. 992 rows at 2560 x 1440 on a slower PC: 16 ms per keystroke here.

## Owner PC click-through (the step is not accepted until it is done)
1. `npm start`, open Traders. You should see "No trader zones yet", the 17 trader files and the World note.
2. Prices tab: pick `ammo_22`, type a price of 77, then press Send; a banner says 1 proposal made. Open Proposals and check the Min and Max both say 77.
3. Type a bad price (abc, -5). Send must stay off with a plain message.
4. With an unsent price typed, click Economy in the sidebar: the leave dialog appears; Escape stays; reload the page: the browser warns.
5. Approve and apply it in Proposals; open History and restore it; check Prices shows the old Min and Max again.
6. Economy: change one nominal, send, check it still behaves as before (this is the shared code).
7. Global sell box: do not type above 100 and send; just look at it (F-120).
8. Currency: look at `expansionbanknotehryvnia` on the Prices tab. Do not send a price for it (F-119).

## Not checked
Windows runs, real browsers other than Chromium, the game loading an edited file (no edit from this screen has been loaded by a DayZ server), the report's Windows-only test failures, the Economy click-through after the shared-code change, trader/zone edits on real mod data from your PC (only the reference copy), a true independent reviewer.

## Owner decisions and actions
1. What number does a percentage work from when an item has a range? Options: Max, Min, middle (rounded up), or keep single prices only. Expansion's own text: Max applies when stock is lowest, Min when stock is highest, and the market starts at 75% stock, so a new market sits nearer Min. My recommendation: middle, rounded up, shown per item before anything is sent; it is your pricing call.
2. Keep leaving currency items out of the percentage (recommended) and add the warning of F-119.
3. Approve or change DV-037 to DV-049.
4. Fold F-118, F-119 and F-120 into step 8b or a small fix; none blocks acceptance.
5. Merge: main must be merged into the branch first (docs conflicts, F-128). Needs your OK.
6. Run the click-through above; step 8 is accepted only by you.
