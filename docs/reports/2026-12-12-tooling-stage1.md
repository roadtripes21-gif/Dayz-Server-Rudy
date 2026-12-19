# Tooling Stage 1 checkpoint (gitleaks, fast-check property tests, golden files)

Branch: tooling-setup (made from origin/main fc5d7a7, which includes the Stage 0 record and the tag
recovery-before-tooling-setup). Not merged. Nothing under packages/*/src, no screen, no decision and
no finding was touched.

## Built
- Checks before starting: tag recovery-before-tooling-setup exists;
  docs/records/tooling-setup-decision.md on main says the owner approved the Stage 0 record.
- A. gitleaks: `.gitleaks.toml` (default rules, no allowlist, each choice explained in the file).
  `scripts/gitleaks-scan.mjs` downloads gitleaks 8.30.1 into a cache folder outside the repo (under
  %LOCALAPPDATA%\dayz-studio-tools), checks the SHA-256 against the value written in the script
  (windows x64: d29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e, from the release's
  own checksums file) before unpacking, then scans every commit of every local ref with --redact.
  Run it with `node scripts/gitleaks-scan.mjs`.
- A, result: run several times, last after the history rebuild below. 188 commits scanned at first
  (about 68.7 MB), NO leaks found, every time.
- B. fast-check 4.11.0 pinned exactly (pure-rand 8.4.2 comes with it; both MIT, licence read from
  the installed packages). New test files, tests only:
  - packages/core/test/property-helpers.ts: fixed seed 20261212, 200 cases per property by default,
    5 second limit per case. Other seeds and sizes only by environment variables (PROPERTY_SEED,
    PROPERTY_RUNS).
  - packages/core/test/property-readers.test.ts (9 tests): (a) readPbo plus reading every entry,
    parseConfigBin and parseConfigCpp given noise, nearly valid files (bytes overwritten or cut) and
    token soup or 4,000-deep nesting only ever throw PboError or ConfigError, and finish in time.
    (b) lzssDecompress given arbitrary bytes and a declared size (negative, NaN, Infinity, 2^53,
    over the cap) returns exactly the declared size or throws PboError and never exceeds the cap; a
    small encoder written inside the test file round trips random data (including references that
    reach before the start) and a whole Cprs PBO entry. (d) int64 in config.bin: safe values come
    back as numbers, others as {raw: exact digits}, single values and inside arrays, around +-2^53
    and the int64 limits.
  - packages/core/test/property-facts.test.ts (4 tests): (c) buildFacts with the same configs in any
    order gives an identical whole result (items, entry hashes, counts); a fact in conflict never
    carries a value or an inheritedFrom entry; requiredAddons rings, self-requires and unknown names
    never crash it and order still does not matter; parent loops and class names differing only by
    case never crash it.
  - packages/service/test/property-scan.test.ts (1 test): scanMods over a temporary mods folder
    holding arbitrary or damaged PBOs, a loose config.bin and a loose config.cpp never throws,
    reports only known statuses, and buildFacts over the result never throws.
  - Every property also counts that both sides were reached (a result and an error; real conflicts;
    really reordered inputs), so none passes by never testing anything.
- C. Golden files (12 in packages/core/test/golden, 1 in packages/service/test/golden), made only
  from files already in the repo and read only: vanilla types.xml, two mod types files,
  cfglimitsdefinition.xml with its user file, a Market category, MarketSettings.json, a trader zone,
  the Deer Isle traders.map, and the test fixtures (SAMPLE_CPP and SAMPLE_TREE through both config
  readers, a built PBO, buildFacts, and a scan of a synthetic mods folder). Each stores counts,
  names and a SHA-256 of the canonical output, plus the input file's own size and SHA-256. Files are
  rewritten only by `node scripts/golden-update.mjs --confirm`; a normal run never writes (checked:
  golden folder hashed before and after a normal run, identical), and a missing golden file is a
  failure. The helper refuses to write anywhere except packages/<pkg>/test/golden. Nothing was
  written to server-copy/ or reference/ (git status of both is clean).
- docs/records/dependency-licences.md: each tool's row is in the same commit as its pin (gitleaks in
  1A, fast-check in 1B), and its row is removed from "Planned tooling". The launch test passes.
- Golden helper: if an input file's own SHA-256 differs from the stored one, the test says plainly
  "the input file changed" (with the file name) before any diff of the summary. Checked by changing
  one stored hash by hand.

## Tests (command, passed/failed counts)
- Before the first change (origin/main): `npx tsc --noEmit -p .` clean; `npx vitest run`: 54 files
  passed, 1 skipped; 1773 passed, 3 skipped, 0 failed.
- At the end, after a real `npm ci` (not a dry run): `npx tsc --noEmit -p .` clean; `npx vitest
  run`: 59 files passed, 1 skipped; 1800 passed, 3 skipped, 0 failed. That is 1773 plus 27 new tests
  (14 property, 13 golden), so the existing tests still give 1773. No test removed, skipped or
  loosened.
- Extra exploration, not part of the suite: PROPERTY_SEED=1, 2 and 3 with PROPERTY_RUNS=20000 on the
  core property files (13 tests each): all passed. PROPERTY_SEED=7 with 1,500 cases on the scan
  property: passed.
- Time added: the property files take about 0.25 s, 0.25 s and 0.6 s on their own and the golden
  files well under a second in the vitest report. The full-suite durations (33.98 s before, 31.67 s
  and 37.61 s after, in different runs) were separate runs and are not a valid before/after
  comparison.

## Commits (short hash and message)
- 71d13b6 Stage 1A: gitleaks config, pinned-release history scan script, licence row
- dc69610 Stage 1B: add fast-check 4.11.0 (exact pin, lockfile additions only) and its licence row
- b98863c Stage 1B: fast-check property tests (readers, Cprs, int64, buildFacts, scan); fixed seed,
  bounded runs
- 5a1aadc Stage 1C: golden-file tests (real server-copy/reference files read-only, fixtures) and the
  explicit golden-update command
- 1f15cb4 Stage 1: checkpoint report
- 0642923 Stage 1: report lists its own commit hash
- (one last commit adds this line to the report; its hash is the branch head)
- The first version of these commits (5065ad6, a3bd3cf, e96f438, c39e021, 69b0a01) is kept on the
  local branch tooling-setup-pre-rebuild. I rebuilt the history once, before any push, so that each
  tool's licence row sits in the same commit as its pin and the lockfile holds only the fast-check
  additions. That branch is local only and is not pushed.

## Deviations from the plan
- The baseline was 1773 passed, the prompt expected 1774. It is the number measured before any
  change, so the end count is compared with 1773.
- No property found a fault, so none was left out and there is nothing to hand to the reviewer.
- package-lock.json: npm 11.21.3 first dropped 28 `"peer": true` flags as a side effect. I rebuilt
  the lockfile from origin/main's file and added only the fast-check entry, the pure-rand entry and
  the devDependencies line (41 added lines, none removed). A later `npm install` on npm 11 will
  probably drop those flags again.
- The gitleaks script stores the binary outside the repo (a .gitignore change was not in the allowed
  list). It scans local refs, including remote-tracking branches, not only the current branch.
- I first wrote one golden test saying the cpp and bin fixtures have the same class count; that
  premise was wrong (SAMPLE_CPP has 25 classes, SAMPLE_TREE 9), so I removed that one test I had
  just written. No existing test was touched.

## Not done or not checked
- gitleaks was run and checksum-checked on Windows x64 only. The other platforms' checksums in the
  script were copied from the release's checksums file and were not tried. A scan of uncommitted
  files, of other clones, or of branches that exist only on GitHub and not in this clone was not
  done. The scan covers 188 commits.
- The golden files for real files are tied to the exact contents of the current server-copy/ and
  reference/. When the owner replaces server-copy/ with the install files, those golden tests will
  fail by design ("differs", input hash changed) until the golden update command is run on purpose
  and its diff is read.
- Property tests use 200 cases each by default; the larger runs were done once by hand. They show no
  fault, not that none exists. The fixture builders in packages/core/test/mod-fixtures.ts were
  reused to make valid files; the LZSS encoder in the property test is a separate one inside the
  test file. Real-mod PBOs were not available, so none was tried.
- The 5 second per-case limit is measured after a case returns. It catches a slow case but cannot
  interrupt synchronous code that never returns, which would hang the test worker. It is not a hard
  limit.
- No independent review has been done on this stage. Not run: the browser tests (not part of this
  stage), the app itself (Studio's behaviour was not changed).
- The new tests were not run on Linux or on Node 22 (this PC runs Node 26.15.0); the Stage 4 CI
  covers that later.

## Decisions needed from the owner
1. Is the cache location for the gitleaks binary (outside the repo, under %LOCALAPPDATA%)
   acceptable, or should it live in the repo folder with a .gitignore entry (that needs your OK
   because .gitignore is outside this stage's allowed files)?
2. Golden tests of real files will fail when you replace server-copy/ with the install files. Accept
   this (update on purpose), or should the real-file golden tests be dropped or limited to the
   fixtures?
3. Merge of tooling-setup is yours to decide after review; I have not merged.

## Next step (not started until authorised)
Review of Stage 1 by the independent reviewer, then your go-ahead for Stage 2 (CLAUDE.md note and
AGENTS.md). Stage 2 has not been started.

## Stage 1b note (added 12 Dec 2026)
Review findings F-105 (the decompressor properties do not catch removal of the checksum, distance-0
or size-cap checks) and F-106 (the gitleaks scan covers only the local clone's refs; the Stage 4 CI
job should scan a fresh full clone) are left open on purpose and are not part of Stage 1b.
Finding F-104 is fixed in Stage 1b (see docs/reports/2026-12-12-tooling-stage1b.md).
