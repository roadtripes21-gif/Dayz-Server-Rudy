# Step C1b baseline

Date: 16 Dec 2026
Started from origin/main: 24bb08d (merged into the existing branch claude/step-c1-rollback-failure-paths, PR 83, to bring in the review documents)
Branch head before merge: 0fdabad

| Command | Passed | Failed | Skipped | Test files |
|---|---|---|---|---|
| npm ci | ok, 0 vulnerabilities | | | |
| npx tsc --noEmit -p . | clean (no errors) | 0 | | |
| npx vitest run | 2276 | 0 | 2 | 75 (74 passed, 1 skipped) |

packages/ui not touched in C1b, so no vite build or browser suite.
