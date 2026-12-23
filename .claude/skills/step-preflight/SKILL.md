---
name: step-preflight
description: Start-of-step checks for DayZ Server Studio. Confirms the step's prompt and authorisation files are on origin/main, creates the branch, records the baseline test counts in docs/records/step-baselines/<step>.md. Use when the owner's prompt starts a build step ("STEP ..."), before any work.
argument-hint: "<step name, e.g. 7f>"
---

# Step preflight

The charter (`docs/charter.md`) and `CLAUDE.md` win over this skill. This skill only checks and records. It never starts the step's work, never merges, never pushes to `main`, never starts subagents.

## 1. Check the authorisation is on main
- `git fetch origin`. The step's prompt and authorisation files are named in the owner's prompt (normally `docs/records/step-<n>-prompt.md` and `step-<n>-authorisation.md`). Check each with `git ls-tree origin/main --name-only docs/records/`.
- If either is missing, or the prompt's own authorisation line is empty or still in square brackets, STOP and tell the owner. Write nothing.
- The authorisation record must hold a "Done means" list (D-041): 3 to 8 plain sentences with real example numbers, agreed by the owner. If there is none, STOP and give the owner a proposed list to agree. Steps authorised before 24 Dec 2026 are exempt.

## 2. Branch
- Use the branch name the owner's prompt gives, made new from `origin/main`. If this session insists on its own branch name (cloud sessions often do), use that, start it again from `origin/main` (`git checkout -B <branch> origin/main`; `git reset --hard` is blocked) only if it holds nothing that is not already in main, and say so. Never force-push, never touch another branch. Inside a build block the owner has authorised (D-032), all steps stack on one block branch: make it from `origin/main` at the first step only, and for later steps stay on it without resetting.

## 3. Baseline, by running the commands
- `npm ci`, then `npx tsc --noEmit -p .`, then `npx vitest run`, then for a step that touches `packages/ui`: `npm run clickthrough` (see the `verify` skill).
- Record, for each: command, passed, failed, skipped and the number of test files. Write only numbers you saw. If a command fails or cannot run, record that, with the first error line.

## 4. Record and stop
- Write `docs/records/step-baselines/<step>.md`: step name, date, the `origin/main` commit it started from, the branch, and the counts table. Commit it on the branch ("Step <step>: baseline counts") and push the branch.
- Then STOP and say: "Preflight done. Ready to start step <step>." List anything that failed. `/checkpoint-report` reads this file for the "before" counts. Inside a build block the owner has authorised (D-032), do not stop here: report anything that failed and carry on with the step.
