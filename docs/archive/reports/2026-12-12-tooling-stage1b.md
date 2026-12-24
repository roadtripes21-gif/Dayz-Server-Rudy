# Tooling Stage 1b checkpoint (fix for F-104, tests only)

Branch: tooling-setup. Not merged. Nothing under packages/*/src, no new dependency.

## Built
- The review file is not on tooling-setup; I read it from origin/claude/project-thread-jcm9yw
  (docs/reviews/2026-12-12-tooling-stage1/review.md, finding F-104).
- Eight server-copy/ inputs used by the golden tests were copied byte for byte into
  packages/core/test/golden/inputs/, keeping the original paths (the folder layout mirrors them,
  because two files are both called types.xml). sha256 of original and copy, printed side by side,
  were identical for all eight:
  - mpmissions/empty.deerisle/db/types.xml 38182a0cdb635ebc54dee0e29aa64e6f620eb0d18e77a9a0c088e83f4e3b5c37
  - mods/ETMedical/types.xml b5447738284e75015459f3e4ab8724bebf277e69fe787ba5c9f818974e695c53
  - mods/Forward Operator Gear/FOG_Types.xml 4234e9c646eed41bd57098dfe5c7aa2be149545d9eeacb01e4f77938772f66da
  - mpmissions/empty.deerisle/cfglimitsdefinition.xml 26629a5256803b95ed0af0440617facf365884853a0621ace09361bcb6e8fa72
  - mpmissions/empty.deerisle/cfglimitsdefinitionuser.xml 31dedc1c26a8a5eff536c15fb5b5f871b59152fdc2a887b850feadecb7c94988
  - mods/DayZ-Expansion-Bundle/Market/Assault_Rifles.json 54d6b519c5aaa9e2c421298536d294bbb63ca80108c6a981e041f811a1cdff97
  - mods/DayZ-Expansion-Bundle/settings/MarketSettings.json db61228534d0097808b546970112300d77f64a05e5aee1dadc64586f8fc50f05
  - mods/DayZ-Expansion-Bundle/traderzones/World.json 2d59b9d72cb44858d48138f40e53626e04fa6f6ed3f84fc3b90715898e3bf507
  Nothing was copied that is not already in the repo.
- inputs/README.md says these are frozen snapshots taken on 12 Dec 2026, never edited by Studio,
  and not updated by the golden-update command.
- inputs/.gitattributes (`* -text`) keeps the snapshots free of line-ending conversion, as for
  server-copy/ itself. The committed blobs were checked: sha256 of types.xml and ETMedical types.xml
  read back from git equals the originals.
- golden-helper.ts: readInput reads any server-copy/ path from the snapshot folder and refuses a
  path outside server-copy/ and reference/. The golden files still record the original path, so no
  golden JSON changed (git shows no change in any golden *.json; running the golden-update command
  rewrote identical files). The reference/ traders.map and the fixtures are read as before.
- The golden-update command still writes only packages/*/test/golden/*.json (the helper's name check
  and folder check are unchanged); it does not touch inputs/, server-copy/ or reference/.
- Stage 1 report: one note added about F-105 and F-106 being left open on purpose.

## Tests (command, passed/failed counts)
- Before: `npx tsc --noEmit -p .` clean; `npx vitest run`: 59 files passed, 1 skipped; 1800 passed,
  3 skipped, 0 failed.
- After: `npx tsc --noEmit -p .` clean; `npx vitest run`: 59 files passed, 1 skipped; 1800 passed,
  3 skipped, 0 failed. No test removed, skipped or loosened.
- Proof: changed `"SellPricePercent": 75.0` to `60.0` in
  server-copy/mods/DayZ-Expansion-Bundle/settings/MarketSettings.json (sha256 changed from
  db61228534d0... to 0eda2ff33071...), ran `npx vitest run packages/core/test/golden.test.ts`:
  12 passed (the file's golden test is unaffected). Restored with git checkout; sha256 is back to
  db61228534d0...; `git status` for server-copy/ and reference/ is clean.
- Golden-update run: `node scripts/golden-update.mjs --confirm` passed 13/13 and left every file
  unchanged.

## Commits (short hash and message)
- 372ea94 Stage 1b (F-104): golden tests read frozen snapshots of server-copy inputs, not the live files
- (the report commit follows; its hash is the branch head)

## Deviations from the plan
- Snapshots keep the original folder paths instead of bare file names, because two inputs are both
  named types.xml.
- The vanilla types.xml snapshot is 940 KB, not small; the review estimated about 15 KB for the five
  smaller inputs.
- The golden test count shown in the proof run is 12 (the service golden test is in another file).

## Not done or not checked
- Not run on Linux or Node 22, and no independent review of this change yet.
- F-105 and F-106 are open on purpose (not part of 1b).
- A snapshot is only protected by the README and by each golden file's stored input hash; nothing
  stops someone editing a snapshot and re-running the update command together.

## Decisions needed from the owner
1. Accept the 940 KB vanilla types.xml snapshot in the repo, or drop that one golden test?
2. Merge of tooling-setup remains yours to decide after review; I have not merged.

## Next step (not started until authorised)
Your go-ahead for Stage 2. Stage 2 has not been started.
