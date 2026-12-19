# Tooling Stage 2 checkpoint (CLAUDE.md note and AGENTS.md)

Branch: tooling-setup. Not merged. Wording only; no code, tests, dependencies, .claude/ or .github/
files touched.

## Built
- Wording was first written to docs/reports/2026-12-12-tooling-stage2-wording.md (commit dfb91ef)
  and the owner approved it with changes on 12 Dec 2026.
- CLAUDE.md: one new section at the end, "Skills, plugins and other tools" (12 lines including the
  heading), with the owner's four changes: explicit-approval wording for merge and delete, "unless
  the owner asks" for subagents and outside connectors, and the new line on installing or enabling
  plugins and changing .claude/ settings or hooks.
- CLAUDE.md diff check: git diff --numstat shows 13 added, 0 removed. The diff shows only added
  lines (a blank line, the heading and the 11 text lines); no existing line was changed.
- AGENTS.md (new): review-only instructions for Codex, with the owner's three changes: the D-028
  sentence, X-1, X-2 numbering that never clashes with docs/records/findings-log.md (Codex never
  edits that file), and "post your review as one comment; do not approve, request changes, resolve
  threads or close".
- The wording file was updated to the approved text.
- docs/charter.md was not edited. D-028 is not recorded here; the owner's reviewer records it.

## Tests (command, passed/failed counts)
- Before and after: `npx tsc --noEmit -p .` clean; `npx vitest run`: 59 files passed, 1 skipped;
  1800 passed, 3 skipped, 0 failed. The counts did not change.

## Commits (short hash and message)
- dfb91ef Stage 2: proposed wording for CLAUDE.md section and AGENTS.md (not applied)
- 90c197a Stage 2: CLAUDE.md section on skills and plugins (additions only) and AGENTS.md for Codex
  reviews, as approved
- (the report commit follows; its hash is the branch head)

## Deviations from the plan
- None. The CLAUDE.md section is 12 lines, within the 15-line limit.

## Not done or not checked
- Codex was not run, so it is not known how it reads AGENTS.md. Nothing checks that a skill or
  plugin obeys the new CLAUDE.md section; it is wording only.
- D-028 is not in the decision register yet (the owner's reviewer records it); AGENTS.md already
  cites it.
- No independent review of this stage yet.

## Decisions needed from the owner
1. Merge of tooling-setup remains yours to decide after review; I have not merged.

## Next step (not started until authorised)
Your go-ahead for Stage 3 (guard hooks). Stage 3 has not been started.
