---
name: project-conventions
description: Background facts about the DayZ Server Studio repo (how to run tests, where helpers live, known test quirks, what the guard hook protects). Not for the user to run; read it when working on code or tests here.
user-invocable: false
---

# DayZ Server Studio: working facts (checked against the repo, 24 Dec 2026)

The charter and `CLAUDE.md` win over this. If a fact here no longer matches the repo, the repo wins and this file needs fixing.

## Commands
- Types: `npx tsc --noEmit -p .` (TypeScript 7). Unit and component tests: `npx vitest run` (`vitest.config.ts` at the repo root; it includes `packages/*/test/**/*.test.{ts,tsx}`).
- Browser tests live in `packages/ui/browser/*.browser.test.ts`. Run all of them with `npm run clickthrough`; the `verify` skill has the details, including how to run one file. They skip themselves if `packages/ui/dist` is missing. Chromium is preinstalled in cloud sessions; do not install Playwright.
- `npm run facts` is the only thing that changes `studio/item-facts.sqlite`.

## Test helpers
- Screen tests: `packages/ui/test/eco-fixtures.ts` has `fakeEcoApi`, `typesData`, `FILE`. jsdom tests start with `// @vitest-environment jsdom`.
- Service and browser tests: `makeRepo` in `packages/service/test/helpers.ts` makes a temporary repo; `startService` is in `packages/service/src/index`. Browser tests plant values on copies of the real Deer Isle files in `server-copy/` (for example ACOGOptic 2000 / 1500).
- Random orders, kept from what reviewers used to write and throw away: `export-orders.test.ts` and `percent-orders.test.ts` (service), `proposals-orders.test.tsx` (UI). A full run plays a few fixed ones and some written out by hand. For new ones on top of the written-out ones: `PROPERTY_SEED=<any number> PROPERTY_RUNS=<how many> npx vitest run packages/ui/test/proposals-orders.test.tsx` (in PowerShell set `$env:PROPERTY_SEED=7; $env:PROPERTY_RUNS=300` first, and close that window afterwards: there the numbers stay set, and a full run would play them all). The same two numbers play the same orders again, so a failure can be repeated. In a thread an Export or percentage order takes 10 to 20 seconds, a Proposals order under a tenth of a second.
- `KNOWN FAULT` in `proposals-orders.test.tsx` marks a fault that is not fixed yet, never right behaviour. When it is fixed that test fails and says so: then take the marking out. (F-294 is only counted: `findings-log.md`.)
- Hook scripts live in `scripts/*.mjs`, and their tests in `packages/service/test/` (see `guard-hooks.test.ts`, `owner-reminders.test.ts`, `preflight-nudge.test.ts`).

## Quirks
- React ignores a change event that sets the value the box already holds, so a jsdom test that "types" the same text sees no `onChange`.
- Known timing flakes: `send-lock.test.tsx` "until the list of open proposals is refreshed ..." (F-159, F-196). `modal-leave.test.tsx` "is set only while there are unsent edits" failed once in a full run on 14 Dec and passed on rerun; an earlier load failure of that file is F-065. Rerun a failing file once before calling a failure real.
- Windows cannot be tried in the cloud. GitHub runs the tests on Windows for every pull request; the owner's PC is used only as D-047 says. Say what was not tried.

## Safety nets
- `scripts/guard.mjs` (PreToolUse) blocks writes to the live server and workshop folders (`.claude/protected-paths.txt`), `.pbo` writes outside temp folders, and deleting or overwriting `studio/item-facts.sqlite`. It fails open. `server-copy/` is the working copy and may be edited by the app's own writers.
- Every hook script must exit 0 on bad input and never block by accident.

## Records
Findings: `docs/records/findings-log.md`. Review misses: `docs/records/review-misses.md`. Open owner items: `docs/records/owner-actions.md`. Reports: the description of each pull request, kept in its merge commit (`git log --merges`); before 24 Dec 2026 they are in `docs/archive/reports/`. Design: `docs/design/design-register.md`.
