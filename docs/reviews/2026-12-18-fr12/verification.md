# Verification of the Codex FR1+FR2 review (18 Dec 2026)

Method: each probe was written as a test first in `packages/service/test/fr3-fixes.test.ts` and shown failing on the head `979886a` before any fix (7 of 12 first probes failed; others passed because they were already guarded).

| Finding | Reproduced | Fix | Guard (mutation) |
|---|---|---|---|
| X-18 | yes | rollback judges working file and index separately; restore is `--worktree` only; index reset only if the entry is the run's | caught (`--staged` back, "always mine") |
| X-19 | yes | `keptStaged` carried to the message; commands exclude it; note says the staged version is the owner's | message part caught; command-exclusion mutation survives only where the message test already asserts no `git reset` (equivalent in the tested case) |
| X-20 | yes | startup uses only batch records byte-identical to `HEAD:<path>` and well formed | both caught (2 extra tests added) |
| X-21 | yes | token includes each listed leftover's identity | caught |
| X-22 | yes | introduced files are removed again when still present and the working bytes are the run's; named only when really not Studio's | caught |
| X-23 | yes | exact bytes and exact `git status --porcelain` per case | by construction |
| X-24 | yes (875/1000 -> 0) | counts reconcile; every individual result must be a pass | caught |
| X-25 | partly | message names the ledger temp file and what to do; Studio leaves it; retry test passes after owner moves it | message wording mutation equivalent (path also in text); Fix-preview listing of a provably-Studio `.json.tmp` NOT done (offered as a choice) |
| X-26 | yes | HEAD read once, re-checked before start, token includes summary and entry count | caught |
| X-27 | n/a | evidence only: Windows checks stay with Ed | - |

Not fixed, for Ed: X-14 (staged-only race note), X-17 and X-27 (Windows, real data, browser evidence), X-25 Fix-preview listing, The windows-premortem was run later (allowed without approval by CLAUDE.md) and is recorded in the FR3 report. (Corrected 18 Dec after Codex X-38; this line first said it was not run.)
Checks: tsc clean; full `npx vitest run` 2900 passed, 2 skipped (2902, 99 files); `npm run clickthrough` 66 passed.
