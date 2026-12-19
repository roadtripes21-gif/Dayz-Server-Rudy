# Review of tooling Stage 1 (gitleaks, fast-check, golden files) - 12 Dec 2026

Reviewer: independent review thread. Build head reviewed: `c5556c1` on `tooling-setup`. I recommend; the owner decides. Nothing here is merged.

## Acceptance checklist (from `docs/records/tooling-setup-decision.md` and the Stage 1 prompt)
| # | "Done" means | Result |
|---|---|---|
| 1 | Only the allowed files touched; nothing under `packages/*/src`, no screen | Met: `git diff` lists only `.gitleaks.toml`, `scripts/`, new tests and golden files, `package.json`, the lockfile and docs. Zero `src` files |
| 2 | gitleaks: default rules, pinned release with checksum, full history, redacted, no secret found | Met (re-run here, see below) |
| 3 | fast-check exact-pinned; licence checked; fixed seed, bounded runs | Met |
| 4 | Properties (a) readers, (b) decompressor + own encoder, (c) buildFacts, (d) int64 | Met; see mutation table for how well they bite |
| 5 | Golden files only from files already in the repo, read-only, never auto-rewritten, nothing written to `server-copy/` | Met for the rules; **not met for stability: F-104** |
| 6 | Licence rows moved in the same commit as each pin | Met |
| 7 | Passed count not lower; no test removed | Met: 1773 before, +27 new |
| 8 | Report in the CLAUDE.md headings, then stop | Met |

## Part A: runs
- `npm ci`, `npx tsc --noEmit -p .`: clean.
- `npx vitest run` on **Linux, Node 22**: **59 files passed, 1 skipped; 1801 passed, 0 failed, 2 skipped.** Their Windows run on Node 26: 1800 / 0 / 3. They said they had not run Linux or Node 22; this covers both.
- Same suite with a hostile `HOME`, `XDG_CONFIG_HOME` and `.gitconfig` (ignore of `*.xml`, `*.json`, autocrlf): 1801 passed, 0 failed. No `studio-gitcfg-*` left behind.
- `fast-check` 4.11.0 and `pure-rand` 8.4.2 are both MIT, read from the installed `package.json` files. The lockfile diff is only these two entries plus the devDependency line (41 added lines, none removed).
- Browser suite: not run (no screen touched).

## Part B and C: what I tried
1. **gitleaks, independently.** The script's two checksums I looked at (Windows and Linux) match the release's own `checksums.txt`. I ran their script on Linux: it downloaded, matched the checksum, scanned **174 commits (all remote branches of my clone), no leaks found**. Then I planted a fake token in a scratch repo and ran gitleaks with their `.gitleaks.toml`: **it reported 1 leak**. So the config is not muted and an empty result means something. (Their 188 commits include a local-only branch; the counts differ for that reason.)
2. **More fast-check seeds, Linux.** Seeds 11 and 12 with 20,000 cases on the core property files: 13 tests passed each. Seed 21 with 1,500 cases on the scan property: passed. No fault found.
3. **Do the new tests bite? My own source mutations** (each applied, the five new files run, file restored; `git status` clean afterwards):
   | Break in `src` | New test files | Existing 1773 tests |
   |---|---|---|
   | P1 decompressor checksum check removed | not caught | caught (3) |
   | P2 distance-0 check removed | not caught | caught (1) |
   | P3 size cap removed | not caught | caught (1) |
   | P4 references before start read 0x00, not space | caught (2) | n/a |
   | P5 int64 always becomes a plain number | caught (1) | n/a |
   | P6 buildFacts order tie broken by read order | caught (2) | n/a |
   | P7 a conflicted fact keeps its value | caught (1) | n/a |
   Every break is caught by something. The new properties add cover for P4 to P7; P1 to P3 are only held by the older tests (F-105).
4. **Golden files: a normal run writes nothing.** I hashed every golden file before and after running the golden tests: identical. A missing golden file fails.
5. **Golden files against the way Studio works (the main finding).** Five of the golden inputs are files under `server-copy/` that Studio itself edits when an approved change is applied (Market categories, MarketSettings, trader zones, the limits files; also the types files). I changed one value in `MarketSettings.json` (what an approved price change looks like) and ran the golden tests: **the test fails** with "the input file changed". Restored afterwards. So the first real apply, or the day you replace `server-copy/` with the install files, turns `npm test` red. The message is plain, but a red suite after every approved batch would hide real failures and tempts people to re-bless the golden files without reading them. See F-104.
6. **Second pass without the report** (fallback allowed by step 18; only the diff, CLAUDE.md and the charter): found F-104 and F-106 below.

## Claim table (their report)
| Claim | Verified by |
|---|---|
| Nothing under `packages/*/src`, no screen | `git diff --name-only`: 0 src files |
| 1773 before, 1800 after (+27: 14 property, 13 golden) | Linux 1801 with the same files; counts match within the usual one-test platform gap |
| gitleaks found nothing in 188 commits | I scanned 174 (my clone): none; planted token is detected |
| Checksums come from the release's checksums file | Windows and Linux values compared with the live file: match. The other four (darwin, arm64) not compared |
| fast-check and pure-rand MIT | Read from `node_modules` |
| Golden normal run never writes | Hash before and after: identical |
| Golden "input changed" message | Reproduced (item 5) |
| Larger seeds all pass | Reproduced with seeds 11, 12, 21 |
| 5 s per-case limit is not a hard limit | Read in `property-helpers.ts`; they say so |
| Not run on Linux or Node 22 | Now done here: pass |
| Rebuilt history before any push | Cannot be verified (local only); the pushed history is clean and each licence row is with its pin |

## Findings
- **F-104 (should fix, tests only).** Golden tests of `server-copy/` files break as soon as Studio (or you) changes those files. Reproduce: change one value in `server-copy/mods/DayZ-Expansion-Bundle/settings/MarketSettings.json`, run `npx vitest run packages/core/test/golden.test.ts`. Fix: store copies of those inputs next to the golden files (about 15 KB for the five server-copy inputs, from files already in the repo), so the tests never read the live working copy; keep the `reference/` file (read-only reference) as it is.
- **F-105 (note, tests).** Properties for the decompressor do not catch removal of the checksum check, the distance-0 check or the size cap (P1 to P3); only the older tests do. The per-case time limit is checked after a case returns, so a never-ending case would hang rather than fail (they say so).
- **F-106 (note).** The gitleaks scan covers the refs in the local clone only. It does not see branches that exist only on GitHub, and the other platforms' checksums were not tried. The Stage 4 CI job should scan a full fresh clone (all history) as well.
- **F-107 (note).** A later `npm install` on npm 11 will probably re-add or drop the lockfile's `"peer": true` flags, making noisy lockfile diffs. Harmless; they say so.
- Process note: they correctly stopped on every uncertainty and reported it; no property found a source fault.

## Not checked
Windows by me (their run is reported); gitleaks on macOS or arm; a fresh-agent second reviewer (fallback used); CI on Ubuntu and Windows (Stage 4).

## Owner PC test (5 minutes, optional)
1. In `<your-folder>`, on the `tooling-setup` branch: `npm ci` then `npm test`. Expect about 1800 passed, 0 failed.
2. `node scripts/gitleaks-scan.mjs`. Expect "no leaks found in the full history".

## Recommendation
Accept Stage 1 **after F-104 is fixed** (a small tests-only follow-up, "Stage 1b", about 15 to 30 minutes). Stage 2 does not depend on it.
