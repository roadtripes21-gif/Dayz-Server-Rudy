# Block 2 (Traders T3 and T4) baseline

- Steps: T3 (Traders main screen, blend v2) and T4 (Add items flow)
- Date: 20 Dec 2026
- Started from `origin/main` commit: 94a6e54 (Merge pull request #5, block 1)
- Branch: `claude/project-thread-i9f736` (restarted from main; D-031)
- Fixtures: copied from `Dayz-Server-Fixtures` as CI does, not committed.

| Command | Result |
|---|---|
| `npx tsc --noEmit -p .` | passed, no errors |
| `npx vitest run` | 3211 passed, 0 failed, 2 skipped (3213 tests); 112 files passed, 1 skipped (113 files) |
| Browser suite | not re-run for the baseline: since its last run (block 1 head 26a4e54, 69/70 with the known r1 timing flake, then CI green) main changed only six docs and settings text files (no code). |
