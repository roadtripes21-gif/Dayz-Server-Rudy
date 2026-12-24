# Review of the step 8 fix round, 13 Dec 2026

Branch `claude/step8-traders` at `e90f35e`, report `docs/reports/2026-12-12-step8-fix.md`. **DEEP review** (touches `packages/*/src`). Linux, fresh `npm ci`. Recommends only; nothing merged.

## Verdict
**The fix round does what was asked. No blocker.** Five findings from the first review are closed (F-118, F-119, F-120, F-122, F-123). The builder found one real problem while testing: a very large batch cannot be applied on Windows (F-131). It fails safely, but the new percentage tool makes it easy to reach, so I recommend a small fix before the tool is used on everything.

## What I ran
- `tsc`: clean. `vitest`: **2121 passed, 2 skipped, 0 failed** (first review: 2106; builder's Windows count 2120/3). Browser suite: **52 of 52 passed on Linux**, including the test that failed in the first review (the long-coordinate boxes). CI on `e90f35e`: Ubuntu, Windows and gitleaks green.
- Percentage tool on the real files (`ui2.cjs`): at 110% the button says "Put 991 new prices in the boxes" and one item (the banknote) is listed as not changeable. `ammo_22` (30 to 50) shows "base 40, new 44". `fal` (6020 to 10030) shows base 8025, new 8828 (8025 x 1.1 = 8827.5, rounded up: correct). `expansion_ammo_taser` (1 to 1) gives 2. At 100% nothing changes ("Put new prices" greyed). After "Put new prices" the footer says "991 changes ready to send".
- Warnings: typing 3 for the banknote shows "Currency item: its price sets what the money is worth against every other price" on its row; the proposal for it carries the same note (`notes.mjs`); a normal item's proposal does not. Global sell 100 and 65: no warning; 100.5 and 101: the screen warns, and the proposal for 101 carries "Above 100 pays players more than they paid"; nothing blocked.
- Screenshots viewed: `s05-12` (every position box shows a full 19-character value, trader names wrap at the dot), `s05-9` (global sell 150 with the amber warning, the currency row with its warning text and a "1 proposal made" banner).

## The large-batch problem (F-131), tested
The builder said applying 991 proposals at once fails on Windows because the Git commit message lists every item (`ENAMETOOLONG`). On Linux the equivalent limit is higher, so I forced it: 60 approved price proposals plus a 200 KB summary through `POST /api/batches`. Result: HTTP 500 "Something went wrong inside Studio", and the state is **clean**: HEAD unchanged, no tags, nothing staged, `git status` empty, no ledger file, all 60 proposals still "approved", and a retry with the normal summary applied as batch B-0001. So the claim "nothing written, Git clean" holds. What is wrong is the message (vague) and the cap (about 900 items on Windows, unmeasured).

## Mutation check (new code, `mut2.sh`)
Nine breaks, all caught: base rounded down (2 failures), base taken from Max (7), 100% applying the formula (1), currency note dropped from the service (1), "above 100" at 100 in the service (1) and on the screen (1), currency row warning removed (1), currency not skipped in the percentage (2), "unchanged" ignoring Min (3). The earlier survivor (F-122) is now caught: removing the busy guard fails 1 test. Code restored each time; `git status` clean.

## Claim check
| Claim | Evidence |
|---|---|
| 2120 passed / 3 skipped; browser 51 of 52 on Windows | Linux 2121/2 and 52/52; CI green on both systems |
| 991 of 992 changeable at the real files | Confirmed in the browser |
| 30 of 34 boxes clipped on Windows before the fix | Unverified (not reproduced; the Linux failure in review 1 is consistent) |
| Large batch fails, nothing written | Confirmed by forcing an oversize message (above) |
| 991 proposals send in about 22 s and approve in about 61 s | Unverified; not run |
| Only two service notes changed, no change to what is written | Diff read: `proposals.ts` +9 lines, notes only; the price loop test still passes |
| DV-037..049 marked approved with the condition; DV-045/046 updated; DV-050/051 proposed | Diff of the design register agrees with `step-8-decisions.md` |
| Fix branch does not contain the review files | True; trial merges of the branch into main, and into the PR 41 branch, have no conflicts |

## Findings (continue the log; numbers F-131 on)
| # | Severity | Finding |
|---|---|---|
| F-131 | Should fix | A batch of about 900 or more price proposals cannot be applied on Windows (the commit message lists every item). It fails with a vague "Something went wrong inside Studio" and leaves everything clean. The percentage tool now reaches this limit in one click. Fix: a short commit message (the ledger keeps the full list), in the batch code, which needs the owner's authorisation. Until then, apply in two halves. |
| F-132 | Should fix (low) | The percentage box accepts 0 and 99999. 0 makes 991 prices 0 and 99999 makes them 1000 times bigger (F-121, now with a larger blast radius). Nothing is sent without approval, but it is one keystroke from a bad batch. Suggest refusing 0 and warning above 1000. |
| F-133 | Note | Rounding up makes small prices jump: a price of 1 at 110% becomes 2. This is the owner's "always round up" rule, not a fault; the screen shows the new price per item first. |
| F-134 | Note | Clicking "Put new prices in the boxes" replaces prices already typed in those boxes without saying (F-121, unchanged). |

**Closed, shown by running:** F-118 (long-coordinate test passes on Linux, screenshot s05-12), F-119 (row warning and proposal note, tested and mutated), F-120 (screen and proposal warning at 100.5 and 101, none at 100), F-122 (guard-removal mutation now fails a test), F-123 (tool works on 991 of 992). F-128 is moot (no conflicts). F-121 stays open (see F-132, F-134). F-127 stays open (Windows only).

## Not checked
Windows, the game loading any edited file, 991 proposals through the screens (Proposals page speed), whether a real batch of about 900 is the exact Windows limit, a human click-through of the fix round.

## Owner's quick recheck on Windows (the fix round changed two things)
1. Traders, Zone and positions: pick a zone, check the coordinate boxes show whole numbers like 5117.53369140625 without cut-off.
2. Prices: type 110 in "Price adjustment %". Check `ammo_22` says "30 to 50, base 40, new 44", press "Put new prices", and check the footer counts the changes. Do not send; reload to throw them away.
3. Type 5 for the banknote and see the currency warning. Type 150 in the global sell box and see the "Above 100" warning. Do not send either.

## Decisions for the owner
1. F-131: authorise a small step to shorten the Git commit message of a batch? (recommended: yes, before using the percentage tool on everything).
2. F-132: refuse 0% and warn above 1000%? (recommended: yes, bundle with the F-131 step).
3. At exactly 100% the tool changes nothing (builder's choice, "100 = off"). Keep it? (recommended: yes).
4. DV-050 and DV-051: approve? (recommended: yes).
5. Merge: PR 41 first (records), then the step 8 branch into main. Needs your OK. Step 8 acceptance: see the owner's 13 Dec message.
