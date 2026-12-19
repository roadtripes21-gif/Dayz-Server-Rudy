# Step C2b baseline

- Step: C2b (fix round for step C2: F-230, F-231, F-232, F-234, F-235, F-237)
- Date: 17 Dec 2026
- Started from branch head: 27c98b0 (Step C2: report and owner actions), the existing branch `claude/step-c2-performance` (PR 97). `origin/main` is at 1fb330e (docs only since the C2 branch point 27a1240).
- Branch: `claude/step-c2-performance` (named by the owner's prompt; no new branch or pull request)
- Platform: Linux (Windows not measured)

| Command | Result |
|---|---|
| `npm ci` | ran, 0 vulnerabilities |
| `npx tsc --noEmit -p .` | passed, no errors |
| `npx vitest run` | 2367 passed, 0 failed, 2 skipped (2369 tests); 80 files passed, 1 skipped (81 files) |
| `packages/ui` vite build and browser run | not run (step does not touch `packages/ui`; the C2 browser run was 58 passed) |
