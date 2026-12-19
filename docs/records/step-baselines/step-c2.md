# Step C2 baseline

- Step: C2 (performance F-171, F-172, F-173, F-183, F-198; apply commit isolation F-222; HTTP status F-212)
- Date: 17 Dec 2026
- Started from `origin/main` commit: 27a1240 (Merge pull request #96)
- Branch: `claude/step-c2-performance` (named by the owner's prompt; the cloud session's own branch `claude/jolly-goldberg-az76mj` held nothing beyond main and was not used)
- Platform: Linux (Windows not measured)

| Command | Result |
|---|---|
| `npm ci` | ran, 0 vulnerabilities |
| `npx tsc --noEmit -p .` | passed, no errors |
| `npx vitest run` | 2341 passed, 0 failed, 2 skipped (2343 tests); 77 files passed, 1 skipped (78 files) |
| `packages/ui` vite build and browser run | not run (step does not touch `packages/ui`) |
