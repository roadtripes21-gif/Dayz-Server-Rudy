# Step 7b report: Economy refinements (10 Dec 2026)

## Built
- Name search box on S-04 (DV-027, O-007). Part of an item name, not case sensitive, plain text.
- It works with the Group, Tier and Usage chips. "Showing N of M items" counts the result.
- "Clear" button and Escape empty the box. Switching Types file clears it.
- An item with unsent edits stays on screen with its edits when the search would hide it. The count line says how many. The chips still apply to it.
- Mod file notice (DV-028). Shown when the Types file is not the vanilla db/types.xml. A mod update may overwrite edits. It says Studio plans to re-read mod config and report changes (D-018) and that this is not built yet. Editing stays allowed.
- Unsent edits confirmation (DV-029). Cancel is focused, Escape cancels, only "Discard the edits and switch" discards. Only changed rows count as unsent edits.
- Design register, requirements register (O-007), milestone plan and continuity file updated.
- Screenshots at 2560 x 1440 in docs/reports/screenshots: s04-8-search, s04-9-search-kept-edit, s04-10-mod-notice, s04-11-discard-confirm.

## Tests
- Tests were written first; 16 failed before the code.
- npx tsc --noEmit -p . : clean.
- npx vitest run : 30 files, 1357 passed, 0 failed.
- STUDIO_SHOTS=<scratch dir> npx vitest run --config vitest.browser.config.ts : 3 files, 24 passed, 0 failed (real Deer Isle files, Chromium, 2560 x 1440).
- Typing speed, 2,083 rows on screen, headless Chromium on Linux, from the input event to two animation frames:
  - search: median 41 ms, max 141 ms per key (5 keys).
  - nominal: median 350 ms, max 357 ms per key (3 keys).
  - min: median 238 ms, max 238 ms per key (2 keys).
  Search is fast. Nominal and min typing is noticeably slow because every row re-renders on each key.

## Commits
- 8829e0c S-04 Economy: name search, mod file notice, unsent edits confirmation (step 7b)
- The report commit follows this one.

## Deviations from the plan
- DV-027 (search), DV-028 (mod notice) and DV-029 (discard confirmation) are added to the design register as owner-approved.
- The mod notice states that the D-018 re-read and report is not built yet, so it does not promise something that does not exist.
- Search matches the item name only, not category, tier or usage.
- No outside or paid connectors were used. No new dependencies.

## Not done or not checked
- Not measured in the owner's Windows browser. Numbers are from headless Chromium on Linux.
- The mock-up still cannot be rendered (support.js missing), so the match is structural.
- "Vanilla file" means a path ending db/types.xml. Not checked against other layouts.
- I did not speed up nominal and min typing.
- Nothing from step 8, 6c, 9, percentage targets, category assignment, tier or case correction, tier rules, AI, mod item reader or prices was built.
- Approved step 7 and S-03/S-06 screenshots were left unchanged.

## Decisions needed from the owner
- DV-027 to DV-029: yes, no or change each.
- Typing in nominal and min takes about 240 to 350 ms per key on 2,083 rows. Should I make only the edited row redraw? It is a small change.
- Should search also match category, tier or usage names?
- Should an edited item also stay visible when a Group, Tier or Usage chip hides it? Today only the search is overridden.

## Next step (not started until authorised)
- Owner review of step 7b. Then whichever of step 6c, step 8 or the typing speed fix the owner authorises.
