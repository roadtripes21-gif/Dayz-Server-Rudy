# Claude check of step 7e (F-032 tests, F-033 wording), 14 Dec 2026

Reviewed: `claude/step7e-economy-notes`, head `76d381f773b2296d6150634d202adbb9808829a5` (PR 52), made from main `2e44420`. Tier DEEP (changes `packages/ui/src`), done as Codex first (6.2 Sol medium) plus this check. Codex's review reached me as a long paste that was cut off in the relay, so this file does not store it; its findings X-1 to X-4 are checked below.

## Verdict (recommendation only)
Step 7e does what was authorised. F-032 is done properly and the F-033 wording is right in every single state. Two repeat-edit sequences show a wrong ending (F-157, F-158); in both, Send stays off. F-158 also exposes an older bug (since step 7c) that matters more than the wording. No blocker. Recommend: approve DV-053, merge 7e, and put F-157 and F-158 into one small later fix.

## What I ran (Linux cloud, scratch copy of the branch)
| Check | Result |
|---|---|
| `npm ci`, `npx tsc --noEmit -p .` | clean |
| `npx vitest run` | 66 files passed + 1 skipped; 2154 passed, 0 failed, 2 skipped (main before: 2144) |
| Browser suite (`vite build`, then browser config) | 7 files, 54 passed, 0 failed (main before: 52) |
| Screenshots | s04-18 is the only new file; no approved screenshot changed (`git diff --stat`) |
| CI on head `76d381f` | PR run: Ubuntu, Windows, gitleaks green. Push run: Windows failed (see F-159), Ubuntu and gitleaks green. On `0e641ff` both runs were fully green, as the report says |

## Acceptance checklist (sources: step-7e-authorisation.md, step-7e-prompt.md, F-032, F-033)
| Line | Result |
|---|---|
| Only `ItemRow.tsx` changed in source; service and core untouched; no new control; 0 to 999 unchanged | Met (diff read: one line) |
| F-032: existing min 999 valid, 1000 blocked; plant guard in the service test | Met |
| F-033: three endings word for word; computed ending unchanged from main; Send off in all three | Met in single states (see X-1, X-2) |
| Tests written first and failing first | Met (report shows 4 of 20 failing before the change; the commit order matches) |
| No test removed or weakened; counts did not fall | Met |
| DV-053 PROPOSED, DV-036 untouched, no "approved" wording, findings log and charter untouched | Met (diff of the register read) |
| One line each in current-state and milestone-plan: "built, awaiting review" | Met |
| Nothing writes to server files | Met (no write path in the diff) |

## Screenshot s04-18 (opened)
2560 x 1440 dark Economy screen. A red banner at the top reads "The price preview failed." The first table row is ACOGOptic with the Nominal box showing 40 (focused) and the Min box showing 1500. Under Min, grey text: "The min (1500) is above the 0 to 999 limit and goes with the nominal change. Type a min from 0 to 999." No mention of a computed min. Below it the two yellow "existing value is above the limit" notes. Footer: "1 change ready to send" with a dimmed Send button. Cosmetic: the blue "In Proposals: P-0001, P-0002, P-0003" chip is cut off by the Nominal box (same family as the known F-009), and the footer wording is F-034.

## Checking Codex's findings
| Codex | My check | Verdict |
|---|---|---|
| X-1 (second nominal edit shows the earlier computed-min ending while the new preview loads) | Reproduced with a held preview. Planted row, nominal 40 resolved with computed 30, min typed back to 1500, then nominal 50 held: the row still says "Computed min 30, you set 1500" and ends "or use the computed min". When the second request fails it switches to "Type a min from 0 to 999." Send off throughout. The builder had disclosed this choice (hint first, then pending) in its report | Agree. Recorded as F-157, should fix (low) |
| X-2 (late failure of an earlier request for the same text shows the failed ending) | Reproduced with three held requests (40, 50, 40). Rejecting the first 40 switches the row from "being worked out" to "Type a min from 0 to 999." while two requests are unresolved. **Worse, found by me:** on an ordinary row (no over-limit) the same sequence turns Send ON and shows the error banner while the latest preview is still loading. Cause is old: `onNominal` in `EconomyScreen.tsx` compares only the text, so two requests for "40" look the same. Present since step 7c, not caused by 7e | Agree, and wider than Codex said. Recorded as F-158, should fix (low); not 7e's fault |
| X-3 (service plant test still passes without its throw) | Not a defect: the test also asserts the two planted values, so it still fails when the plant changes nothing. The throw only gives a clearer message | Disagree on severity; note only, no finding |
| X-4 (Codex's origin/main lacked ancestry) | Environment issue in Codex's checkout (its merge base was older than the builder's base). Using 2e44420 gives the nine-file diff | Not a finding |

Only I found: X-2 is a general bug that can turn Send on during a pending preview (not just wording); the mutation gap below; the CI Windows failure; the clipped chip in the screenshot. Only Codex found: A-01 retried at the service boundary (sound, matches the parked record), and the merge-base issue in its own environment.

## Mutation check (my own, on `f013.test.tsx`; each restored, `git status` clean)
| Break | Result |
|---|---|
| `m > 999` to `m >= 999` | 1 test fails (caught) |
| Pending checked before the hint (the F-157 fix) | **All 20 pass: no test covers a hint and a pending request together** |
| Failed ending reuses the computed wording | 2 fail (caught) |
| Pending ending removed | 2 fail (caught) |
| `minOverLimit` removed from `valid` | 9 fail (caught) |
| Computed ending text changed | 2 fail (caught) |
The one survivor is the F-157 gap.

## Parked items
A-01: Codex retried it at the service boundary and I accept that; unchanged code. L-01 unchanged (still 0 to 999). P-03 (Windows click-through) is still the owner's.

## Claims in the builder's report
All checked ones hold: counts 2154 and 54, the failing-first output (4 of 20), the mutation, the three endings, one source line, screenshot description, DV-053 PROPOSED. "CI green on 0e641ff in both runs" is true. Not verified: no subagents and no outside connectors (cannot be seen from the repo).

## Windows pre-mortem and owner click-through
1. The longer message wraps in the narrow Min column; check it does not overlap the notes below.
2. The loading wording only shows for a split second; to see it you would need a slow service. The owner cannot easily test it by hand.
3. The Windows CI flake in F-159 may show again on the owner's PC.
4. Line endings in the new test files (CRLF) are covered by CI Windows.
5. No real file has a min above 999, so on real files none of this appears; it is only visible on a planted row.
Click-through: not needed for 7e by itself; it adds nothing to P-03.

## What was not checked
Windows by hand; a slow real service for the loading state; the builder's "no subagents / no connectors" claim; Codex's full text beyond what reached me.
