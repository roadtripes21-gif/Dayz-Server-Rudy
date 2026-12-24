# Step FR8 baseline (18 Dec 2026)

FR8 continued a stopped thread on the PR 107 branch, so `/step-preflight` was not run again. The "before" counts are the FR7 final run on 4b5d9a2 (docs/reports/2026-12-18-step-fr7.md): `npx tsc --noEmit -p .` clean; `npx vitest run` 3024 passed, 2 skipped (3026) in 104 files; `npm run clickthrough` 66 passed.
