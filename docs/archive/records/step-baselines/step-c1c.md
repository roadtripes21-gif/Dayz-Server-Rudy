# Step C1c baseline

Date: 16 Dec 2026
Started from origin/main: c3890d0 (merged into the existing branch claude/step-c1-rollback-failure-paths, PR 83, to bring in the C1b review documents)
Branch head before merge: the C1b report commit

| Command | Passed | Failed | Skipped | Test files |
|---|---|---|---|---|
| npm ci | ok, 0 vulnerabilities | | | |
| npx tsc --noEmit -p . | clean | 0 | | |
| npx vitest run | 2311 | 0 | 2 | 76 (75 passed, 1 skipped) |

packages/ui not touched in C1c: no vite build or browser suite.
