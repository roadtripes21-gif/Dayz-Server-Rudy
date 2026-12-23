# Block 6: fixes for the Codex review of 22 Dec 2026: builder report

Branch `claude/project-thread-ywn820`, PR 11, built on block 5 (PR 10, now merged). Codex reviewed 78786c4 and found it not ready. Ed, 22 Dec 2026, 10:15 UTC: "Yes bring them forward. Let's fix everything in this block now."

## Built

- **X-4, broken XML files.** Mods and Export now find the kinds of broken XML that an independent XML reader refuses, not only the ones found first. A few very rare faults with name prefixes (namespaces) are still not found; no real file has one. Examples: a stray `&`, the same attribute twice, a broken comment, forbidden characters. The check only reads.
- **X-8, Export's wording.** A changed file with a fault no longer gets "opens cleanly". Export says how many changed files have a fault, and that this does not stop you. The block review found three more cases (below), fixed too.
- **X-9, X-10, the rules check.** The compliance register now gives the real browser test history, including the failed runs. GR-018 is "Partially verified" instead of "Compliant".
- **X-11, the owner's list.** `owner-actions.md` has block 5's decisions, and today's answers are ticked.
- **X-17, percentages: answered the other way.** D-009 says 100% is the vanilla amount; block 5 built 100% as today's saved amount. D-009 was first changed to match. On 22 Dec, 21:40 UTC, the owner asked for the stock or imported amount instead, with the percentage remembered. So D-009 has its old text back, R-018 names the difference, and Studio still uses today's saved amount until a separate step changes it.
- **Block 5's fixes** (X-1, 2, 3, 5, 6, 7, 12, 13, 14, 15, 16) are merged in, up to d361a73. Their report is `2026-12-22-block5-codex-fixes.md`.
- **The register** follows from that: GR-096 (approve only what you saw) is now met. 69 rules are compliant, 4 are not, 19 are part checked, 11 do not apply, 1 is an approved exception. Milestone 1 is still not recommended for acceptance.

## Tests

- `npx tsc --noEmit -p .`: clean.
- `npx vitest run` on d990a0e: 3,792 passed, 0 failed, 2 skipped (they need the owner's real mods).
- `npx vitest run --config vitest.browser.config.ts` on d990a0e: 89 passed, 0 failed.
- The new tests for the review findings were run on the old code first: 9 failed there, as they should. So did the re-check's test for trader files.
- 4516efc then changed two lines. The three test files it touches: 51 passed. The full run on it is CI's, on Linux and Windows.
- XML check against an independent reader (Expat): 90,000 broken and correct samples. No correct file was called broken. One difference: Studio accepts a rare character in a tag name that newer XML rules allow and Expat's older rules do not.
- The real files give the same answer as before: 30 mods fine, 3 with a broken file, 3 to look at.
- The acceptance run on a copy of the real files was repeated: only the asked values changed, the restore was identical, and approving an old version of a proposal was refused.

## Commits

- ae4965c X-4 and X-8
- d8d979d X-17
- 37b13b8 X-11
- 6ce932a merge of block 5's fixes (978f779)
- 81d4397 merge of block 5's test connection fix (d361a73)
- 6e942de X-9, X-10, the register and this report
- 05ce47f review findings S6-1 to S6-3
- 5be0dd7 and 8d42319 S6-4 to S6-6
- d990a0e re-check T6-1 to T6-4
- 43cb300 the register, the owner's list and this report
- 4516efc last look U6-1 to U6-3
- The commit that updates this report: the register and the owner's list

## Deviations from the plan

None in scope. DV-091 to DV-094 come from block 5's fixes. DV-095 is new here: Export's words for a changed file with a fault or of a kind Studio does not check.

## Not done or not checked

- Nothing was tried on Ed's PC.
- The browser tests have not been run on the newer Chromium that Codex used. The page icon that failed there is fixed.
- A save or restore that fails, for example because of a leftover lock file, can still show Git's own error text. That code was not touched (GR-013, GR-079).
- Codex has not looked at these fixes. Its next daily run covers them.
- The decision register, current state, plan and requirement statuses are still out of date. That is one records change after the merges, as agreed.

## Decisions needed from the owner

1. Merge PR 11 on a typed yes. PR 10 was merged on 22 Dec on his yes.
2. How the stock amount and the remembered percentage should work (a separate step; the questions are in the project chat).
3. The Windows click-through in section 6 of the register, before milestone 1 is accepted.

Already answered by the owner on 22 Dec: DV-091, DV-093 and DV-094 (14:54 UTC); DV-092, DV-095 and the later step for valid XML that Studio cannot edit (21:40 UTC, no objection). **Correction, 23 Dec 2026:** the last three were not answered. The owner's message did not mention them, and no objection is not a yes (GR-003). He was asked again and said yes to each on 23 Dec 2026, 19:00 UTC.

## Next step (not started until authorised)

The records change after the merges.

## Review round (D-035)

- **Fresh Claude review** of 6e942de: no blocker, fix then re-check. It ran the full tests (3,782 passed) and browser tests (89 passed) itself, and made 20 deliberate breaks; the tests caught 19.
  - S6-1: a changed file with mixed line endings and a real fault was still said to open cleanly. Fixed; this was the break the tests missed.
  - S6-2: "can read every one" was shown next to a broken file, and "opens cleanly" for files Studio never opens, such as `init.c`. Fixed.
  - S6-3: Export showed Git's own error text. Fixed in Export.
  - S6-4: GR-094 was called compliant, but the findings log stops at 17 Dec. Register corrected.
  - S6-5: the D-009 wording was the builder's. The owner was asked and did not approve it, so it was taken out; and the go-ahead is in the authorisation record.
  - S6-6: small register errors. Corrected.
  - S6-7 and S6-8: notes, see above.
- **Short re-check** of 8d42319: no blocker, no failure called a success. 17 deliberate breaks, 15 caught.
  - T6-1: mixed line endings still hid a bad line in `traders.map` and a trader or Market file of the wrong shape. Fixed: Studio now also looks at a copy in memory with the line endings made the same.
  - T6-2: with an apostrophe in the folder's name, Export named the wrong lock file. Fixed; only a file that is there is named.
  - T6-3: register details corrected. It also found that three refusals still gave a Git command to type, against the owner's decision of 19 Dec. They now say "Ask for help".
  - T6-4: the two breaks that were not caught now have a check.
- **Last look** at 43cb300: pass. The real files gave the same result before and after, and 10,339 damaged files gave the same answer with even and mixed line endings on Export.
  - U6-1: Mods named only the line endings when a trader line was bad too. It now names the real fault.
  - U6-2: one start-up message still said to type a Git command. It now says to check the folder or ask for help.
  - U6-3: two breaks were not caught. Both are now.
- **Windows CI** failed on 8d42319: two new tests compared a short Windows folder name with the long one Git gives. The app was right; the tests now compare the long name.
- **windows-premortem:** its first point was S6-1. The others are small and were left.
