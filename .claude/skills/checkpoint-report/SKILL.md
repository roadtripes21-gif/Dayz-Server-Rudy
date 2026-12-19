---
name: checkpoint-report
description: Write the end-of-step builder report for DayZ Server Studio (docs/reports/YYYY-MM-DD-<step>.md) in the exact headings of CLAUDE.md and docs/records/builder-report-template.md. Use at a checkpoint or at the end of a build step, when the owner asks for the report.
argument-hint: "<step name, e.g. 7f>"
---

# Checkpoint report

The charter (`docs/charter.md`) and `CLAUDE.md` win over this skill. This skill only writes and publishes the report. It never starts the next step, never merges, and never touches any branch other than the current one.

## 1. Read first
- `docs/records/builder-report-template.md` (the required headings and the additions)
- the "Checkpoint reports" section of `CLAUDE.md`
- the step's prompt and authorisation in `docs/records/` if they exist

## 2. Gather facts by running commands. Never write a number you did not see.
- Step name: the argument, else ask the owner. Date: today's date.
- `git log --oneline origin/main..HEAD`, `git diff --stat origin/main...HEAD`, `git status --short` (say if the tree is not clean).
- Tests: reuse the builder's last full run (`npx tsc --noEmit -p .`, `npx vitest run`, and the browser suite if the step touched `packages/ui`) when it was made on the current head commit with a clean tree (`git status --short` empty); copy its passed, failed, skipped and file counts from this conversation or the step's records, and say which run they come from. Run the commands yourself only if no such run exists or the head commit has changed since (the browser suite: `cd packages/ui && npx vite build`, then from the repo root `STUDIO_SHOTS=<scratchpad dir> npx vitest run --config vitest.browser.config.ts`). Never write counts you did not see.
- Baseline ("before") counts: use `docs/records/step-baselines/<step>.md` if it exists (written by `/step-preflight`), else only numbers recorded earlier in this conversation or in the step's earlier commits. If there is none, write "baseline not recorded" and do not guess or reconstruct it.
- CI for the head commit: `gh api repos/{owner}/{repo}/commits/<head>/check-runs`. If none ran or it is still running, say so.
- The tier questions: does the diff touch `packages/*/src`, `server-copy/` or the facts database; does it change the charter, the decision register or an approved decision.

## 3. Write the report
Save as `docs/reports/YYYY-MM-DD-<step>.md`. Use exactly these headings, in this order: **Built; Tests; Commits; Deviations from the plan; Not done or not checked; Decisions needed from the owner; Next step (not started until authorised)**. Then the template's additions: test counts before and after, files changed with the tier answers, screenshots, CI, could-not-check list (say plainly what was not run, for example Windows), claims table, data-safety statement, DV rows (proposed only, never approved). Be plain about anything not run or verified. Plain short lines; no long single lines.

If the diff touches `packages/*/src` or `scripts/` (code touching files or paths), the `windows-premortem` subagent is one of the two approved subagents in `CLAUDE.md` and may run without the owner's approval: start it on `origin/main...HEAD` (three dots), show its findings unchanged, and tick nothing yourself. If this skill is run on a branch where `CLAUDE.md` on `origin/main` does not yet name it as approved, do not start it: add the line `Run windows-premortem on this diff? yes/no` to "Decisions needed from the owner" instead.

Then append each line of "Decisions needed from the owner" to `docs/records/owner-actions.md` as `- [ ] <text> (<report name>, <date>)`, so the SessionStart reminder lists it until the owner ticks it. Do not tick anything yourself.

## 4. Publish and print
- Commit the report on the current branch, with the attribution lines the session instructs, and push that branch. Never push to `main`.
- Print the same text as the final message inside one markdown code block.
- Then STOP. State the next step as "not started until authorised".
