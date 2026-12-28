# Current state

One page: what is accepted, what is authorised and what comes next. The charter always wins (`docs/charter.md`, v1.1 with decisions D-001 to D-051), and so does the repository where this page disagrees with it. Claude updates it after a merge.

*Last updated 28 December 2026, on the branch `milestone-2`, after pull request 83, with every piece of the milestone in it, and with everything `main` holds after pull request 78 (the fixes for the Codex findings of 25 and 26 December, the rule on small buttons, D-050, the review rules and the short GitHub run for documents, D-051).*

## Where things stand
- **Milestone 1 is built but NOT accepted.** Only the owner accepts it. What stands in the way is in section 1 of `docs/records/compliance-register-m1.md`.
- **What is built:** Economy (Simple with remembered percentages, Advanced), Traders (prices, add items, add and delete zones and placed traders), Proposals, History with restore and "Fix this for me", Export and Validate, Mods as a health view, and the first-start page. All in the v0.9 look.
- **Studio's working copy** is in its own data folder, by default `D:\DayZ-Studio-Data` (D-038). Studio never touches a live server (D-026), and there is no live server until the owner says there is one (D-043).
- **100% in Economy is each item's stock amount** (D-040): 10 at 120% is 12, and then 110% gives 11.
- **Do not use Export for the real server yet.** The Codex runs of 23 to 26 December found cases where it called different files identical, asked to delete a file that was still there, or still said that nothing had changed while it was checking (F-263, F-297, F-298, F-335, F-338, F-339, F-350). Those faults and the others in Studio (F-264 to F-277, F-299 to F-305, F-334, F-336, F-337, F-342 to F-347, F-349) are fixed. Codex did not agree yet on 27 December, for `main` and for `milestone-2`. On `main` the restore fault F-360 and the Export faults F-364, F-365 and F-367 stay open until milestone 2 is merged (owner, 27 December, 11:17 UTC); on `milestone-2` all four are fixed. On 28 December Codex said no again: Export could take another mod's file for the approved one, miss a file that Git leaves out, or go on when Studio's own loot file was also named as something else (F-530 to F-533, and F-550 to F-553 elsewhere). Those are fixed on `milestone-2` (pull requests 81 and 83), and our own hunt on the two together found no blocker and no "should fix" (`milestone-2/goal-7.md`; it covered `milestone-2` only). The next Codex run decides.
- **The repository** `roadtripes21-gif/Dayz-Server-Rudy` is public. Other people's test files are in the private `Dayz-Server-Fixtures`. `main` takes pull requests only, up to date with `main`, with four green checks (Ubuntu, Windows, secret scan, browser tests). The old `Dayz-Server` is an archive.

## Accepted by the owner
- Milestone 1, steps 1 to 7d and step 8 (reading and writing the files, saving in batches, restore, History, Proposals, Economy, the first Traders screen), the mod reader, the tooling and step P1, 9 to 16 December 2026.
- Merged on the owner's yes, and part of the decision on milestone 1: small Economy fixes (steps 7e and 7f); the clean-up steps and Codex fixes (17 to 19 December); the Traders rebuild and the v0.9 look (pull requests 5, 6, 8 and 9); Economy percentages and Export (10 and 13); Mods (11); the records and instruction files (12 and 14). Pull request 15 changed only documents, and merged under the documents-only rule of 16 December.
- The way of working: pull requests 16 (D-041) and 17 (D-042 to D-049), 24 December 2026. Ordinary work inside an authorised goal now merges without the owner's yes; `build-block-rule.md`, section 4, says what always needs one. Since 26 December a few harmless buttons on an approved screen need no asking (D-050, GR-010). Since 27 December a pull request that changes only documents makes a short run on GitHub (D-051).

## Authorised now
- All fixes before milestone 2 (owner, 25 December, 04:59 UTC): the Codex findings of 24 December and the Proposals faults (F-293, F-294, F-296, F-297 to F-305), merged with pull request 19 on 25 December; and the failed saves of 14 December (F-163) and Studio getting stuck when it is stopped during a save or a restore (F-316 to F-319, F-325, F-326, F-328 to F-330, F-332, F-333), merged with pull request 20 the same day. With that they are done. The Codex findings of 25 December (F-334 to F-341), F-342, found on the way, and what the reviews of their fixes found (F-343 to F-347), merged with pull request 32 on 26 December; small rests are F-348. The fixes for the Codex findings of 26 December about `main` (F-349 to F-351) were authorised by the owner on 26 December, 15:30 UTC ("whatever you can work through including fixes"), and merged with pull request 52 the same day on that message. Small rests are F-359 and F-362; F-360 and F-361 are older faults, found on the way.
- Checks on Windows by Claude (D-047), on GitHub's machines: approving and restoring a Traders change, which failed on the owner's PC on 14 December (F-163), passed there on 24 December with made-up files. The owner cannot check on the PC for now (24 December, 21:30 UTC); what only the PC can show is one line in `owner-actions.md`.
- **Milestone 2** (owner, 25 December, 12:05 UTC; `decisions-2026-12-24.md`): sorting items and tiers; the engine that suggests a stock amount (D-040) and a price for each item; Economy Intermediate; AI proposals with "Why?" and the GBP 20 cap, built and tested with made-up answers only. It is built only on the branch `milestone-2`. The scope, the owner's answers, the seven goals and who changes which files: `docs/records/milestone-2.md`. Goal 1 (groundwork) is built, in pull requests 22, 24 and 25 (`docs/records/milestone-2/goal-1.md`). So is Goal 2 (sorting items into categories and tiers), in pull requests 27, 30, 31, 35, 38, 45 and 53, and the owner's table of tiers by ammunition in 54, with one line not met: most of the tiers were right for 99 of 200 test items (73 when their other colours are hidden too, the honest number for mod items), and the target was 140, which the owner replaced on 26 December (`docs/records/milestone-2/goal-2.md`). So are Goal 3 (Economy Intermediate, pull request 41; `goal-3.md`), Goal 4 (a stock amount for each item, pull requests 37, 40, 46 and 51; `goal-4.md`) and Goal 5 (two prices for each item, pull requests 26 and 39; `goal-5.md`). Goal 6 is built too: the AI settings (pull request 29), and what Claude suggests for the sorting (pull request 59; `goal-6.md`), with the web search switched off and nothing ever sent to Anthropic. So is the small piece that makes the game load the mods' loot files, now whole: the engine (pull request 42), its two screens (48) and its part in Export, which copies each file to the place its line names (56; `loot-files.md`). Whether the game reads them there, only a real server shows. **Goal 7, the joined-up check, is the last one** (`goal-7.md`): one automatic run through the real screens on a copy of the owner's files, from loading to restoring, three fresh reviews of the whole and one of the fixes, no blocker, and what they found is fixed or a note (pull request 60, F-385 to F-398 and F-432 to F-435). What stays open of the milestone: F-371, F-394 to F-398, F-400 to F-431 and F-436 to F-438, all notes. Clearer column names on Suggestions follow in a pull request of their own. Still to come: Codex on the whole of it, the owner's look, and then his typed yes to bring it into `main`. Merging any of it into `main`, and any real use of AI, each need a separate typed yes from the owner. The checked file-format facts are in the skill `dayz-file-facts`. Milestone 1 is still not accepted.

Nothing else is authorised (GR-007).

## Next, not authorised
1. Whatever the next Codex run finds, fixed and reviewed.
2. The owner's checks, then the owner's decision on milestone 1 (`docs/records/owner-actions.md`).
3. A fresh review of all the rules, once milestone 1 is accepted. About 20 Golden Rules repeat another one.
4. Small later steps: valid XML that Studio cannot edit becomes a note on Export (O-021, behaviour agreed 23 December); plain words when a save or restore fails on Git (F-257); the browser tab title (F-126).
5. **Milestone 3** (draft): mod settings, mod import, loot, loadouts and the Home screen.

## Worth knowing
- `npm run setup` makes a fresh copy ready, private test files included. Three tests play random orders of what the owner can do: Export, the percentages and Proposals (`decisions-2026-12-24.md`, 18:23 UTC).
- Findings: `docs/records/findings-log.md`, and closed ones in `findings-archive.md`. F-163 is fixed, and so is Studio getting stuck when it is stopped during a save or a restore (F-316 to F-319, F-325, F-326, F-328 to F-330, F-332, F-333); small rests are F-323, F-327 and F-331; approving a Traders change is still to be repeated on the owner's PC. F-279 to F-284 are small limits left in the percentage step. F-031 matters for sorting items: CfgVehicles holds things that are not items. F-066, F-139 and F-261 are browser tests that depend on timing.
- The step-by-step plan until 23 December: `docs/archive/records/plan.md`.

## Where to find things
| What | Where |
|---|---|
| Decisions, and the Golden Rules | `docs/charter.md` |
| The owner's words behind them | `docs/records/decisions-2026-12-16.md`, `-23.md`, `-24.md` and `-25.md`; since 24 December, the pull requests |
| How work is built, reviewed and merged | `docs/records/build-block-rule.md` |
| What waits for the owner | `docs/records/owner-actions.md` |
| Milestone 2: scope, answers, goals, who changes which files | `docs/records/milestone-2.md` |
| How DayZ's files are written | the skill `dayz-file-facts` (`.claude/skills/`) |
| Approved pictures | `docs/design/design-register.md` |
| Requirements, until milestone 1 is accepted | `docs/records/requirements-register.md` |
| What past reviews missed, and accepted risks | `docs/records/review-misses.md`, `docs/records/parked-items.md` |
| Everything older | `docs/archive/` |
