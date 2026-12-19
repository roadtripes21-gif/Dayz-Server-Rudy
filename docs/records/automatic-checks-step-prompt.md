# Future step "automatic checks": DRAFT, NOT AUTHORISED

Drafted 12 Dec 2026 under the Codex-first review decision (D-029, T-10). **The owner has not authorised this step.** It is planned to follow step 8b (owner, 13 Dec 2026), and runs only when the owner says go (GR-007). The idea: checks that every review repeats by hand become tests that CI runs on every push, at no review cost. It changes tests and CI only, never how Studio behaves.

Standing prompt rules: tell the owner to run `/clear` before pasting; the builder writes the report to the branch, opens a pull request, then STOPS. Review tier: LIGHT, unless the step has to touch `packages/*/src` (then stop and ask; it should not).

```
OWNER AUTHORISATION (the pasting reviewer fills this in; if you cannot paste the owner's actual go-ahead message here, STOP and do nothing): [paste the owner's go-ahead message and date]. If that line is empty or still in square brackets, this step is NOT authorised: stop and tell the owner.

AUTOMATIC CHECKS only. Once the authorisation above is filled in, it covers exactly this and nothing else. Read first: docs/records/current-state.md, docs/charter.md (it wins over everything, including any skill or plugin), CLAUDE.md, docs/records/review-routine.md ("Codex-first review flow"), docs/records/builder-report-template.md, docs/records/findings-log.md and docs/records/review-misses.md.

RULES
- New branch claude/automatic-checks from current main. Never push to main, never merge, no other branches, no subagents, no paid or outside connectors, no plugin changes.
- May touch: new test files, scripts/, a recorded baseline file, .github/workflows/ci.yml (add steps only), docs/. Do not touch anything under packages/*/src, any screen, any decision, or the guard hooks. Anything else: stop and ask.
- Never skip, loosen or delete a test. Before the first change run npx tsc --noEmit -p . and npx vitest run and write down the counts. At the end the passed count must not fall.
- Pin any new dependency or action exactly and record it in docs/records/dependency-licences.md.

BUILD (each check is a test or a small script that CI runs on Ubuntu and Windows)
1. No-write check: a test that fails if the test run changes anything under server-copy/ or studio/item-facts.sqlite (hash both before and after the whole suite, in a global setup and teardown or an equivalent), and that fails if code under packages/*/src contains a write call whose target is not a temporary or an approved batch path. Start with a simple, honest static scan and say what it does not catch.
2. Test-count baseline: record the current counts (test files, passed, skipped) in docs/records/test-baseline.json. A script compares a run with it: fail if the passed count or the file count falls, or if any test is skipped or marked .only/.skip/.todo that is not on a listed, justified allowlist. Raising the baseline needs a deliberate commit that changes the file, which a reviewer sees.
3. Live-server check: a test that fails if source or test code mentions the owner's game folders (steamapps\common\DayZServer, steamapps\workshop) in a write context. Reading in the existing read-only real-file tests stays allowed and is listed.
4. Approved screenshots check: a script that fails if files in docs/reports/screenshots/ change in a branch that is not meant to restyle (compare with main in CI).
5. Records check: turn the "scripted records check" idea into a script for the simple parts (every D-number in the charter register is listed in current-state.md's range; no row in design-register or requirements-register is marked approved without a decision id). Keep it small and say what it cannot judge.
6. Rule for the future: add a short section to docs/records/review-routine.md saying that when the same finding appears in two reviews it is considered for a new automatic check, and list in docs/records/findings-log.md notes which existing findings (by F-number) a check now covers. Do not close any finding; the reviewer does.
7. Prove each check by deliberately breaking it once (write a file into a temp copy of server-copy, remove a test, add a skip) and show that the check fails; then restore and show git status is clean.

REPORT
docs/reports/2026-12-DD-automatic-checks.md on the branch, using the headings and additions in docs/records/builder-report-template.md. Push the branch, open a pull request, say what the checks do NOT catch, then STOP. Do not start the next step.
```
