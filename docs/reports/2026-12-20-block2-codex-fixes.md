# Block 2 (T3, T4): Codex review fixes

Date: 20 Dec 2026. Branch `claude/project-thread-i9f736`, pull request 6.
Review: Codex deep review of f66824e (pasted by the owner, 20 Dec, 20:11 UK):
7 blockers, 6 should-fix, 4 notes. Nothing is merged.

## Built

Every finding was checked against the code and found real. All of X-1 to X-14 are fixed:

- X-1: "Take out" on a new item also takes out a price typed for it when no
  trader would still offer the item. If another trader still offers it, the
  price stays and shows on that trader's row. Undo brings both back.
- X-2: "Already offered" now checks every Market file that holds the class
  name, so the order of the Market rows no longer matters.
  The service's planner still only warns in this case (block 1 engine,
  unchanged); the screen no longer offers the add.
- X-3: the screen keeps the zone a trader was picked under. A trader file in
  two zones shows each zone's sell-back, and only the clicked place is selected.
- X-4: each coordinate or radius box is its own Undo step.
- X-5: Undo drops remembered failed checks, so a fresh check is asked (F-145).
  Request numbers still guard against late answers.
- X-6: "Put N new prices in the boxes" only fills the prices the preview says
  will change. A price you typed for an item that stays the same is kept. The
  preview says on each row when it keeps or replaces a typed price.
- X-7: Add counts each trader file once, even when it stands in two zones.
  Before and after counts include unsent adds and removals, and count each
  item once. The Add button counts only the traders that get something. The
  note says items, traders and additions separately, and counts an item that
  was already on every chosen trader as skipped.
- X-8: "Tick shown" ticks only the rows on screen.
- X-9: a maximum reputation the file does not state now says so. A maximum
  without a minimum is shown.
- X-10: the "added" and "new prices are in the boxes" notes go away when the
  edits change (Undo, Take out, Send, typing).
- X-11: Send is off for a global sell-back above 100 or a zone radius outside
  1 to 2000 (the F-177 caps the service applies), with a plain message.
- X-12: "Players get back" uses an unsent global sell-back that can be sent,
  marked "global, unsent".
- X-13: the leave dialog now says the unsent changes "have not been written
  or proposed". It no longer says nothing at all was proposed.
- X-14 (note, existing): Ctrl, Shift, Alt or middle click on a sidebar link
  lets the browser open a new tab without the leave dialog. This page keeps
  its edits.

## Tests

- `npx tsc --noEmit -p .`: passed.
- `npx vitest run`: 3305 passed, 0 failed, 2 skipped (119 files, 1 skipped).
- Browser suite (`npx vitest run --config vitest.browser.config.ts`): 70 of
  70 passed after one wording update in the T4 browser test. The first run
  had 69 passed and 1 failed only on the old note wording.
- `node scripts/checks/records.mjs`, `no-third-party.mjs`,
  `approved-screenshots.mjs`: ok.
- New `packages/ui/test/block2-codex-fixes.test.tsx`: 19 tests, one or more
  per finding. 17 fail on the reviewed code. The 2 that pass there are the
  "other order" and "another trader keeps the price" cases, which check that
  the fix does not overreach.
- X-15: both surviving mutations are now caught. Clearing a kept typed price
  fails X-6. Ticking hidden rows fails X-8.

## Commits

- ddf1273 Block 2 Codex fixes: tests first (X-1 to X-14)
- 851c871 Block 2 Codex fixes: X-1 to X-14
- (this report)

## Deviations from the plan

None beyond the four proposed deviations in the block 2 report, which still
wait for the owner (X-17).

## Not done or not checked

- X-15 (part): the old Prices-tab tests (all Market items, more than 900
  rows) are gone with the old screen. That goes with proposed deviation 1.
- X-16: Codex's environment had a `.git` marker above its temp folder, which
  failed one test. One timing test also failed there, and its Chromium made
  favicon requests that returned 404. CI here was green on Ubuntu and Windows.
  This is an environment difference, not block code.
- The engine-level refusal for X-2 (the service still warns rather than
  refuses) was not changed. It belongs to the reviewed block 1 engine and
  would be a behaviour change there.
- Not run on Windows or the owner's PC.

## Decisions needed from the owner

1. The four proposed deviations in the block 2 report (prices reached per
   trader; percentage tool per trader; Add as single items; "Add a category"
   dropped).
2. Should the engine refuse (not just warn about) adding an item a trader
   already offers through a category? I recommend it as a small later step;
   the screen already prevents it.
3. Still open: the `-text` .gitattributes rule for the Studio data folder
   (recommend yes).

The four design questions are settled: 1 later, after block 2; 2 and 3 as
built (pictures approved 20 Dec); 4 agreed.

## Next step (not started until authorised)

A short Codex re-check of these fixes, then the owner's yes to merge PR 6.

## Re-check round (Codex re-check of 78e46da, 20 Dec, 22:25 UK)

Codex found X-1 to X-6 and X-8 to X-14 fixed. It found one new blocker and one test note:

- X-18 (blocker, fixed): an existing single item with an unsent Remove could
  be added back. That showed two "Undo remove" rows, while Send turned
  remove + add into a mode change. Now an item in the file's own single items
  always counts as already offered for Add, even while it is being removed.
  Add says "Already on <trader>" and skips it; "Undo remove" is the way to
  keep it. Two tests (same mode, different mode) fail on 78e46da and pass now.
- X-19 (note, fixed): the X-7 "skipped" test changed category, which cleared
  its ticks. It is replaced by a same-category test that catches Codex's M7
  mutation (passing only addable names to Add).

Tests after this round: `npx tsc --noEmit -p .` passed; `npx vitest run`
3307 passed, 2 skipped; Traders browser file 11 of 11; records and
no-third-party checks ok.
