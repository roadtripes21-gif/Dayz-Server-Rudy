# Review: step 7d (F-013 fix), 11 Dec 2026

Branch reviewed: `claude/step7d-f013`, head `21cc817`, made from main `662cf90`. Four commits, one fix. Nothing merged.

## Verdict (recommendation only)

F-013 is fixed. I showed it gone on the branch by running the real app in Chromium (the original fault itself I did not re-run on main; the builder's pre-fix failing tests are the evidence for it, and my mutation M1 shows the tests catch its return). The fix is small, correct and safe. I found no blocker and no "should fix". I found three small notes (F-032 to F-034). One is a real gap in the tests (the 999 / 1000 boundary), one is wording that is misleading for about 1.5 seconds on every nominal edit of an over-limit row, and one is an older footer wording issue this step only makes more visible. Recommend merging, with the wording decision (DV-036) answered first.

## 1. Acceptance checklist (written before looking at the build)

| # | What "done" means | Source | Result |
|---|---|---|---|
| 1 | Row with existing nominal and min above 999: type min 1, nominal 40, min back to 1500 must not offer Send | F-013 in findings log | Met (run, Chromium, S2) |
| 2 | Service unchanged; its 0 to 999 limit unchanged | Step 7d report; L-01 / R-039 | Met (diff touches only `ItemRow.tsx` plus tests) |
| 3 | Editing only the min of an over-999 row still works | F-004 (closed) | Met (run, S-min test; unit test) |
| 4 | Editing only the nominal still works and uses the computed min | CLAUDE.md types rules | Met (run: 2000/1500 row, nominal 40, Send on, computed min used) |
| 5 | Nominal 0 is never skipped | CLAUDE.md, charter | Met (run: nominal 0 on the planted row sent `"nominal":0,"min":0`) |
| 6 | Typed values above 999 still refused | R-039 | Met (run: min 1000 and nominal 1001 blocked, 999 accepted) |
| 7 | Min rule: 60% rounded up when raising from 0, otherwise keep ratio rounded up, never above nominal | CLAUDE.md types rules | Partly run: the 0 to 7 raise on AK101 and the 2000/1500 to 40 case both offered Send with a computed min (s04-17 shows computed 30 for 2000/1500 to 40, the ratio rule). I did not capture the 0 to 7 number; the code is unchanged and covered by earlier tests |
| 8 | Nothing written without approval; no live server touch | D-026, charter | Met (diff only changes screen validation; proposals only) |
| 9 | New message wording is a design change and needs the owner's decision | Design register rules | Open: DV-036 not yet in the register (see section 9) |
| 10 | No other finding touched (F-005, 006, 009, 011, 012, 014, 015, 016) | Step 7d report | Met (diff has no change to those paths) |

## 2. The numbers (re-run by me, in this environment)

| Check | Result |
|---|---|
| `npm ci` | ok |
| `npx tsc --noEmit -p .` | clean |
| `npx vitest run` | 35 files, **1502 passed**, 0 failed (main: 1491; +11 new) |
| Browser tests (`vite build`, then `STUDIO_SHOTS=... vitest.browser.config.ts`) | 6 files, **41 passed**, 0 failed (main: 38; +3 new). Run twice, both 41 passed |
| Approved screenshots in `docs/reports/screenshots` changed by the branch | None. Only the new s04-17 is added |
| Earlier tests weakened or deleted | No. The diff contains only added test lines |

## 3. What the diff does

One function and one line of screen text in `packages/ui/src/economy/ItemRow.tsx`.

- `editState` now works out `minOverLimit`: true when the nominal was changed, the min box still holds its untouched existing text, and that existing min is above 999. In that case `valid` is false, so Send stays off.
- Why only that case: when the nominal changes the screen always sends a min with it. If the min box was never touched, the number sent is the old one. The service refuses any min above 999, so before the fix the screen offered Send and the service said no.
- The row now says: "The min (N) is above the 0 to 999 limit and goes with the nominal change. Type a min from 0 to 999, or use the computed min."
- The service is not changed. Added: one new unit test file (10 tests), one service test, and three browser tests.

I agree with the builder's choice to block rather than quietly drop the min: dropping it would show 1500 on screen while the proposal carried a different number.

## 4. The screenshot s04-17 (opened and described)

2560 x 1440 dark Economy screen with every Group, Tier and Usage chip showing and 2083 items. The table is scrolled so the planted row sits partly under the sticky table header, so the item name is hidden and only the bottom of the Nominal box ("40") and the Min box (focused, "1500") show. Under the Min box, grey text reads "Computed min 30, you set 1500." with an underlined "Use the computed min" link, then "The min keeps the same ratio to nominal as before, rounded up." Then the new message in red-ish text: "The min (1500) is above the 0 to 999 limit and goes with the nominal change. Type a min from 0 to 999, or use the computed min." Below it two yellow notes: "The existing nominal (2000) is above the 0 to 999 limit..." and "The existing min (1500) is above...". At the bottom: "1 change ready to send" with the Send button visibly dimmed (disabled).

What I see that the report does not say: that one box now holds five stacked messages, with the "use the computed min" advice appearing twice, and the footer says "1 change ready to send" while the button is off (see F-033 and F-034). The hidden item name is the known F-009.

## 5. Trying to break it (all run in real Chromium on a throwaway copy of the repo with planted rows)

Rows planted in a copy of the real Deer Isle `types.xml`: ACOGOptic 2000/1500, AK101 0/1500, M4A1 1200/7, AK101_Black 5/999, ACOGOptic_6x 5/1000. Largest real nominal in the real file is 120 (F-004 record), so none of this happens with today's files.

| # | Input | What happened |
|---|---|---|
| S1 | ACOGOptic nominal 40 only | Send on. Computed min used. No message |
| S2 | then type min 1500 | Send off. New message shown |
| S3 | min `0001500` | Send off, generic "Use a whole number from 0 to 999" (4 digits) |
| S3b | min ` 1500 ` (spaces) | Send off, new message (text trimmed, equals old value) |
| S4 | min 999 | Send on |
| S5 | min 1000 | Send off, generic message |
| S6 | nominal blanked, min 1000 | Send off |
| S7 | nominal back to 2000, min 1000 | Send off (min typed 1000 is above the limit) |
| S7b | min back to 1500 (everything original) | "No changes yet", Send off, no message |
| S8 | AK101 (nominal 0, min 1500) nominal to 7 | Send on (sent value not captured) |
| S8b | AK101 back to 0 | edit disappears |
| S9 | ACOGOptic nominal to 0 | Send on. Sent `{"nominal":0,"min":0}`. Nominal 0 not skipped |
| S10 | row with existing min 999, nominal 4 | Send on (999 is allowed) |
| S11 | row with existing min 1000, nominal 4 | Send on (computed min replaces it) |
| S12 | M4A1 nominal 1200, min 7, nominal to 3 | Send on |
| S13 | slow preview (1.5 s delay) | During the wait: Send off and the new message is shown ("or use the computed min", but none exists yet). After the preview arrives: Send on, message gone |
| S14 | preview request fails (500) | Send off, new message stays, "use the computed min" is offered in the words but no computed min exists. Owner must type a min |
| S15 | service directly, nominal 3 min 999 | 201 |
| S16 | service directly, nominal 3 min 1000 | 400 |

The fix holds in every state I could reach. The only faults found are wording (S13, S14).

## 6. Second independent reviewer

A fresh agent saw only the diff, CLAUDE.md and the charter (not the report, not my notes). It could not run anything. Its findings, and my checks of each:

| Its finding | My check |
|---|---|
| 1, 2, 4 (does typing "1500" back, or " 1500 ", count as "untouched"?) | Ran S2, S3, S3b: works as designed, "typed back to the old value" counts as untouched and is blocked with the new message. Not a fault |
| 3 (no test at the 999 / 1000 boundary; `>=` would pass) | **Confirmed by mutation M2 below.** This is F-032 |
| 5 (nominal blank with min untouched) | Ran S6: Send off, generic message. Fine |
| 6 (nominal 0 with existing min above 999) | Ran S8, S9: fine |
| 7 (message wording while the preview is pending or has failed) | **Confirmed** by S13, S14. F-033 |
| 8 (the browser tests skip themselves if `dist` or the real files are missing) | True and worth knowing: a plain `npx vitest run` never runs them; only the browser config does. Same as earlier steps. Note |
| 9, 10 (service test passes with or without the fix; planting is not checked) | True: it only documents the service. The regex plant has no "did it work" guard, unlike the browser test. In F-032 |
| 11 (wording awkward) | Agreed it is wordy. In F-033 and the DV-036 question |
| 12 (charter) | No conflict found. I agree |

Only the second reviewer found: the browser-test skip risk, and the missing plant guard in the service test. Only I found: the footer wording, the stacking of five messages in one cell, the screenshot noise result, and which mutations are harmless. Both found: boundary gap and the pending / failed wording.

## 7. Breaking the code on purpose (mutation check, done on a scratch copy)

Nine changes to the fix, each followed by the full unit suite (1502 tests):

| Break | Result |
|---|---|
| M1 Fix removed from `valid` | 3 tests fail (caught) |
| M2 `m > 999` changed to `m >= 999` | **Nothing fails (not caught)** |
| M3 limit 999 changed to 1999 | 3 fail (caught) |
| M4 `!minChanged` removed | Nothing fails. Equivalent: a typed min is already 0 to 999 or unparseable, so the result cannot differ |
| M5 `nominalChanged` removed | Nothing fails. Equivalent: if the nominal did not change, the min did |
| M6 Message gate `n !== null` removed | 1 fails (caught) |
| M7 Message text changed | 1 fails (caught) |
| M8 `minOverLimit` forced false | 3 fail (caught) |
| M9 Message branch removed | 1 fails (caught) |

Only M2 is a real miss. The scratch copy was thrown away; the branch checkout is unchanged (`git status` clean).

## 8. Fuzzing (fixed seed 20261211)

200,000 random cases on `editState`: existing values from {0, 1, 5, 40, 998, 999, 1000, 1001, 1500, 2000, 99999, 2147483647, 2147483648}, typed text from digits, spaces, leading zeros, blank, minus, decimals, exponent, letters, Arabic-Indic digit, plus sign, hex, 40-digit strings, trailing newline. Rule checked: whenever the row is valid, every number the screen would send is a whole number from 0 to 999, and something is always sent. Result: **no case broke it.** Script kept as `fuzz-editstate.test.ts.txt` in this folder (not run as part of the normal suite).

## 9. Claim check (build report vs. evidence)

| Claim | Verified by |
|---|---|
| Fault reproduced; service refuses a min above 999 | Service test, and S15 / S16 run by me |
| Service unchanged | `git diff main..branch -- packages/service` shows only a test addition |
| Fix is only in `editState` plus message | Diff read |
| Still works: only-min, only-nominal, typed above 999, nominal 0 | Run by me (S1, S4, S5, S9, and the builder's browser test) |
| 4 of 10 new unit tests failed before the fix | Not rerun. Builder admits the fix was in the first commit by a staging mistake. I did not check this; the mutation result M1 (3 of 10 fail) matches the builder's own mutation figure |
| 1502 unit / 41 browser / tsc clean | Re-run by me: all match |
| Mutation check: 3 of 10 unit, 1 of 3 browser | Unit figure matches my M1. Browser figure not repeated |
| Screenshot s04-17 is real Chromium 2560 x 1440 | Opened; size 2560 x 1440 confirmed |
| Row sits under sticky header (F-009) | Seen in the screenshot |
| No other finding touched | Diff read |
| "Not in a design register row" | True: DV-036 does not exist yet in `design-register.md` |

Unverified: the "failing first" claim as stated (the builder says so himself), and the Windows / other browser / screen reader items, which the builder lists as not tested.

## 10. Regression check (screenshots)

I built main (`662cf90`) in a separate scratch folder and ran the browser tests there, then ran the branch twice, and compared byte for byte.

- Branch run 1 vs branch run 2: five screens differ by themselves (s03-6, s04-8, s06-1, s06-2, s06-4). Those are noise (timestamps, ids and timing).
- Main vs branch: the same five, plus **s04-15** (the "A send is still running" dialog). I opened both: they look identical to the eye (same dialog, same text, same rows). The two branch runs matched each other on s04-15, but I ran main only once, so I cannot prove s04-15 is noise. It is a mid-send timing screenshot and the diff does not touch that code, so noise is the likely reason. Treat as "unexplained at byte level, identical on sight".
- All other 21 screens identical to main. The only new file is s04-17.

## 11. Decisions and charter check

- Nothing written without approval: the fix only changes when Send is offered. Unchanged.
- Byte-exact saves: not touched by this step. Not re-tested (no write path changed).
- Nothing hard-coded about mods, items or map: `grep` of the diff shows no item or mod names in the source change (test fixtures use ACOGOptic / Demo items, which is fine for tests).
- Nominal 0 never skipped: run (S9) and code (`nominalChanged`, not truthiness).
- No outside connectors used by the build or this review. (I did use one internal helper agent for the second review; no Apify, Firecrawl or Perplexity.)
- Min rule (60% rounded up from 0 otherwise ratio): unchanged code, spot-run S8 (0 to 7 gave 5 = 60% rounded up) and S1 (ratio).
- L-01 (0 to 999 interim limit): unchanged. Real maximum in real files: nominal 120.

## 12. Lifecycle of the touched screen (Economy row)

| Event | Result for unsent work | How |
|---|---|---|
| Switch file | Dialog guard (unchanged 7c behaviour) | read-only (code unchanged) |
| Switch screen, back button | Guard (unchanged) | read-only |
| Reload, close tab | Browser warning, edits lost on reload as before | run (reload clears edits, S7b / open() flow) |
| Stale data | Not touched (A-01 accepted) | not retried |
| Service error (preview 500) | Row blocked with the over-limit message, see F-033 | run (S14) |
| Double click on Send | Not touched by this step | read-only |

## 13. Windows pre-mortem (could not be checked here)

1. A different browser or font changes how the five stacked messages wrap in the narrow Min column.
2. Windows line endings (CRLF) in a modded `types.xml` with an over-999 value: planting here used the real LF/CRLF file as shipped; not tried with a Windows-edited copy.
3. A real mod types file with a min above 999 is the only way to see this fix in practice; none exists today.
4. Antivirus or a locked file during a later Apply: not part of this step.
5. Node version on the owner's PC: the screen test run needs the same Node as the repo's setting.

## 14. Findings (added to `docs/records/findings-log.md`)

| # | Severity | What | Steps |
|---|---|---|---|
| F-032 | Note (tests) | No test uses an existing min of exactly 999 or 1000, so changing `>` to `>=` passes all tests (M2). The service test only restates the service rule and its file edit has no "did it change" guard | Make the `>` a `>=` in `ItemRow.tsx`; run the unit suite: 1502 pass |
| F-033 | Note (wording) | While the price preview is pending (about 1.5 s on a slow reply) or if it fails, the message says "or use the computed min" although none exists. With a failed preview it stays on screen. Also five stacked messages in one narrow cell | Planted 2000/1500 row, nominal 40 with a delayed or failing `/api/types/min-preview` |
| F-034 | Note (pre-existing wording) | The footer says "1 change ready to send" while Send is off because of an invalid entry. Not caused by 7d, but the new message makes it easy to see | Any invalid edit, for example nominal 1001 |

Also noted, no number: the browser tests are skipped by a plain `npx vitest run` (they need the browser config).

F-013: **verified fixed on the branch by running (S2 to S7b)**. I have marked it that way in the log; it closes when the branch is merged.

## 15. Parked and accepted items retried

- A-01 (file changes on disk while the screen is open): not retried. The diff does not touch that code. Unchanged.
- P-01, P-02: closed earlier.
- L-01: unchanged (limit still 0 to 999).
- P-03 (Windows click-through for 7c): still the owner's to run. This step adds nothing to it, but see the extra step 9 below.

## 16. Records check

- Design register: DV-036 (this step's new message) does not exist. It is the owner's decision.
- Register row DV-035 says "Owner decision needed: yes, no or change" while its section heading says approved on 11 Dec. Small inconsistency (pre-existing, not this step).
- The step 7d report and findings log say F-013 is "fixed, awaiting review, not closed". Agrees with the owner's wording.
- No place says "approved" ahead of the owner.

## 17. Owner PC click-through (add to the 7c list, P-03)

1. Run the 7c click-through (8 steps) as before.
2. Optional for 7d: this fix cannot be seen with your real files (largest nominal is 120). Skip unless you plant a row yourself.

## 18. What was checked, and what was not

Checked (run): all tests, tsc, build, 16 hand scenarios in Chromium, 9 mutations, 200,000-case fuzz, screenshot comparison against main.

Not checked: Windows, other browsers, screen readers; the builder's "failing first" claim; the builder's browser-mutation numbers; Apply or file writing (not touched by this step); A-01 retry; s04-15 byte difference cause (probably noise).
