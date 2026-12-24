# Step C1 baseline

- Step: C1 (rollback and apply failure paths: F-168, F-169, F-170, F-175, F-180, F-181)
- Date: 16 Dec 2026
- Started from `origin/main` commit: de55dee (Merge pull request #82)
- Branch: `claude/step-c1-rollback-failure-paths`
- Note: step P2/P2b is not merged to main, so `docs/records/test-baseline.json` does not exist on this branch.

| Command | Result |
|---|---|
| `npm ci` | ran, 0 vulnerabilities |
| `npx tsc --noEmit -p .` | passed, no errors |
| `npx vitest run` | 2256 passed, 0 failed, 2 skipped (2258 tests); 71 files passed, 1 skipped (72 files) |
| `packages/ui` vite build and browser run | not run (step does not touch `packages/ui`) |
