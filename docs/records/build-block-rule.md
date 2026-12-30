# How work is built and merged

For the build process only, not for the app. The charter and its decision register win over this page. It puts D-032, D-035 and D-041 to D-044 into one procedure. The earlier version, with blocks of up to 4 steps, is in `docs/archive/records/build-block-rule-until-2026-12-24.md`.

## 1. A goal
- The owner authorises a goal: one result in plain words, with a "Done means" list of 3 to 8 plain sentences with real example numbers. A goal never starts a milestone (GR-007).
- Claude splits it into steps. Each step is its own pull request, as small as it can be while still working by itself, on a branch named after the goal. A cloud session that is tied to one branch uses that one.
- Write a test for each "Done means" line before the code. If a line turns out to be wrong, stop and ask. Do not change the test to fit.

## 2. Stop and ask the owner
- A new screen: it starts with a picture, unless the owner says to go ahead.
- A design choice that would be hard to change later.
- Anything outside the goal, and a "Done means" line that is wrong.
- Anything that would change `studio/item-facts.sqlite`.
- From the day the owner says there is a live server: any step that would touch it. Until then no work stops to ask about it.
- A review that does not settle (section 3).

A check that waits for the owner's PC is not a reason to stop. It goes on `owner-actions.md`, and only accepting the milestone waits for it (D-047).

## 3. The review
- Every pull request is reviewed by a fresh Claude who did not build it, following `review-guide.md`. Codex's daily review never replaces this (D-049). For documents and for words on a screen, that review is the short check in the guide, and it counts as the review in section 4.
- Check that each finding is real, then fix what you would recommend fixing, without asking the owner. A finding that does not hold up is listed in the pull request with the evidence. None is dropped.
- The first review covers the whole change. Each re-check covers the fixes and whatever they touch, and the last fix is always checked.
- If a blocker is still open after 3 rounds, or the same finding comes back twice, stop patching, rethink the approach and tell the owner in plain words. A blocker is never let through because the limit was reached.
- **Rounds for each area.** Blockers are also counted for each area, over all pull requests. The areas are: Export with the loot files; saving, restoring and History; Economy and sorting; Traders and prices; Proposals. A review by Claude or Codex that finds a blocker in code that was already merged counts as one, however many it finds. A blocker found in a pull request before it merges is not counted here: the limit of 3 rounds above covers that. At three, stop patching, tell the owner at once and make a new plan. The count goes back to zero when a Codex review that covered the area and its last repairs finds no blocker there. Whoever logs the blocker writes the count in `findings-log.md`. The limits above stay, and the first one reached counts. Export starts at zero with this rule, but until milestone 2 is accepted one more blocker there, in normal use, is enough.
- Findings go in `findings-log.md`. A note under D-033 or D-034 goes there too, and the owner is not asked about it: the owner sees the list before accepting a milestone (D-049).
- Codex reviews once a day everything built since its last review (`codex-review.md`). Merging does not wait for it. A blocker it finds in merged code is fixed before new work starts, and Claude tells the owner when the fresh Claude review had missed it. The fix is checked again in the next daily run; there is no extra Codex run in between, except the check of a plan below.
- **A short Codex check of a plan.** For a serious blocker, or one that came back, the owner may run Codex once on the plan for the repair before it is built, with the question how Codex would repair it. It replaces no review. This is the only extra Codex run between two daily reviews.
- Each blocker or "should fix" that Codex finds in Studio also starts a hunt for the same kind of fault in the rest of the program (`review-guide.md`, "Hunts").

## 4. Merging
This section is the one full copy of the merge rule outside the charter. Other files point here.

**Always the owner's typed yes** (a tap on a card is not enough), for a pull request that:
- touches the code that writes, restores, exports or deletes server files, or that keeps the record of them. `scripts/checks/owner-yes.json` names the files;
- changes something the owner has agreed: a decision, a "Done means" line, or an approved screen beyond a small detail (GR-010);
- changes the charter or a rule file: `CLAUDE.md`, `AGENTS.md`, `review-guide.md`, `codex-review.md`, `review-routine.md`, `builder-standing-rules.md`, `what-studio-supports.md`, the other files named in the list, or this page;
- changes what decides whether work passes: the automatic checks, GitHub's settings, hooks, permissions, or a test that is removed or loosened;
- changes how Studio is built underneath in a big way, such as its database or how its main parts fit together;
- adds a dependency, an outside service or a cost.

The yes does not replace the review or the checks. Such a pull request merges only when a fresh Claude review has passed with no blocker open, every required check is green, and the owner has typed the yes.

On GitHub the check "Owner's yes needed" runs when a pull request touches a listed file, and is skipped when it does not. The list covers all of Studio's code except the screens. It reads file names only, so a skipped check does not settle the other points. If you are unsure about any of them, ask.

**Changing a test** (owner, 29 December 2026). Claude may change a test without the owner's yes when it stays as strict or gets stricter: it still checks everything it checked, and still fails for every fault it failed for. Examples: more time for a slow test, unless the time is what it checks; repairing a test that fails by chance; adding a check. A separate reviewer confirms it, and Claude tells the owner each time in one line. Removing, skipping or loosening a test, changing a saved result that tests compare with, changing the general test settings, and any change to `scripts/checks` or `.github` still need the typed yes. The list above still holds too: a change for which `owner-yes.json` asks for the yes, such as any change to a test in `packages/core`, needs it. If you are not sure, ask.

**Without the owner's yes,** Claude may merge a pull request when all of these are true:
- it is part of a goal the owner authorised, and nothing in the list above applies;
- every "Done means" line it covers is met and tested;
- a fresh Claude reviewer has passed it, with no blocker or "should fix" left open;
- every required check is green, the browser tests included.

**This starts with the merge of pull request 17** (owner, 24 December 2026, 11:51 UTC: "Merges can happen"). What it waited for is in place: GitHub requires the browser tests since that day, after five clean runs in a row, and it requires a branch to be up to date before it merges.

A pull request that changes only documents may also merge without a yes, even outside a goal, when nothing in the list above applies, its review has passed with no blocker or "should fix" left open, and every required check is green (owner, 16 December 2026; D-041).

**A pull request that changes only documents makes a short run on GitHub** (D-051), whether or not it needs the owner's yes. The long tests and the browser tests are left out; their checks report green and say so in their log, and that counts as green on this page. What a document is, and what still runs: `public-repo-ci.md`.

A red browser run is looked into and explained to the owner before anything merges.

## 5. After a merge
- Merge with a normal merge commit, and put the pull request description in its message, so it stays in the history (D-042).
- Tell the owner in a sentence or two what is new. If the owner wants it undone, reverse it with a new pull request.
- Update `current-state.md`, `findings-log.md` and `owner-actions.md` when something in them has changed.
- Merging is not acceptance (GR-008). When the owner accepts a milestone, tag that exact commit, for example `accepted-m1`, so the owner can always go back to it.
