# Review of step P2 (tooling hardening and automatic checks), LIGHT tier, 16 Dec 2026

Branch `claude/step-p2-tooling-hardening` (PR 78), 17 commits against main 2a62150 (builder's base). Reviewer: Claude (cloud). Read-only.

## Verdict
Accept after the owner's Windows PC check passes and CI is green (CI was still running when I looked). Nothing blocking. One decision for the owner (F-193), two small follow-ups (F-194, F-195).

## Checked
- Tests: `npm ci`, `tsc --noEmit` clean; `npx vitest run` 77 files passed, 1 skipped; 2586 passed, 0 failed, 2 skipped (builder's numbers match; up from 2256). Browser suite not run by me (no packages/ui change; builder ran 58 passed).
- Diff: 32 files, none under `packages/*/src`, `server-copy/`, the facts database or the charter. `.claude/settings.json`: the git-rules matcher now `Bash|PowerShell` and the `permissions.deny` for `Skill(superpowers:finishing-a-development-branch)`; the pinned-key test changed in the same commit as the builder says. CI: add-only (screenshot check using the PR file list, records check). CLAUDE.md: the F-190 wording fix only.
- Behaviour, by running `scripts/git-rules.mjs` on sample hook input: `git push origin main` blocked; `sudo git push origin HEAD:main` blocked; `bash -c 'git push origin main'` blocked; `git push origin claude/a:main` blocked; `gh api -X PUT repos/o/r/pulls/1/merge` blocked; `git push -u origin claude/x`, `git status`, `gh api repos/o/r/pulls/1` allowed; a command built from a variable (`git push origin $B`) allowed, which the report lists as an accepted gap.
- Mutation and failing-first evidence is in the report (git-rules 82 of 116 failing first; guard 41 of 78; 38 mutations on git-rules with 2 equivalent survivors). I spot-checked the behaviour above rather than re-running the mutations.
- Charter and decisions: no decision touched. The checks never write server files or the facts database; the no-write check only hashes them. D-031 respected (builder pushed only its named branch).
- The seven automatic checks all exist and the records check (`scripts/checks/records.mjs`) is in CI. The breaks-once demonstrations are in the report.

## Findings
- **F-193 (decision, medium):** the new rule blocks `gh api -X PUT .../pulls/N/merge`, which is also how the assistant merges docs-only PRs under the owner's standing rule of 16 Dec 2026. In a session that loads this repo's hooks, those merges will be refused. Options: (a) keep the block and the owner merges every PR (also what branch protection later enforces); (b) allow merges of a PR when the PR has only docs changes (needs a code change and a network call in a hook: not recommended); (c) allow the assistant's docs merges in a way the hook cannot tell apart: not recommended. Recommended: (a) for builders; the reviewer's cloud session does not load these hooks, as shown by today's merges, so nothing breaks now.
- **F-194 (likely, medium on Windows):** premortem item 5: on Windows, Git Bash style paths (`/c/Users/...`) after `cd` or `-C` become `C:\c\Users\...`, so git-rules fails open there. Not fixed. Recommend a small fix in the next tooling touch, after the PC check shows whether it happens.
- **F-195 (possible):** no-write snapshot reads files without a retry; a Windows lock (EBUSY) could crash the suite start. Recommend a small retry in the next tooling touch.
- **F-196 (note):** `packages/ui/test/send-lock.test.tsx:189` failed once under load for the builder; passed in my run. Same timing family as F-139, F-156, F-159, F-192. C3 brings the shared wait helper (T15).
- Note: baseline measured on Linux; the first Windows run may name a test that skips only on Windows (premortem item 2). The owner's check step 8 covers it.

## Not checked
- Windows (PC check pending); the deny rule in a live session; the CI changes on GitHub until CI finishes; mutations re-run.
- Codex not used (light tier). windows-premortem was run by the builder.
