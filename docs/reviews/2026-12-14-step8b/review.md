# Step 8b review (deep): Codex first, then Claude's calibration review (14 Dec 2026)

Branch `claude/step8b-trader-offers`, head `feffcc2` (PR 48). Tier: DEEP (touches `packages/*/src` and writes server files). This is the D-029 trial: Codex's full review is kept in `codex-review.txt` (verbatim, as pasted by the owner); this file is Claude's own full review and the comparison. **Verdict: do not accept yet; a small fix round is needed.** Nothing here is corrupting data; the ordinary edit, apply and rollback paths work.

## What Claude ran
- CI on the head commit: green on Ubuntu and Windows and the secret scan (checked, not rerun: tests 2277 passed by the builder's count).
- Browser suite (Claude's job, Codex cannot): `vite build`, then the browser config in a scratch copy: 8 files, 61 passed, 0 failed (matches the report). The 11 new screenshots were viewed; the approved screenshots in `docs/reports/screenshots/` are unchanged (the diff only adds 11 files).
- Reproduced Codex's X-1, X-2 and X-6 in temporary test repositories (`claude-repro.test.ts.txt`). X-1: proposal stays pending after its Market entry is replaced; approve 200; apply 201; `bandage` written. X-2: a PATCH replaces a pending proposal's changes, summary changes to "remove the item carp", approval by id works. X-6: with `Cars:1` and `Cars:2`, a mode change edits only the first.
- Read the planner (`trader-offers.ts`), the service changes and the UI panel. Confirmed in code: X-4 (undo remove deletes the mode edit), X-5 (a failed check is remembered for that edit), X-7 (no search box in the category picker), X-8 (first 40 matches, no exact-match-first), X-9 and X-10 (warnings are worked out per operation; currency and price warnings only on additions; first Market copy used).
- Independent fuzz (`claude-fuzz.test.ts.txt`, fixed seed 20261214): 2000 random change lists over all 17 real trader files, half as CRLF copies, checked against an oracle made of native `JSON.parse` and my own model (not the planner's own parser). 1993 plans: 0 refused, 0 faults. In every case the offer matched, no other field changed, line endings were kept, `verifyEdits` passed, and the preview edits gave the same bytes as the stored edits. This is strong evidence for byte-exactness on real file shapes.
- Mutation checks (5 breaks, core planner tests): disabling the Market-membership check, the duplicate check and the deletion slide each failed tests (2, 2, 3). Disabling the final offer comparison (Codex's X-11) passed all 81 tests, and so did disabling the "rest of the file unchanged" check (new, not found by Codex). Code restored; scratch copy only.
- Root cause of the `verifyEdits` problem behind X-3 (Codex described the effect; Claude found why): in `edit.ts`, for a pure deletion the "second view" finds the first changed byte `p`; when the byte at the start of the deleted range equals the byte after it (an indent), `p` lies after the range start, the common-suffix search is capped by `edited.length - p`, and the check wrongly reports "a change was found after the last approved edit". Any whole-line deletion in indented JSON triggers it. Existing steps never made pure deletions, so it never showed.

## Comparison with Codex (the trial)
| | Codex (about 7 minutes) | Claude (this review) |
|---|---|---|
| Blockers | X-1, X-2, X-3 | agree X-1 is real and must be fixed; X-2 is real but older than this step (see below); X-3 is a process question for the owner, not a data-safety fault |
| Found only by Codex | the Market-dependency (GR-100) gap, the approval-binding gap, repeated category names, warnings per operation, the 1000-change cap, stale records lines, report inaccuracies | |
| Found only by Claude | | the layout defect in the screenshots (F-151), the second untested safety check (mutation 4), the root cause of the verifyEdits problem, the independent fuzz result |
| Wrong or overstated | none found wrong | X-2 and X-3 were labelled blockers; both are decisions rather than faults in this step's own code |
| Could not do | browsers and screenshots, CI, Windows | Windows (owner), real mods |

Codex's review was thorough and accurate; every finding I checked was real. It missed only what its container cannot do (looking at screens). On this evidence the exit rule is not triggered: Codex missed no blocker-level fault, and the verification pass did not have to redo its work. The verification pass took a fraction of a full review (reproducing five items, reading the code for the rest), though this first run also needed the full calibration review the trial asked for.

## Verdicts on Codex's findings
| X | Codex | Claude verdict | Recorded as |
|---|---|---|---|
| X-1 | blocker | Agree: GR-100 and GR-041 say a proposal is bound to the files it was made from; this one also depends on Market files. Must fix before acceptance (small). | F-141 |
| X-2 | blocker | Agree it is real; disagree that it blocks 8b. It predates this step, the screen never changes a trader-offer proposal, and it needs a second client. Fix as a later hardening step (bind approval to a proposal revision). Owner decides. | F-142 |
| X-3 | blocker | Agree the prompt's STOP rule was not followed to the letter; disagree that it is a blocker: the workaround is local, disclosed, produces identical bytes (my fuzz) and is tested. Owner decision. | F-143 |
| X-4 | should fix | Agree | F-144 |
| X-5 | should fix | Agree | F-145 |
| X-6 | should fix | Agree (low chance: none of the 17 real files has repeated names) | F-146 |
| X-7 | should fix | Agree | F-147 |
| X-8 | should fix | Agree, but a note: no real Market name is hidden today | F-148 |
| X-9, X-10 | should fix | Agree, warnings only | F-149 |
| X-11 | should fix | Agree, confirmed by mutation, plus one more untested check | F-150 |
| X-12, X-14, X-15 | should fix / notes | Agree: nine real trader files have empty Items, not eight; the 31-file count includes the screenshots; stale line in current-state; absolute claim in `review-routine.md`; AGENTS.md reading order | F-152 |
| X-13 | note | Agree | F-153 |

## Added by Claude
- F-151 (should fix): in `s05-15` and `s05-17` the single-items table is wider than its panel, so the panel has scrolled sideways: item names are cut off on the left and the Remove buttons on the right. At 2560 x 1440 the owner would have to scroll sideways to reach Remove for items. Only a look at the screenshots shows this.
- Cosmetic note (not logged): in `s05-22` a locked category's reason is squeezed into a very narrow column.

## Not checked, and why
- Windows (the owner's click-through; builder and CI cover Windows tests only).
- Real mods and the live server (never touched).
- Parked items P-01 and P-02 (Economy-specific): not retried by hand this time; the Traders screen reuses the same send code, but this was not tried.
- The second independent reviewer (routine step 18) was not run; Codex's review serves as the independent pass in this trial.
