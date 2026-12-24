---
name: checkpoint-report
description: Write the pull request description for a finished step of DayZ Server Studio, with the five headings of CLAUDE.md (Done means; What changed; How it was tested; Not checked; Risk, and how to undo it). Use when a step is built and tested, before opening its pull request or asking for its review.
argument-hint: "[pull request number, if it is already open]"
---

# The report: a pull request description

The charter (`docs/charter.md`) and `CLAUDE.md` win over this skill. The description is the only report (D-042). Do not write a separate report, handover or test count file. This skill never merges, and never touches any branch other than the current one.

## 1. Gather the facts by running commands. Never write a number you did not see.
- `git log --oneline origin/main..HEAD`, `git diff --stat origin/main...HEAD` (three dots: only this branch's changes) and `git status --short`. Commit or explain anything left over.
- Tests: reuse your last full run (`npx tsc --noEmit -p .`, `npx vitest run`, and `npm run clickthrough` if screens changed) when it was made on this exact commit with nothing uncommitted. Otherwise run them now, once.
- Paths and files: if code that touches files or paths changed, start the `windows-premortem` subagent on `origin/main...HEAD`. It is approved and needs no yes. Check what it says, fix what is real, and list the rest under "Not checked".
- The merge rule: does anything in the always-ask list of `docs/records/build-block-rule.md`, section 4, apply? `node scripts/checks/owner-yes.mjs` answers for the files. The other points need your own reading. If you are unsure, the answer is yes.

## 2. Write it
Exactly these headings, in this order (the same as `.github/pull_request_template.md`):
1. **Done means**: the list, the owner's words agreeing it and their date, and for each line whether it is met and which test shows it.
2. **What changed**: a few plain sentences, then the files that matter. Say whether it touches code that writes, restores, exports or deletes server files, and whether it needs the owner's typed yes, and why.
3. **How it was tested**: each command with passed, failed and skipped counts, before and after. Add pictures for a changed screen.
4. **Not checked**: everything you could not run or see, for example the owner's PC or real mods, and any review finding you left, with the reason.
5. **Risk, and how to undo it**: what could go wrong for the owner, how likely that is, and how to put it back.

Plain, short sentences. Say plainly what failed or was skipped. Never write that something was approved unless the owner said so. No file contents from `server-copy/` or `reference/`: this repository is public.

## 3. Publish it
- Push the branch, never `main`. Open the pull request with this description, or update the description of the open one. Keep it true: when a review leads to a fix, change the description too. It becomes the merge message, so it stays in the history.
- Add each thing that needs the owner to `docs/records/owner-actions.md` as `- [ ] <what, in plain words> (<pull request>, <date>)`. Tick nothing yourself.
- Update `docs/records/current-state.md` when where things stand has changed.
- Tell the owner the result in a few plain sentences, starting with what is new or what you need. Then carry on inside the goal, or stop if the goal is finished.
