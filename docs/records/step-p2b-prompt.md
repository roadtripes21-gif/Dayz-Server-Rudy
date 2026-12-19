# Step P2b (Windows fixes F-194, F-195): build prompt

Written 16 Dec 2026. Standing order: run /clear before pasting; the builder writes its report to the branch and pushes. Works on the existing P2 branch, so no new branch and no new pull request: PR 78 grows.

```
STEP P2b only (F-194 and F-195, Windows fixes in the P2 tooling). The owner authorised exactly this and nothing else (16 Dec 2026, docs/records/step-p2b-authorisation.md on origin/main).
Read first: docs/records/current-state.md, CLAUDE.md (Non-negotiables), docs/records/builder-standing-rules.md, docs/reviews/2026-12-16-step-p2/review.md (on origin/main), rows F-194 and F-195 in docs/records/findings-log.md, the "windows-premortem" items 3 and 5 in docs/reports/2026-12-16-step-p2.md (on the P2 branch).
BRANCH: check out the existing branch claude/step-p2-tooling-hardening (git fetch origin, then git checkout it; it holds PR 78). Add commits there and push it. Do NOT create a new branch or pull request, do not merge, never push to main. Your report is docs/reports/2026-12-16-step-p2b.md on that branch. Run /step-preflight only if it can use this branch; otherwise record the baseline counts yourself.
Only these may change: scripts/git-rules.mjs, scripts/guard.mjs (only if it shares the path code), scripts/checks/no-write.mjs, their tests under packages/service/test/, docs/records/guard-hooks.md. Nothing under packages/*/src, server-copy/, the facts database, the charter. If more is needed, STOP and report.

WHAT TO DO (tests first, committed as a separate failing commit; show failing output)
1. F-194: when the hook runs on Windows, a Git Bash style path such as /c/Users/ed/repo (also /d/..., /mnt/c/... if you judge it needed) given to cd or git -C must be turned into C:\Users\ed\repo before it is used, so the branch lookup works and the push rule does not fail open. Make the platform an injected parameter (default process.platform) so the tests can prove the Windows behaviour on Linux. Cover: /c/x, /C/x, a path with spaces, a normal C:\x path unchanged, a Linux path unchanged on Linux. Say plainly what the tests cannot prove (real Windows).
2. F-195: the no-write snapshot (scripts/checks/no-write.mjs and its global-setup use) retries a file read that fails with EBUSY, EPERM or EACCES, 5 tries with a short wait (100 ms growing), then reports a clear message naming the file instead of crashing the whole run. Inject the file reader so a test can make it fail twice then succeed, and fail always. Do not retry on ENOENT.
3. Mutation checks: for each fix remove or flip the fix once, show a test fails, restore.

REPORT
One full run at the end (npx tsc --noEmit -p . and npx vitest run); baseline counts before. Use /checkpoint-report headings. Add to the P2 owner PC check list (docs/reports/2026-12-16-step-p2.md is NOT to be edited; put the added steps in your own report): one extra step to try on Windows, from PowerShell: cd to a repo using the Git Bash style path and run a hook sample that pushes main; it must be refused. Then STOP. Do not start C1.

Reminder to the owner (not for the builder): run /clear before pasting this.
```
