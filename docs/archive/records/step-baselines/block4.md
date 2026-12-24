# Block 4 baseline

- Date: 21 Dec 2026. Started from `origin/main` f6e1420 (Merge pull request #8, block 3), branch `claude/project-thread-i9f736` (restarted from main; D-031).
- Fixtures: copied from `Dayz-Server-Fixtures` as CI does, not committed.

| Command | Result |
|---|---|
| `npx tsc --noEmit -p .` | clean on block 3's last run (e3810d2, whose code main f6e1420 holds unchanged) |
| `npx vitest run` | 3381 passed, 0 failed, 2 skipped, block 3's last run on the same code |
| CI on e3810d2 | Ubuntu, Windows and gitleaks green |
