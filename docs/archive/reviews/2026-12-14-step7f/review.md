# Step 7f (F-157, F-158): Codex review plus Claude verification pass, 14 Dec 2026

Reviewed: branch `claude/fervent-curie-6e1udt` (PR 55; the builder's cloud session used this branch name), head `a5de8c301ae3eaeb1dd5786623aeae85e6383ad0`, base `07f2e95`. Tier DEEP. Flow: Codex on 6.3 Astra medium did the full deep review (the agreed split), Claude did the verification pass below. Codex's review was complete: it contains the claims table, a mutation table (9 mutations, number 9 survived, which is its X-1), a fixed-seed fuzz (seed 7158, 0 failures), appendices and both closing lists (confirmed by the coordinator from the owner's full paste in the project chat). The preview of it that reached this verification pass was cut off inside the acceptance checklist, so those later parts were not read by this reviewer, and this file does not store the Codex text.

## Verdict (recommendation only)
Both fixes work and the code is right. No blocker. Three notes and one weak-test finding, none of which needs a fix round of its own. Recommend: approve DV-054, merge PR 55, and fold the test fix into the next Economy step.

## What I ran (Linux cloud, scratch copy at the head commit)
| Check | Result |
|---|---|
| `npx tsc --noEmit -p .` | clean |
| `npx vitest run` | 67 files passed + 1 skipped; 2169 passed, 0 failed, 2 skipped (main before: 2154; Codex saw 2168 and 3 skipped in its container) |
| Browser suite | 8 files, 58 passed, 0 failed (main before: 54) |
| Approved screenshots | none changed or added by the branch (`git diff --stat` on `docs/reports/screenshots` is empty) |
| CI on the head | both runs green: Ubuntu, Windows, secret scan |
| Source diff | only `EconomyScreen.tsx` (a per-item request number replaces the text compare; the hint is cleared when a preview starts; typing a min while a preview is pending counts as touched) and `ItemRow.tsx` (pending checked before the hint). Read in full; nothing under service or core |

## Codex's findings, re-run
| Codex | Re-run result | Verdict |
|---|---|---|
| X-1 (should fix): the late-success test settles the same held promise twice, so it cannot cover the order it claims | I wrote my own tests with fresh held promises: 40, 50, 40 held, the third resolves with min 24, then the first resolves with 17: the screen stays 24; and the same with the first one rejecting late: no banner, still 24. Both pass on the real code. Mutations: dropping the success-side guard entirely makes 3 of the builder's tests fail, dropping the failure-side guard also 3, skipping the counter bump on invalid or original values 2, not clearing the hint 2, not marking a min typed during loading as touched 1. So full removal of either guard is caught; only Codex's narrower break (accept a stale success only when a hint exists and the text matches) survives | Agree it is a real test gap in how those two tests are written; the code is correct. Recorded as F-160, note (low). My two tests are a ready replacement |
| X-2 (note): a genuine earlier failure's banner survives a later successful preview | Reproduced: 40 rejected (banner), then 50 resolves with 30: min becomes 30 and the banner "Studio could not work out the min." is still shown | Agree, existing behaviour. F-161, note, not in 7f's scope |
| X-3 (note): after a failed latest preview the previous automatic min stays and Send is enabled | Reproduced: 40 resolves 24, 50 rejected: Send enabled, min box 24, the proposal recorded is nominal 50, min 24 (the computed value for 50 would be 30). Same code path as before 7f; the banner shows and the owner reviews every proposal | Agree. F-162, note. Worth a later decision: after a failure, either keep Send off until the owner types or accepts a min, or restore the original min |
| X-4 (note): A-01 wording overstates the protection | I did not re-run it. Plausible: a proposal made after the file changed is bound to the changed file and is not marked stale | Accept as a wording point for the owner, no finding. Suggest rewording A-01 in `parked-items.md` at the next records change |

## What only I found
Nothing beyond Codex's list on the code; the extra work was confirming the mutation reach (above) and the CI, browser and screenshot checks Codex cannot do.

## Acceptance and records
All lines of Codex's acceptance checklist that are visible were met except the test line (X-1). DV-054 is PROPOSED, DV-053 and DV-036 untouched, no screenshot was added, current-state and milestone-plan say only "built, awaiting review". F-159 and F-034 untouched.

## Not checked
Windows by hand; the owner's click-through (nothing new for it, the loading state lasts a split second); Codex's claims table, mutation table, fuzz and appendices (not read here, see above); X-4 re-run.
