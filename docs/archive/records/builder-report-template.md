# Builder report template and prompt conventions (owner, 12 Dec 2026)

Every build prompt for Claude Code ends with the standing rules below and asks for the report in this shape. The report is written to the branch (`docs/reports/YYYY-MM-DD-<step>.md`), committed and pushed; the owner does not paste output back. The charter and `CLAUDE.md` win over this file; the headings required by `CLAUDE.md` stay exactly as they are.

Standing build rules (branch, tests first, counts, what not to touch, records) now live in `docs/records/builder-standing-rules.md`; a build prompt references that file instead of repeating them (14 Dec 2026). **Builders write only their report** (owner, 16 Dec 2026): they do not edit `current-state.md`, `plan.md` or `milestone-plan.md`; the reviewer updates `current-state.md` at merge. `/checkpoint-report` writes this report and reuses the builder's last full test run.

## Standing prompt rules (T-4, unchanged)
- Outside the prompt's code block, tell the owner to run `/clear` before pasting.
- The builder writes its report to the branch and pushes the branch (never main), opens a pull request (the owner merges), then STOPS and does not start the next step.

## Required headings (from CLAUDE.md)
Built; Tests (command, passed/failed counts); Commits (short hash and message); Deviations from the plan; Not done or not checked; Decisions needed from the owner; Next step (not started until authorised).

## Additions so the reviewer does not have to gather facts (D-029 flow)
Put these under the headings above, or as extra sections after them:
1. **Test counts before and after** (before: `docs/records/step-baselines/<step>.md`; after: the builder's one full run at the end) for `npx tsc --noEmit -p .`, `npx vitest run` and the browser suite: passed, failed, skipped, and the number of test files. Say if the passed count fell and why (it must not).
2. **Files changed**: the output of `git diff --stat main..HEAD`, plus the answers to: does the diff touch `packages/*/src`, `server-copy/`, or the facts database? does it change the charter, the decision register or any approved decision? (Yes to any one makes the review DEEP, as `review-routine.md` says; the reviewer sets the final tier from the whole diff.)
3. **Screenshots**: a list of every new or changed screenshot with its path and one line saying what it shows, and a statement that approved screenshots in `docs/reports/screenshots/` were not changed (or which ones were, and why).
4. **CI links**: the link to the CI run on the head commit, with the result for Ubuntu, Windows, the secret scan and the browser tests (information only for now: a red one does not stop a merge, but say why it is red). If CI has not run or is red, say so.
5. **Could not check** list: everything not run or not verifiable here (Windows-only behaviour, real mod files, the owner's PC), each with why. These go on the owner's PC list.
6. **Claims table**: one line per claim in the report and the evidence (test name, file and line, command output). Start with the step's "Done means" list (D-041): each line, and the test that proves it.
7. **Data-safety statement**: confirm in one line each that nothing wrote to `server-copy/` outside tests' temporary copies, nothing touched `studio/item-facts.sqlite`, and nothing touched the live server.
8. **Deviations from the approved mock-up** as DV rows (proposed, never approved by the builder).
