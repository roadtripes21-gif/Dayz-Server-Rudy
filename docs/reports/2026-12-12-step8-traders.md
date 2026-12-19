# Step 8: S-05 Traders (12 Dec 2026), branch `claude/step8-traders`

Awaiting review. Nothing is accepted or merged.

## Built

- Core: a read-only reader for trader files (`m_Version` 13) and the zone display name.
  An odd entry is locked on its own; an odd file or another version is read-only as a whole.
- Service: new `GET /api/traders`. `/api/zones` now gives the zone name. `/api/market`
  now gives the duplicate types names, the category files and a currency mark per item.
- Screen `#/traders`: zones, trader files (read-only), prices grouped by market file,
  global sell percentage, zone position and radius, trader positions, and one send button.
- Edits go only through the existing proposals (`market-price`, `market-global-sell`,
  `zone`, `trader-position`). The patcher, batch, ledger and rollback code is unchanged.
- The send lock and leave warnings moved from the Economy screen into shared code
  (`packages/ui/src/shell/unsent.tsx`). Economy behaves the same but should be re-reviewed.
- The percentage adjustment changes only an item whose Min equals Max, using exact
  integer arithmetic, rounded up. On the real files that is **1 item of 992**.
- It also leaves currency items alone (market file marked `"IsExchange": 1`, here the
  banknote). That was my judgement, not a decision of yours. A price can still be typed.

## Tests (command, passed/failed counts)

Before any change, on main:

- `npx tsc --noEmit -p .`: passed.
- `npx vitest run`: 2028 passed, 3 skipped, 0 failed (60 files, 1 skipped).
- Browser suite: could not run as main was (see below). With the fixes: 40 passed,
  1 failed (41).

At the end:

- `npx tsc --noEmit -p .`: passed.
- `npx vitest run`: 2105 passed, 3 skipped, 0 failed (64 files, 1 skipped).
- `npx vite build`, then `npx vitest run --config vitest.browser.config.ts` with
  `STUDIO_SHOTS` set: 49 passed, 1 failed (50). The 9 Traders tests all pass.

The browser failures were there before this step:

- Economy "no console errors": two requests (`/api/history`, `/api/workspace`) are
  reported as aborted.
- The History and Proposals suites sometimes report `EPERM` when Windows cannot delete
  their temporary folder. Their tests pass. Which of the two does it varies by run.

How the browser suite was made to run:

- Playwright is not installed on this PC. I used a small stand-in outside the repo, set
  with `NODE_PATH`, that loads a copy already in the npm cache and drives the installed
  Google Chrome. Nothing was downloaded.
- `vitest.browser.config.ts` did not load the test Git set-up, so every suite failed.
  I added that one line (commit 60d13b2).
- Chrome asks for `/favicon.ico`, which the test server does not serve. After each build
  I added an empty icon link to `packages/ui/dist/index.html` (not in Git).

Real-file checks: 67 category files, 992 items, 17 trader files, global sell 75.0, and
43 market items with no types entry. These match the plan. One category file
(`Furnishings`) has no items. There are 28 names listed twice within a types file,
including `tantosword_Simple`.

The end-to-end price loop ran on temporary copies: only the Min and Max digits changed,
there were Git commits before and after, and rollback restored the file.

Test order: core, service, logic and screen fixes were written to fail first. The 9
browser tests were mostly written after the screen; the later layout checks failed first.

Stale preview: S-04 ignores a price preview from the service that arrives after the input
or file has changed (F-007). Traders asks the service for no preview. Its percentage
preview is worked out in the page from the box as it is now, so there is no late answer to
ignore. The "preview follows the percentage box" screen and browser tests cover it.

Changed expectations: two older tests used "Traders" as the example of a sidebar item
that is not built. `shell.test.tsx` now uses "Mods", and the link lists in
`shell.test.tsx` and `app.test.tsx` include `#/traders`.

Screenshots: `docs/reports/screenshots/s05-1` to `s05-8`, at 2560 x 1440. The empty
state uses the real `server-copy` files. The populated ones use the reference copy,
which is someone else's server: treat it as sample data, not yours.

## Commits (short hash and message)

- 60d13b2 Browser tests: load the test Git set-up, as the main test config does
- 007c9dd Core: read-only trader file reader and zone display name (step 8)
- a1f4cee Service: GET /api/traders, zone names and types duplicates; price loop test
- 199002b UI: Traders screen logic and API client, exact price arithmetic (step 8)
- 5b8d0a3 S-05 Traders screen (step 8); send lock and leave warnings shared with Economy
- 85dbeae Traders screen: currency items left out of the percentage, layout fixes,
  browser tests and screenshots (step 8)
- 225df97 Records: S-05 deviations DV-037 to DV-049 (proposed); step 8 awaiting review
- e3a365e Report: step 8, S-05 Traders
- Plus a last small commit: the currency mark is read once per file, and this report
  and `current-state.md` were tidied.

## Deviations from the plan

- The v0.8 mock-up differences are DV-037 to DV-049 in `docs/design/design-register.md`,
  all PROPOSED. The main ones: no stock tab, no add or remove buttons, no tick boxes on
  what a trader sells, number boxes instead of steppers, no AI panel, and the category
  list shows only on the Prices tab.
- The currency exclusion and the single-price limit (DV-046).
- The Economy screen was edited so the two screens share the send and leave code.

## Not done or not checked

- Nothing was tried on your PC or in the game. No edit from this screen has been loaded
  by a DayZ server.
- No click-through by a person, for Traders or for Economy after the shared-code change.
- A category with no `:N` suffix: the Expansion documentation does not say what it means.
  The screen says "No number written: listed normally". Treat that wording as unproven.
- Which zone a trader is in is worked out from positions; no file states it.
- Not built, as instructed: adding or removing traders or zones, stock, editing what a
  trader sells, item or zone sell percentages, suggestions, AI, tiers, categories,
  import and export. F-011 to F-016 were left alone.
- `server-copy/` and `studio/item-facts.sqlite` were not written.
- `current-state.md` still lists step 8 under "Not authorised yet". I changed only its
  "In progress" section, as instructed. The reviewer should remove it.

## Decisions needed from the owner

1. Which number should a percentage work from when an item has a price range? 990 of
   992 items have one, so the bulk tool is of little use until you choose.
   Options: Max; Min; the middle; or keep it to single prices only (built now).
2. Should the percentage keep leaving currency items alone?
3. Approve or change DV-037 to DV-049.

## Next step (not started until authorised)

Independent review of step 8, then your click-through on your PC. Step 9 is not started.
