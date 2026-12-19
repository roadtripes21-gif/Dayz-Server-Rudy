---
name: mutation-check
description: Prove a test actually guards a line. Applies one small, named change (a mutation) to a source or script file, runs the named tests, records which tests fail, then restores the file and confirms the diff is empty. Use when a step asks for a mutation check.
argument-hint: "<file> | <exact old text> | <exact new text> | <test files>"
---

# Mutation check

The charter (`docs/charter.md`) and `CLAUDE.md` win over this skill. This skill never commits a mutation, never edits tests, and never leaves a file changed.

## Rules
- The file must be tracked and under `packages/` or `scripts/`. Anything else: refuse and say why.
- Refuse if `git status --porcelain -- <file>` is not empty (uncommitted changes would be lost by the restore). Tell the owner to commit first.
- The old text must occur exactly once in the file, counted by a command, not by eye. If it occurs zero times or more than once, refuse and show the count.
- Do the whole check in this order, and always do step 4 even if a step failed:
  1. Apply the change with the Edit tool.
  2. Run the named test files with `npx vitest run <files>` (browser tests: the browser config from the repo root). Record the failing test names and the totals.
  3. Judge: at least one named test fails = the test guards the line (caught). None fails = survived: say so plainly, do not "fix" it.
  4. Restore with `git checkout -- <file>`, then run `git diff --quiet -- <file>` and show that it returned 0.
- Expect the type-check hook (H1) to print TypeScript errors after a mutation of a file under `packages/*/src` that breaks types. That is the hook working, not a failure of the check. Prefer mutations that keep the types valid, or note the hook output in the table.
- Several mutations: repeat the whole order for each one, one at a time, never two at once.

## Report
A table, one row per mutation: file, old text, new text, tests run, failed (names), result (caught or survived), restored (yes, diff empty). Say plainly if a test run itself failed for another reason (for example a known flake such as F-159) and rerun that file once to separate the two.
