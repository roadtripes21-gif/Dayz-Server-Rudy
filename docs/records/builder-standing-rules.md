# Builder rules

The charter and `CLAUDE.md` win over this page. How a goal runs, when to stop and when to merge: `build-block-rule.md`. The earlier version is in `docs/archive/records/builder-standing-rules-until-2026-12-24.md`.

## Before you build
- Start from the current `main`. Run `/step-preflight`: it checks the goal and its "Done means" list, and that the branch and the tests are in order.
- Read the decisions and the newest approved pictures for what you are changing.

## While you build
- Tests first. Every change in behaviour has a test that fails before the change and passes after it. Watch it fail.
- Find the cause before you fix a fault.
- Never skip, loosen or delete a test without the owner's yes. When you may change one without asking: `build-block-rule.md`, section 4.
- Do not touch `server-copy/`, `studio/item-facts.sqlite` or a live server, and never run `npm run facts`.
- Small commits. No secrets.

## Before you hand it over
- Run the full set once: `npx tsc --noEmit -p .`, `npx vitest run`, and `npm run clickthrough` when a screen or the service changed. The number of passed tests must not fall. Raise the lowest number allowed (`test-baseline.json`) only in a pull request that needs the owner's yes anyway.
- Open the pictures of the screens you changed, and say in the pull request what you see.
- When code that touches files or paths changed, run `windows-premortem`.
- Run `/checkpoint-report`: it writes the pull request description.

## Pictures and the design register
- Show the owner pictures after each step that changes a screen (D-043). List small details with their pictures in the pull request (D-046).
- New or changed words on a screen go in the milestone's `words-to-see.md` (for milestone 2 in `docs/records/milestone-2/`, on its branch), with what makes them appear. They need no yes and no DV row, and words alone need no picture for the owner, except at the click-through for words the owner cannot bring up (D-052).
- Until milestone 1 is accepted, any other difference from an approved picture also gets a DV row in `docs/design/design-register.md`, marked PROPOSED. After that, approved screens go in the decision register (D-042).
- A picture in `docs/reports/screenshots/` changes only after the owner has approved the new one, in a pull request with the label `restyle`.

## Records
- Never write "approved" without the owner's own words for that exact thing.
- Anything the owner must do or decide goes in `owner-actions.md`.
