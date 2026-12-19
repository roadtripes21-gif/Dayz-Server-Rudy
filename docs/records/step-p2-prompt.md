# Step P2 (tooling hardening and automatic checks): build prompt

Written 16 Dec 2026. Runs after step P1 is merged to main (done, 16 Dec 2026). Authorised 16 Dec 2026. Standing order: run /clear before pasting; the builder writes its report to the branch and opens the pull request. This step overrides, for the items below only, the "do not touch the guard hooks" and "no plugin or .claude changes" lines of the older drafts (`docs/records/automatic-checks-step-prompt.md`).

```
STEP P2 only (tooling hardening and automatic checks). The owner authorised exactly this and nothing else (date in docs/records/step-p2-authorisation.md; if that file still says "awaiting", STOP).
Read first: docs/records/current-state.md, CLAUDE.md (Non-negotiables), docs/records/builder-standing-rules.md (follow it exactly), docs/records/builder-report-template.md, docs/records/decisions-2026-12-16.md, docs/reviews/2026-12-16/01-tooling-evaluation.md (sections A1 to A6, D and E), docs/records/guard-hooks.md, docs/records/automatic-checks-step-prompt.md (the BUILD list 1 to 7 is part of this step), docs/records/tooling-setup-decision.md, findings F-112, F-113, F-190 in docs/records/findings-log.md. Then scripts/guard.mjs, scripts/git-rules.mjs, scripts/ui-checks.mjs, .claude/settings.json, .claude/skills/*, and the tests in packages/service/test/ for the hooks. Charter in full only if you touch a rule.
Branch claude/step-p2-tooling-hardening from origin/main (it must contain P1). Prompt and authorisation: docs/records/step-p2-prompt.md and step-p2-authorisation.md.
May change: scripts/, packages/service/test/ (hook and check tests), .claude/settings.json and .claude/skills/, .github/workflows/ci.yml (add steps only), test baseline file, CLAUDE.md (one wording fix), docs/records/*.md that the items name. Not packages/*/src (except none), server-copy/, the facts database, the charter. Pin any new dependency exactly and list it in docs/records/dependency-licences.md. If anything else is needed, STOP and report.

WHAT TO DO (tests first; for every hook fix show the test failing before and passing after, and run a mutation proving the new test catches the break)
1. A1: tests that prove guard H1 and H2 really block (exit code and message), plus the SAFE filter, then re-run the evaluation's mutations.
2. A2 and A3: close the git-rules gaps in the evaluation: push of main written as `git push -u origin HEAD` while on main, wrapper words before git, `bash -c` and `sh -c` strings, PowerShell command forms, `gh api` writes to main (refs, contents, merges), a `-C <dir>` form, newline and backtick separators. Use guard's command splitter in git-rules instead of its weaker one. Add the three missing tests (newline, backtick, -C on a scratch repo).
3. A4 items 1 and 3: guard gaps for `git -C <protected path>` and for `sqlite3` writes on the facts database; F-112 (`>|` redirect) and F-113 (backslash inside a word).
4. A5: Windows-path checks that can be tested without Windows (path separators, drive letters, spaces), and say plainly what was not run on Windows.
5. A6: the two skill bugs in the evaluation.
6. T12: the Stop hook skips its test run when nothing changed since the last pass (hash of tracked changes), with a test.
7. Settings deny: add the permission rule that blocks Skill superpowers:finishing-a-development-branch (use the exact current Claude Code syntax; if unsure, STOP and report) and change the one pinned key list in packages/service/test/guard-hooks.test.ts (add 'permissions') in the same commit, saying so.
8. F-190: in CLAUDE.md change "the approved ones in the next section" to "the approved ones in the section above".
9. Automatic checks: the seven BUILD items of docs/records/automatic-checks-step-prompt.md (no-write check, test-count baseline docs/records/test-baseline.json, live-server check, approved-screenshots check, records check, the rule for repeated findings, and breaking each check once to prove it). State what each check does not catch.

REPORT
Run /checkpoint-report. Include the before and after test counts (preflight baseline, one full run at the end), the mutation results, the list of what is NOT caught, a could-not-check list (Windows not tried here), and a section "Owner PC check" listing the exact hook commands the owner should run on the Windows PC afterwards, including a push of main from PowerShell (it must be refused). Do not edit current-state.md or plan.md. Then STOP.

Reminder to the owner (not for the builder): run /clear before pasting this.
```
