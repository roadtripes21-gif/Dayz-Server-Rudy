# Step C1e (test-only Windows fix for C1): build prompt

Written 16 Dec 2026. Standing order: run /clear before pasting; the builder writes its report to the branch.

```
STEP C1e only (test-only Windows fix for step C1). The owner authorised exactly this and nothing else (docs/records/step-c1e-authorisation.md).
Read docs/records/step-c1e-authorisation.md and docs/records/builder-standing-rules.md on origin/main. Work on the EXISTING branch claude/step-c1-rollback-failure-paths (PR 83); git fetch origin and check it out; no new branch or pull request; never push to main.
THE ONLY CHANGE: in packages/service/test/c1c-fixes.test.ts, the test "a snapshot name of exactly 500 characters that exists is resolved; 501 is refused". On Windows (process.platform === 'win32') git cannot create the 500-character tag (path length limit), so on Windows skip the "exists and is resolved" half (keep the length assertion), with a one-line comment saying why, and keep the "501 characters is refused" assertion running on every system. On Linux the test must behave exactly as before. Change no other file except the report.
Run npx tsc --noEmit -p . and npx vitest run packages/service/test/c1c-fixes.test.ts (on Linux). Commit, push the branch, then write docs/reports/2026-12-16-step-c1e.md (use the checkpoint-report headings, short) on the branch. Then read the Windows CI result of the pushed head (gh api repos/roadtripes21-gif/Dayz-Server-Rudy/commits/<sha>/check-runs) and state it in the report; if Windows still fails, say which test and STOP. Do not start C2.
Reminder to the owner (not for the builder): run /clear before pasting this.
```
