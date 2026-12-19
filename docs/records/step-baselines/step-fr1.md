# Step FR1 baseline

- Step: FR1 (fix the Codex FR blockers in the service write paths: X-1, X-2, X-3, X-4, X-7, X-8, X-9)
- Date: 17 Dec 2026
- Started from `origin/main` commit: bdd9f0e (Merge pull request #105)
- Branch: `claude/funny-wright-h1p0ox` (the branch this cloud session was given; it held nothing that was not already in main)
- Authorisation: the owner's step prompt of 17 Dec 2026. No `step-fr1-prompt.md` or `step-fr1-authorisation.md` file exists on `origin/main`; the prompt named no such files.

| Command | Result |
|---|---|
| `npm ci` | ran, 0 vulnerabilities |
| `npx tsc --noEmit -p .` | passed, no errors |
| `npx vitest run` | 2838 passed, 0 failed, 2 skipped (2840 tests); 93 files passed, 1 skipped (94 files) |
| `cd packages/ui && npx vite build` | built |
| `STUDIO_SHOTS=<dir> npx vitest run --config vitest.browser.config.ts` | 66 passed, 0 failed (66 tests); 10 files passed |

Note: the vitest run ended with the test-baseline notice "2840 tests in 94 files, baseline 2618 in 79". `docs/records/test-baseline.json` is behind the real counts; it is raised in this step.
