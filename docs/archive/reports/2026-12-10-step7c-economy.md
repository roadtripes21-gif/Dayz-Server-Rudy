# Step 7c report: Economy fixes (10 Dec 2026)

## Built
Item 1, truly modal dialog (M-06, M-08):
- One reusable dialog (packages/ui/src/shell/ModalDialog.tsx) used for the Types file switch and for leaving the screen.
- Everything behind it, sidebar and header included, is inert and covered. A click on the dark area does nothing.
- Tab and Shift+Tab cycle only between its two buttons. Focus starts on Cancel. Escape is Cancel. Only the confirm button discards.
- When it closes, focus goes back to where it was.
- The browser's back button cannot leave the screen while it is open.

Item 2, nominal and min 0 to 999 (M-07, R-039):
- The boxes show "Use a whole number from 0 to 999 in both boxes." for anything else and the send button stays off.
- Pasting a long number is refused the same way. The box does not cut it silently.
- The service now refuses nominal and min outside 0 to 999 (also the min preview).
- Nominal 0 stays valid. The min rule is unchanged.

Item 3, leaving with unsent edits (M-01):
- With unsent edits, a sidebar link or the browser's back button shows the same dialog: "You have N unsent changes. Leave and lose them?".
- The browser's own leave-page prompt (beforeunload) is set only while there are unsent edits. It is removed after send, discard, put-back, leaving or closing the screen.
- No unsent edits: nobody is warned and nothing changes.

Item 4, typing speed and visibility:
- Rows are memoised (ItemRow.tsx). A keystroke redraws only the edited row.
- An item with unsent edits stays on screen under any Group, Tier or Usage chip, as well as the search. One note: "N shown only because of unsent edits." The Send N count always matches the edited items on screen.
- The note wording replaces the old search note, "(N with unsent edits is shown although...)".

Records and register:
- Design register rows DV-030 to DV-034 added, worded "proposed, awaiting owner decision" (M-03). Requirements, milestone plan and continuity file updated.
- S-04 screenshots refreshed in this environment (M-11). New: s04-12 leave dialog, s04-13 number refusal, s04-14 note under a chip.

## Tests
Tests were written first. What failed before the code:
- Service number-limit file: 19 of 39 failed on the old code (run against the old proposals.ts), 39 pass now.
- Model tests: 3 failed (0 to 999, chips keeping edited rows, keptOnlyByEdit).
- Modal and leave tests (new file, through App): 19 of 24 failed.
- Economy screen test file could not load at first (ItemRow did not exist), so I have no per-test red count for it.
- I also broke the code on purpose (no Tab trap, no inert, no focus return, sidebar not blocked, no sidebar warning, no memo, beforeunload always on, edits not kept under chips, no hashchange guard). Each was caught by a test. Two were first missed (jsdom hid them behind the hashchange guard), so I added direct preventDefault checks.

Final runs, after npm ci (0 vulnerabilities):
- npm ci : passed.
- npx tsc --noEmit -p . : clean.
- npx vitest run : 32 files, 1462 passed, 0 failed (was 30 files, 1357 before this step).
- cd packages/ui && npx vite build : built.
- STUDIO_SHOTS=<scratch dir> npx vitest run --config vitest.browser.config.ts : 4 files, 31 passed, 0 failed. This includes the economy file (20), History, Proposals and the typing-speed measurement. The economy file ends with a check of no console errors, failed requests or outside requests.
- The approved S-03 and S-06 screenshots are unchanged (the full run went to a scratch dir).

Typing speed, ms per key from the input event to two animation frames:
- Method: same test file (packages/ui/browser/typing-speed.browser.test.ts), copied into a checkout of the code before step 7c (fb39941) and run on the same machine, same session, one run after the other. Real Deer Isle types file (2,083 rows all on screen), real service, Chromium 2560 x 1440, headless, Linux. Three runs each. Figures are median / 90th percentile / max.
- This is a rough guide only. It is headless Linux, not the owner's Windows browser.
- Nominal, 18 keys per run. Before: 1186/1602/1730, 1302/1683/1709, 1200/1483/1628. After: 52/109/128, 71/125/127, 80/111/123.
- Min, 12 keys. Before: 654/720/794, 748/809/886, 661/706/800. After: 60/76/82, 64/79/81, 47/74/80.
- Min with 30 other rows already edited, 4 keys. Before: 711, 860, 744 (median). After: 66, 76, 75.
- Fast burst of 3 keys with no waiting, time to settle. Before: 1,904 / 1,657 / 1,653 ms (run 1). After: 76 / 41 / 39 ms.
- Search, 15 keys. Before: median 34 ms in all three runs. After: median 34 ms. Unchanged and already fast.
- The first "before" attempt hit the 120 s test timeout on the old code, so I raised the timeout for both trees. The method is the same.
- The 7b report said 240 to 350 ms per key. This run measured the old code slower (650 to 1,300 ms), with 3-digit values and repeated rounds. Different method, so do not compare the two reports directly.

Real-browser checks (Playwright driving real Chromium with real mouse clicks and real Tab key presses against the real service and real Deer Isle files; I did not use the app as a person would):
- Leave dialog: edited, clicked History, then real mouse clicks at Proposals, Economy, History and the header. Nothing moved. 25 Tab and 25 Shift+Tab presses: focus only ever on Cancel and "Leave and discard the edits". Back button: stayed. Escape: edit kept, focus returned to the History link. Leave button: left.
- File-switch dialog: sidebar click blocked, 20 Tabs trapped, Escape returned focus to the Types file box.
- Numbers: 1000, 99999, 2147483647, 2147483648, -5, 1.5, abc, empty and a pasted 15 digit number were refused on screen and send stayed off. 0 and 999 worked. Posting 1000, 2147483648, -1 and 1.5 straight to the service got 400 and no proposal was made.
- Edited items under a chip: three edited items stayed visible under a Group chip, then under No tier, No usage and a search with no match, with the note "3 shown only because of unsent edits." and "Send 3 changes".
- Fast typing in four rows: all four values kept, four rows marked as edited.
- Reload with no edits: no prompt. Reload with an edit: the browser's leave prompt fired and the edit was gone after. Put back: no prompt.

## Commits
- 7ad2fe8 Service: refuse nominal and min outside 0 to 999 (step 7c, R-039, M-07)
- 9928860 S-04: modal dialog, leave warning, 0 to 999 on screen, edited items stay visible, memoised rows (step 7c)
- de788ab Typing-speed browser measurement and DV-030 to DV-034 (proposed) in the design register (step 7c)
- e55013b Typing-speed measurement: longer test timeout so the old code can finish (step 7c)
- 2e2a733 Browser tests for step 7c: real Tab, real clicks, number refusal, edited items under chips, reload warning
- 2af0ff6 Browser test: send the refused numbers from the test, not the page, so the page console stays clean (step 7c)
- c6272e4 Step 7c: refreshed S-04 screenshots (built in this environment), new s04-12 to s04-14, records updated
- The report commit follows. Main was merged into the branch first with a normal merge (it fast-forwarded, no merge commit).

## Deviations from the plan
- Escape and Tab are handled with a listener on the whole page while the dialog is open, so they work wherever focus is.
- The search note wording changed with item 4(b), as asked ("the same note as search"). This is DV-033.
- The sidebar and the back button are guarded by a small shared module (leaveGuard) that the screen registers with. The back button puts the address back (it replaces the history entry) and then asks.
- The test probe `rowRenders` lives in the app code (ItemRow.tsx). It does nothing unless a test turns it on.
- The new typing-speed test file stays in the repo as a measurement test, with only a loose cap.
- No new dependency. No Apify, Firecrawl or Perplexity.
- Not touched: parked items P-01 and P-02, accepted risk A-01 (file changing on disk).

## Not done or not checked
- Not run on Windows or on the owner's browser. All timings and real-browser checks are headless Chromium on Linux.
- I drove the app with scripts, not by hand as a person. Screen-reader behaviour of the inert background and the dialog was not tested.
- Safari and Firefox were not tried. If a browser does not support the `inert` attribute, the Tab trap and click cover still work through my own code, but this was not tested there.
- A dialog opened from the sidebar restores focus to the link only if the browser focused it on click. Chrome does.
- Sticky table header: in scrolled screenshots (s04-13, s04-14) the header bar overlaps the row under it. It was there before this step and I left it alone.
- The 0 to 999 limit is the owner's interim limit (L-01). The true limit is still to be checked against the game files.
- The error text for a refused number appears under the Min box even when the bad number is in the Nominal box (existing layout).
- A row kept visible only by an edit has no marker on the row itself, only the note above the table.
- Switching file while a send is in progress (P-01) was not tried or changed.

## Decisions needed from the owner
- DV-030 to DV-034: yes, no or change each. They are proposed, not approved.
- Should a row kept on screen only by an edit also carry a small marker on the row?
- Is 0 to 999 right for now? Typing 4 digits is refused, but a nominal such as 1200 for a stackable item would need the limit raised.

## Next step (not started until authorised)
- Owner review of step 7c. Then whichever of step 6c, step 8 or step 9 the owner authorises.
