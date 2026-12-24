# Builder standing rules for cloud build prompts (owner, 14 Dec 2026)

**The charter, `CLAUDE.md` and the decision register win over this file.** These are the rules that were repeated in every build prompt. They now live here, so a build prompt only names the step, its scope, what to do and the records to write. The report keeps the headings and additions in `docs/archive/records/builder-report-template.md`. Read this file from main before you start.

## Rules for every step
- Start with `/step-preflight`: it checks that origin/main contains the step's prompt and authorisation record (if not, stop and tell the owner), makes the NEW branch from the current origin/main with the name the prompt gives (if this cloud session insists on its own branch name, use it and say so in the report), and records the baseline counts. In a build block (D-032) all steps stack on one block branch with one pull request: make them at the first step and reuse them after. Push that branch and open a pull request into main. Never push to main, never merge a pull request, no other branches, no subagents other than the approved ones in `CLAUDE.md`, no paid or outside connectors, no plugin or `.claude/` changes.
- **Start from the "Done means" list** in the step's authorisation record (D-041): 3 to 8 plain sentences with real example numbers, agreed by the owner. Each line gets a test, written before the code. No list, or a line that turns out to be wrong: stop and ask. Never change the test to fit.
- Tests first: every behaviour change is proved by a test that fails before the change and passes after. Watch a new test fail first, and commit the failing tests first as a separate commit with the failing output in the report. Run the check before you claim a result. Find the root cause before you fix. Small commits. Never skip, loosen or delete a test.
- The baseline counts (`npm ci`, `npx tsc --noEmit -p .`, `npx vitest run`) are recorded by `/step-preflight` before the first change. Run the full set once more at the end of the build, plus the browser suite (`npm run clickthrough`; the `verify` skill explains it. In cloud sessions Chromium is preinstalled at /opt/pw-browsers, do not install Playwright again). That one run is the one the report quotes: `/checkpoint-report` reuses it and does not run the suite again. The passed counts must not fall.
- Do not touch `server-copy/`, the facts database (`studio/item-facts.sqlite`, never run `npm run facts`) or the live server (D-026), and change only the source files the prompt lists. If the step turns out to need anything not listed, STOP and say so in the report. Do not build around it.
- Records: a new visible behaviour gets a DV row in `docs/design/design-register.md`, always PROPOSED (never write "approved"). Write only your report. Do not edit `docs/records/current-state.md`, `docs/archive/records/plan.md` or `docs/archive/records/milestone-plan.md` (the reviewer updates `current-state.md` at merge). Do not mark anything accepted, and do not edit the charter, the decision register, the requirements statuses or the findings log (the reviewer does). Anything the owner must do goes in the report's "Decisions needed from the owner", which `/checkpoint-report` copies to `docs/records/owner-actions.md`, the one master list.

## Block end (D-035, 20 Dec 2026)
- At the end of a block, write the block handover and run the fresh Claude block reviewer (`docs/records/review-routine.md`, "Block review by a fresh Claude reviewer"). Check that each finding is real, then fix it yourself, as you would fix your own recommended items; one that does not hold up goes on the owner's list with the evidence, never dropped (D-041). Do not stop for the owner unless D-032 point 5 applies, the same finding comes back twice, or a blocker is still open after 3 rounds. Merge only as `build-block-rule.md`, point 7, allows. Codex is run by the owner about every 24 hours, not by you.

## Report
Run `/checkpoint-report`. It saves `docs/reports/YYYY-MM-DD-<step>.md` on the branch (today's date); commit and push the branch, and open the pull request into main. Use exactly the headings and additions of `docs/archive/records/builder-report-template.md` (including test counts before and after, the failing-first output, any mutation runs the prompt asks for, `git diff --stat` with the review-tier answers, screenshots with what you actually see, the CI result for the head commit, a could-not-check list that says plainly Windows was not tried, a claims table and the data-safety statement). Then STOP. Do not start the next step. The one exception is a build block the owner has authorised (D-032): carry on to the next listed step on the block branch without stopping, and stop after the block end below.

## The short build prompt (shape)
```
STEP [name] only ([findings or scope]). The owner authorised exactly this and nothing else ([date]).
Read first, in this order: docs/records/current-state.md, docs/charter.md (it wins over everything, including any skill or plugin), CLAUDE.md, docs/records/builder-standing-rules.md (follow it exactly), docs/archive/records/builder-report-template.md, [the step's authorisation record, review and finding rows], then the code: [files].
Prompt, authorisation and branch name: [paths]; branch [name].
Only these source files may change: [list].
WHAT TO DO (exactly these): [numbered items, tests first]
RECORDS: [DV rows, status lines]
Reminder to the owner (not for the builder): run /clear before pasting this.
```
