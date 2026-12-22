# Block 6: fixes for the Codex review of 22 Dec 2026: builder report

Branch `claude/project-thread-ywn820`, PR 11, stacked on block 5 (PR 10). Codex reviewed 78786c4 and found it not ready. Ed, 22 Dec 2026, 10:15 UTC: "Yes bring them forward. Let's fix everything in this block now."

## Built

- **X-4, broken XML files.** Mods and Export now find every kind of broken XML that an independent XML reader refuses, not only the ones found first. Examples: a stray `&`, the same attribute twice, a broken comment, forbidden characters. The check only reads.
- **X-8, Export's wording.** A changed file with a fault no longer gets "opens cleanly". Export says how many changed files have a fault, and that this does not stop you.
- **X-9, X-10, the rules check.** The compliance register now gives the real browser test history, including the failed runs. GR-018 is "Partially verified" instead of "Compliant".
- **X-11, the owner's list.** `owner-actions.md` has block 5's decisions, and today's answers are ticked.
- **X-17, percentages.** D-009 in the charter and R-018 now say what the owner decided on 22 Dec: 100% is today's saved amount. It follows his answer "happy with all 7"; he has not been shown the exact new text.
- **Block 5's fixes** (X-1, 2, 3, 5, 6, 7, 12, 13, 14, 15, 16) are merged in, up to d361a73. Their report is `2026-12-22-block5-codex-fixes.md`.
- **The register** follows from that: GR-096 (approve only what you saw) is now met. 70 rules are compliant, 4 are not, 18 are part checked, 11 do not apply, 1 is an approved exception. Milestone 1 is still not recommended for acceptance.

## Tests

- `npx tsc --noEmit -p .`: clean.
- `npx vitest run` on 6ce932a: 3,782 passed, 0 failed, 2 skipped (they need the owner's real mods).
- The last merge (81d4397) changes one test helper. The 15 test files that use it: 219 passed, 0 failed, 1 skipped.
- `npx vitest run --config vitest.browser.config.ts` on 81d4397: 89 passed, 0 failed.
- XML check against an independent reader (Expat): 90,000 broken and correct samples. No correct file was called broken. One difference: Studio accepts a rare character in a tag name that newer XML rules allow and Expat's older rules do not.
- The real files give the same answer as before: 30 mods fine, 3 with a broken file, 3 to look at.
- The acceptance run on a copy of the real files was repeated: only the asked values changed, the restore was identical, and approving an old version of a proposal was refused.

## Commits

- ae4965c X-4 and X-8
- d8d979d X-17
- 37b13b8 X-11
- 6ce932a merge of block 5's fixes (978f779)
- 81d4397 merge of block 5's test connection fix (d361a73)
- The commit that adds this report: X-9, X-10 and the register

## Deviations from the plan

None. The four new differences from the pictures (DV-091 to DV-094) come from block 5's fixes.

## Not done or not checked

- Nothing was tried on Ed's PC.
- The browser tests have not been run on the newer Chromium that Codex used. The page icon that failed there is fixed.
- Codex has not looked at these fixes. Its next daily run covers them.
- The decision register, current state, plan and requirement statuses are still out of date. That is one records change after the merges, as agreed.

## Decisions needed from the owner

1. DV-091 to DV-094 as built (recommended: yes).
2. Merge PR 10, then PR 11, each on a typed yes.
3. The Windows click-through in section 6 of the register, before milestone 1 is accepted.

## Next step (not started until authorised)

The records change after the merges.
