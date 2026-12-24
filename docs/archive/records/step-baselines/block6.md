# Block 6 baseline

- Date: 22 Dec 2026. Started from block 5's head 5e9c965 (PR 10, not merged yet), branch `claude/project-thread-ywn820`.
- Fixtures: copied from `Dayz-Server-Fixtures` as CI does, not committed.

| Command | Result |
|---|---|
| `npx tsc --noEmit -p .` | clean |
| `npx vitest run` | 3652 passed, 2 failed, 2 skipped (142 files) |
| Browser suite | not run before the block; block 5 reported 85 passed |
| CI on 5e9c965 | green (Ubuntu, Windows, gitleaks) |

The 2 failures were the builder's own doing, not block 5's: the menu-list tests in `app.test.tsx` and `shell.test.tsx` were edited (for the new Mods link) while this run was still going. CI on 5e9c965 passed both.
