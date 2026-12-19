# Step C1d baseline

Date: 16 Dec 2026
Started from origin/main: 7e88f03 (merged into the existing branch claude/step-c1-rollback-failure-paths, PR 83, to bring in the review documents)
Branch head before merge: the C1c report commit

| Command | Passed | Failed | Skipped | Test files |
|---|---|---|---|---|
| npm ci | ok, 0 vulnerabilities | | | |
| npx tsc --noEmit -p . | clean | 0 | | |
| npx vitest run (2nd and 3rd run) | 2332 | 0 | 2 | 77 (76 passed, 1 skipped) |

Note: the very first full run after the merge showed 1 failed test (2331 passed); I did not see which one, and two reruns passed with no failure. Treated as a flake (compare F-159); not investigated.
packages/ui not touched in C1d.
