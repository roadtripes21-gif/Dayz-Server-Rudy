# Current state

One page: what is accepted, what is authorised and what comes next. The charter always wins (`docs/charter.md`, v1.1 with decisions D-001 to D-053), and so does the repository where this page disagrees with it. Claude updates it after a merge.

*Last updated 30 December 2026, on the branch `milestone-2`, after pull request 114, with every piece of the milestone in it, and with everything `main` holds after pull request 109 (the fixes for the Codex findings of 25 and 26 December, the rule on small buttons, D-050, the review rules and the short GitHub run for documents, D-051, the rule on words, D-052, the rule on changing a test, and what Studio supports, D-053).*

## Where things stand
- **Milestone 1 is built but NOT accepted.** Only the owner accepts it. What stands in the way is in section 1 of `docs/records/compliance-register-m1.md`.
- **What is built:** Economy (Simple with remembered percentages, Advanced), Traders (prices, add items, add and delete zones and placed traders), Proposals, History with restore and "Fix this for me", Export and Validate, Mods as a health view, and the first-start page. All in the v0.9 look.
- **Studio's working copy** is in its own data folder, by default `D:\DayZ-Studio-Data` (D-038). Studio never touches a live server (D-026), and there is no live server until the owner says there is one (D-043).
- **100% in Economy is each item's stock amount** (D-040): 10 at 120% is 12, and then 110% gives 11.
- **Do not use Export for the real server yet.** Four things stand in the way, and all have to be done first:
  - *Codex has to agree with the fixes.* It said no on 27 December, twice on 28 December and on 29 December, each time also because of Export. On `milestone-2` everything in Studio that it has called a blocker or a "should fix" since then is fixed: what it found on 29 December (X-1 to X-14) in pull requests 96, 97 and 100 to 103, and what our own hunt found beside it in 104 and 105. That hunt was repeated after the repairs; on the last version only for what 104 and 105 touch (`milestone-2/goal-7.md`, "The same hunt on the repaired version"). The two stops in Export and the cure of its advice came after that, in 111 to 113, and were hunted as well (the same page, "The fifth hunt"). Codex has not seen any of this as it was built. On `main` the restore fault F-360 and the Export faults F-364, F-365 and F-367 stay open until milestone 2 is merged (owner, 27 December, 11:17 UTC). The single faults: `findings-log.md`.
  - *A button that saves added or updated mods*, so that this no longer needs Git by hand (owner, 29 December, 20:14 UTC). It comes soon after milestone 2.
  - *A try on a separate test server*, because only the game can show whether it reads the new loot files. Done in part: on 30 December a test server (Chernarus, one small mod) read a mod's file from the folder where Export puts it (`milestone-2/loot-files.md`, "What is known"). A whole folder made by Export has not been tried. Whether this is enough is the owner's decision. Accepting milestone 2 and using Export on a real server are two separate decisions of the owner (29 December, 03:02 UTC; `milestone-2.md`, section 3). The first does not wait for the second.
  - *"Studio reads your server" has to be finished* (owner, 30 December, 18:38 UTC, "yes to all three"). Studio then looks into the server's folder, only to read, and sees which files are there, so that Export no longer relies on what the owner remembers copying. It is the first job after milestone 2 (his yes of 08:13 UTC that day). It first needs a plan, and a change of the rules (D-026, D-038) with his typed yes; until then Studio does not look at the server.
- **The repository** `roadtripes21-gif/Dayz-Server-Rudy` is public. Other people's test files are in the private `Dayz-Server-Fixtures`. `main` takes pull requests only, up to date with `main`, with four green checks (Ubuntu, Windows, secret scan, browser tests). The old `Dayz-Server` is an archive.

## Accepted by the owner
- Milestone 1, steps 1 to 7d and step 8 (reading and writing the files, saving in batches, restore, History, Proposals, Economy, the first Traders screen), the mod reader, the tooling and step P1, 9 to 16 December 2026.
- Merged on the owner's yes, and part of the decision on milestone 1: small Economy fixes (steps 7e and 7f); the clean-up steps and Codex fixes (17 to 19 December); the Traders rebuild and the v0.9 look (pull requests 5, 6, 8 and 9); Economy percentages and Export (10 and 13); Mods (11); the records and instruction files (12 and 14). Pull request 15 changed only documents, and merged under the documents-only rule of 16 December.
- The way of working: pull requests 16 (D-041) and 17 (D-042 to D-049), 24 December 2026. Ordinary work inside an authorised goal now merges without the owner's yes; `build-block-rule.md`, section 4, says what always needs one. Since 26 December a few harmless buttons on an approved screen need no asking (D-050, GR-010). Since 27 December a pull request that changes only documents makes a short run on GitHub (D-051). Since 28 December words on a screen need no yes (D-052).

## Authorised now
- **Milestone 2** (owner, 25 December, 12:05 UTC; `decisions-2026-12-24.md`): sorting items and tiers; the engine that suggests a stock amount (D-040) and a price for each item; Economy Intermediate; AI proposals with "Why?" and the GBP 20 cap, built and tested with made-up answers only. It is built only on the branch `milestone-2`. The scope, the owner's answers, the seven goals and who changes which files: `docs/records/milestone-2.md`. Goal 1 (groundwork) is built, in pull requests 22, 24 and 25 (`docs/records/milestone-2/goal-1.md`). So is Goal 2 (sorting items into categories and tiers), in pull requests 27, 30, 31, 35, 38, 45 and 53, and the owner's table of tiers by ammunition in 54, with one line not met: most of the tiers were right for 99 of 200 test items (73 when their other colours are hidden too, the honest number for mod items), and the target was 140, which the owner replaced on 26 December (`docs/records/milestone-2/goal-2.md`). So are Goal 3 (Economy Intermediate, pull request 41; `goal-3.md`), Goal 4 (a stock amount for each item, pull requests 37, 40, 46 and 51; `goal-4.md`) and Goal 5 (two prices for each item, pull requests 26 and 39; `goal-5.md`). Goal 6 is built too: the AI settings (pull request 29), and what Claude suggests for the sorting (pull request 59; `goal-6.md`), with the web search switched off and nothing ever sent to Anthropic. So is the small piece that makes the game load the mods' loot files, now whole: the engine (pull request 42), its two screens (48) and its part in Export, which copies each file to the place its line names (56; `loot-files.md`). Whether the game reads them there, only a real server shows. **Goal 7, the joined-up check, is the last one** (`goal-7.md`): one automatic run through the real screens on a copy of the owner's files, from loading to restoring, three fresh reviews of the whole and one of the fixes, no blocker, and what they found is fixed or a note (pull request 60, F-385 to F-398 and F-432 to F-435). What stays open of the milestone: F-371, F-394 to F-398, F-400 to F-431 and F-436 to F-438, all notes. The clearer column names on Suggestions came with pull request 62. Still to come: Codex's yes to the whole of it, the owner's look, and then his typed yes to bring it into `main`. Merging any of it into `main`, and any real use of AI, each need a separate typed yes from the owner. The checked file-format facts are in the skill `dayz-file-facts`. Milestone 1 is still not accepted.
- **Agreed on 29 December** (owner, 19:51 UTC, to the five questions of 19:44 UTC):
  1. A real game test of one small mod's loot file, on a throwaway copy of a server outside the Steam folder.
  2. A page "What Studio supports": what is normal, with Export stopping safely on anything else. The owner sees the words first, and Codex judges them.
  3. A rule that lets Claude change a test without asking when it stays as strict or gets stricter. A separate reviewer confirms that, and the owner is told each time. The owner approved its words at 20:14 UTC, and it is in force, with one stricter sentence that the review added (pull request 106; `build-block-rule.md`, section 4). Changes to GitHub's checks go on needing his yes.
  4. Curing the causes of the slow tests, after milestone 2. Codex judges the plan first.
  5. The project's notes are made shorter; after that no other changes to the way of working until milestone 2 is accepted.
- **Agreed later that evening** (owner, 20:14 UTC, to the questions of 20:07 UTC):
  1. One map for each Studio folder: another map means a new Studio folder.
  2. After a mod is added or updated, Export stops until that is saved in Git by hand, with help. A save button for it comes soon after milestone 2, and before Export is used on a real server.
  3. Export still goes on in some unusual setups where it should stop. Those stops are built before Codex's next full review.

  The owner approved the words of the page "What Studio supports" on 30 December, 01:31 UTC (D-053, pull request 109): `docs/records/what-studio-supports.md` is in force. With the same yes the two missing stops were built: one complete map (pull request 111), and lines for loot that cannot be made out (the pull request after it). On 30 December, 08:18 UTC, the owner agreed to how the first one ends: Export stops, says what it sees and asks him to get help, and no file is deleted on his server without his tick. Whoever helps him then goes by `docs/records/milestone-2/export-stops.md`, "For whoever helps". Codex looked at two plans for it and has not seen what was built; it has seen nothing of the second stop but its line in the page. Fresh Claude reviewers checked both. A hunt on the same day then obeyed every sentence on Export and found that those telling him to mend a file himself cost him approved changes (F-702). The cure is a pull request of its own over every screen (113). The owner said yes on 30 December, 15:10 UTC ("Yes to both"), on condition that its second review and one last full hunt find nothing serious. Neither did, and it was merged the same day (6c50aa8). Codex has not seen it. The other stops of `export-stops.md`, "Stops that are still to come", wait until after milestone 2.

Nothing else is authorised (GR-007).

## Next, not authorised
1. Whatever the next Codex run finds, fixed and reviewed.
2. The owner's checks, then the owner's decision on milestone 1 (`docs/records/owner-actions.md`).
3. Small later steps: valid XML that Studio cannot edit becomes a note on Export (O-021, behaviour agreed 23 December); plain words when a save or restore fails on Git (F-257); the browser tab title (F-126).
4. "Studio reads your server", the first job after milestone 2: first a plan, pictures and the change of the rules, for the owner's yes.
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
