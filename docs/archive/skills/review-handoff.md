---
name: review-handoff
description: Collect everything a reviewer needs for a finished build step into docs/archive/reviews/<date>-<step>/handoff.md (branch, head commit, diff, review tier answers, claimed findings, test counts, CI). Use when a step is built and going to review.
argument-hint: "<step name, e.g. 7f>"
---

# Review handoff

The charter and `CLAUDE.md` win over this skill. It only gathers facts and writes one docs file. It reviews nothing, judges nothing, merges nothing, starts nothing.

## Gather, by running commands (write only what you saw)
- Branch, head commit (`git rev-parse HEAD`), base (`git merge-base origin/main HEAD`), pull request number and link if one exists.
- `git diff --stat origin/main...HEAD` and `git diff --name-only origin/main...HEAD` (three dots: only the branch's own changes).
- The tier questions from `docs/archive/records/builder-report-template.md`, answered from the file list: touches `packages/*/src`? touches `server-copy/` or the facts database? changes the charter, the decision register or an approved decision? Then the tier by `docs/records/review-routine.md` ("deep" if any is yes, else "light"). Say it is the builder's reading and the reviewer sets the final tier.
- The findings the step claims to fix: from the step's authorisation and prompt in `docs/records/` and the builder report in `docs/reports/`. List ids exactly as written there; add none.
- Test counts: from the step's report and `docs/archive/records/step-baselines/<step>.md` if they exist; otherwise "not recorded". Do not run the suites unless asked.
- CI for the head commit: `gh api repos/{owner}/{repo}/commits/<head>/check-runs`; say if none ran or it is still running.

## Write and stop
Write `docs/archive/reviews/<YYYY-MM-DD>-<step>/handoff.md` with those facts under plain headings, plus a "Read first" list: `docs/records/current-state.md`, `docs/charter.md`, the decision register, `docs/records/review-routine.md`, the step's authorisation, the builder report. Commit it on the current branch (docs only), push that branch, never `main`. Then stop.
