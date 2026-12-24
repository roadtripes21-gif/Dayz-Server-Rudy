# Block 1 (Traders T1 and T2) baseline

- Steps: T1 (step 8b engine carry-over) and T2 (v0.9 look, filters remembered per types file)
- Date: 19 Dec 2026
- Started from `origin/main` commit: 4541e4e (Merge pull request #2)
- Branch: `claude/project-thread-i9f736` (the name this cloud session gives)
- Fixtures: copied from `Dayz-Server-Fixtures` main 65ef673 as CI does (`server-copy/`, `reference/`, `golden-inputs/`), not committed.

| Command | Result |
|---|---|
| `npm ci` | ran, exit 0 |
| `npx tsc --noEmit -p .` | passed, no errors |
| `npx vitest run` | 3048 passed, 0 failed, 2 skipped (3050 tests); 105 files passed, 1 skipped (106 files) |
| `cd packages/ui && npx vite build` | built, exit 0 |
| `STUDIO_SHOTS=<scratch> npx vitest run --config vitest.browser.config.ts` | 66 passed, 0 failed (10 files). Run after the T1 engine files were copied in but before they were committed; T1 changes no screen (only the `trader-offer` label in Proposals and an unused API call), so the count is main's. |
