# Review of tooling Stage 1b (fix for F-104) - 12 Dec 2026

Reviewer: independent review thread. Build head reviewed: `6c1f918` on `tooling-setup` (Stage 1b on top of Stage 1, `c5556c1`). I recommend; the owner decides. Nothing here is merged.

## Acceptance checklist (from the Stage 1b prompt and F-104)
| # | "Done" means | Result |
|---|---|---|
| 1 | Every `server-copy/` input the golden tests use is copied byte for byte into a snapshot folder; nothing copied that is not in the repo | Met: 8 files; sha256 of each copy equals the original (compared by me) |
| 2 | Golden tests read the snapshots, never the live working copy | Met (ran it, below) |
| 3 | Stored golden files and input hashes unchanged | Met: no golden `*.json` changed; the update command rewrote identical files |
| 4 | Update command writes only `packages/*/test/golden/*.json` | Met (ran it: nothing else changed) |
| 5 | Proof: edit a live file, test still passes, restore, `server-copy/` clean | Met (redone by me) |
| 6 | Touch only the listed files; nothing under `packages/*/src`; no new dependency | Met: no `src`, no `package.json` or lockfile change since Stage 1 |
| 7 | Passed count does not fall | Met |

## Part A: runs
- `npm ci`, `npx tsc --noEmit -p .`: clean.
- `npx vitest run` on **Linux, Node 22**: **59 files passed, 1 skipped; 1801 passed, 0 failed, 2 skipped** (their Windows count: 1800 / 0 / 3). Same under a hostile Git set-up (`HOME`, `XDG_CONFIG_HOME`, `.gitconfig`): 1801 passed.
- Browser suite: not run (no screen touched).

## What I tried
1. **The bug is fixed.** I edited a live value in `server-copy/.../MarketSettings.json` and appended a space to the live vanilla `types.xml`, then ran the golden tests: **13 of 13 passed**. Restored; `git status` clean.
2. **Tampering is still caught.** I changed one value in the snapshot copy: the golden test failed with the plain "the input file changed" message. Restored.
3. **The update command does not touch the snapshots or `server-copy/`.** I ran `node scripts/golden-update.mjs --confirm`: 13 passed and `git status` was empty afterwards (nothing changed anywhere).
4. **Byte exactness incl. line endings.** The vanilla `types.xml` uses Windows line endings (28,378 of them). The folder has `.gitattributes` with `* -text`, so Git never converts them. I read the stored blob straight from Git (`38182a0cdb635ebc`, equal to the original) and also made a clone with `core.autocrlf=true`: the snapshot's hash was still identical.
5. **Helper guards.** `readInput` now refuses any path outside `server-copy/` and `reference/`, reads `server-copy/` paths only from the snapshots, and still reads the read-only `reference/` file in place. Read in the diff.
6. **My own mutation:** I changed the helper so it reads the live file again. **All 13 tests still passed.** So the fix is real, but nothing in the suite would notice if someone undid it (F-108).
7. **Second pass without the report** (fallback allowed by step 18): found F-108 and the size point below.

## Claim table (their report)
| Claim | Verified by |
|---|---|
| 8 snapshots, hashes equal to the originals | Compared all 8 by sha256 myself |
| Blobs read back from Git equal the originals | Done for the vanilla `types.xml`; also CRLF clone |
| `.gitattributes` `* -text` keeps bytes unchanged | `git check-attr`: text unset; autocrlf clone identical |
| No golden JSON changed | `git diff`: none; update command left everything unchanged |
| Update command touches only golden JSON | Ran it: yes |
| Live edit no longer fails the test | Redone: 13 passed |
| 1800 passed before and after | Linux 1801 (same one-test platform gap) |
| Vanilla types.xml snapshot is 940 KB | Matches; folder about 1.9 MB on disk |
| Not run on Linux or Node 22 | Now done here: pass |

## Findings
- **F-104: closed.** Shown fixed by running it (items 1 to 4).
- **F-108 (note, tests).** Nothing in the suite fails if the helper goes back to reading the live files; the fix is guarded only by this review. Cheap fix if you want it: one test that checks `readInput('server-copy/...')` returns the snapshot's bytes, or that the helper never touches a path outside `golden/inputs`.
- **F-109 (note).** A snapshot is only protected by the README and the stored input hash. Someone could edit a snapshot and re-run the update command together; the diff would show it in review. The builder says this themselves.
- **Miss M-37 (mine).** I estimated the snapshots at "about 15 KB". I had forgotten that the vanilla `types.xml` is one of the inputs, so the real size is about 1 MB of text. Harmless, but my number was wrong.

## Not checked
Windows by me (their run is reported); a fresh-agent second reviewer (fallback used); CI (Stage 4).

## Recommendation
Accept Stage 1 (with 1b). Accept the 940 KB `types.xml` snapshot: it is the real vanilla file and gives the most useful golden test. F-105 to F-109 stay open as small notes; none blocks Stage 2.
