# Owner decisions of 22 and 23 December 2026: stock amounts and percentages, five answers, and how the project is run

Written by Claude from the owner's own words in the project chat. If the owner meant something different, this record is wrong and must be corrected. The decision is D-040 in `docs/charter.md`; the requirement is R-018.

## What the owner said
- 22 Dec 2026, 21:40 UTC: "So the only thing is 3. Is there anyway that 100% means the imported/stock value? So if I change it to 120% but then came back and decided it needed to drop I could then set it to 110% instead. Like can it remember the percentage set across loads and studio reloads. If that doesn't make sense ask me questions"
- 22 Dec 2026, 23:55 UTC, on what "stock" means: "1. Stock means any value first entered into the studio after they have gone through the engine to categorise them and engine to get value and such. Otherwise a mod might enter the studio as 1 and therefore the default 100% would always be 1 and then could also meant that 300% isn't enough"
- 22 Dec 2026, 23:55 UTC, the plan put to him in reply (in short): the engine that sorts items and works out sensible amounts is milestone 2. Until it exists, stock is the amount in the files when they were first copied into Studio, or an amount he types for an item. When the engine is built it suggests a stock amount per item; that becomes stock when he approves it, and the percentage he has set stays.
- 23 Dec 2026, 00:10 UTC:
  1. "Yes happy with that plan"
  2. "This is a fresh server but I guess if it wasn't then as the user loads types files there should be a button or option on whether the current values are used or they are put through the engine"
  3. (items set by hand: percentages leave them alone, marked "set by you", with a button back to stock) "Yes, but if they are put back to stock percentage should then be able to control"

## What that means
| When | Rule |
|---|---|
| The percentage step (before the engine) | Percentages are remembered and work from stock. Stock is the amount in the files at the first copy into Studio, or an amount the owner types for an item. |
| The percentage step | An item set by hand keeps its number, is marked "set by you", and has a button to put it back to stock. After that the category's percentage controls it again. |
| Milestone 2, the engine | It suggests a stock amount for each item. On the owner's approval that becomes stock; the percentage already set stays and works from the new number. |
| Milestone 2, the engine | When types files are loaded, the owner chooses: use the current values, or put them through the engine. |

## Five answers, 23 Dec 2026, 19:00 UTC
Asked in the project chat on 23 Dec, 18:18 UTC, each with a recommended yes, and explained again at 18:52 UTC ("If you're happy with my recommendations, reply 'yes to all five'"). The owner's answer to that message: "Yes happy with everything"

| # | The question, as he was asked it | Recorded as |
|---|---|---|
| 1 | "should 'List everything since the start' also show unchanged files from earlier export folders?" | DV-092 approved |
| 2 | "should Export tell you when a changed file has a fault, or is a type Studio doesn't check, without stopping?" | DV-095 approved |
| 3 | "if a changed XML file is valid but in a form Studio can't edit, should that be a warning instead of stopping the whole export?" | O-021 and D-039: agreed for a later step, not started |
| 4 | "if an item's stock minimum is higher than its nominal, should Studio lower the minimum to match? Going back to 100% would then not restore that item's original minimum." | D-040, point 5; R-035 |
| 5 | "are you happy with the pictures I sent this morning, including their small differences from the agreed design?" | DV-096 to DV-102, built in pull request 13 |

This is not a yes to merging pull request 12 or 13. He was told so in the same message: "Merging is never automatic."

## His yes to the merges, 23 Dec 2026, 22:05 UTC
Asked in the project chat at 21:05 UTC: (1) "Shall I merge both?" (pull requests 13 and 12), with "Your yes also approves how PR 12 words your recent decisions on deleting, duplicates, the data folder, Export and percentages"; (2) "Are you happy with what the fixes changed on screen?", followed by the eight changes one by one, six with pictures and two in words. His answer: "Yes happy with all you can merge"

Recorded as: both merged (dc12710, daedddc); the wording of D-036 to D-040 and of D-009 approved; DV-103 and DV-105 to DV-111 approved.

## Not settled here
- Which items the engine values on the owner's own server: all of them, or only mod items and the ones he picks. His answer 2 asks for a choice when files are loaded; the details are for the engine's own design step.

## Who does what
The percentage step is built in its own thread, on its own branch, with its own authorisation record. This record holds the decision only.

## How the project is run: changes from two Anthropic articles, 23 Dec 2026, 23:00 UTC
On 23 Dec the owner asked for a review of two Anthropic articles ("Rethinking Claude Code best practices" and "Getting the most out of Opus 5.6"): "Come back to me with any changes we should make, this can be across any document in the project, including rules/the charter." Eighteen numbered changes were put to him, with the exact wording of 4 to 10. His answer, in full:

> 1. I have done
> 2. I'm happy with that for now as it mean you can access server files and mod files. There is no actual live server yet
> 3. I'll do that
> 11. I use superpowers elsewhere so don't want to do this.
>
> Everything else I approve and you can make the necessary changes.
> One thing I just noticed this project is running in a default environment, not the Dayz-server environment should I change this or no?
> Happy to come back once milestone 1 is completed and do a fresh review.

| No. | Change | Result |
|---|---|---|
| 1 | Take the old `Dayz-Server` repository out of the project | Done by the owner |
| 2 | Take the Steam folder off the list Claude may use without asking | No: the owner wants Claude to read server and mod files there. There is no live server yet |
| 3 | GitHub: "Require branches to be up to date before merging" | Done by the owner, 24 Dec 2026 |
| 4 | Project instructions | Approved; set in the project's own settings, not in this repository |
| 5 | `CLAUDE.md`: commands, how much to check, other agents; the merge rule written out once | Approved |
| 6, 7, 8 | "Done means" lists, 3 review rounds, rule files always need the owner's yes | Approved: D-041 |
| 9 | Browser tests on every pull request, information only at first; the `verify` skill | Approved |
| 10 | Deny rules for Claude Code on the owner's PC | Approved |
| 11 | Turn Superpowers off for the owner's whole Claude account | No: it is used elsewhere. Instead, a line in the project instructions tells Claude not to use its skills in this project (owner, 23 Dec 2026, 23:05 UTC: "Yes add the line") |
| 12 to 18 | Less paperwork, bigger goals in smaller pull requests, ordinary merges without a yes, a shorter review guide, small screen details, Windows checks, read-only helpers | Approved in principle. The owner was told: "I'd write the exact wording for you to approve before anything changes." **Nothing of 12 to 18 is in force until the owner approves that wording** (approved 24 Dec 2026, `decisions-2026-12-24.md`) |

The owner was also told, of changes 4 to 10: "I'd make these changes, and ask you again before merging them." Changes 5 to 10 go into one pull request. This approval is therefore not a yes to merging it.

Change 7 softens the owner's instruction of 11 Dec 2026 to keep looking until nothing more is found. It still applies in full to anything that writes, restores or exports server files, or tells the owner something is saved or verified.

### Follow-up, 24 Dec 2026, 06:09 UTC
On the wording for changes 12 to 18 the owner wrote, in full:

> Wording changes 12-18
> 13.4 assume we are not on a live server until I tell you we are
> 17 think this could make a massive difference, if you are able to run these tests I am happy whilst we have no live server for you to run more in depth/detailed tests as well, and if needed.
> If the charter wins, is there anything that is conflicting?
> 14. Do we need 10 runs, how long does each run take?

Recorded as: until the owner says otherwise, there is no live server. The rest is for the wording of 12 to 18, which the owner agreed later that day (`decisions-2026-12-24.md`). The browser check becomes a required check after five clean runs in a row, not ten (owner, 24 Dec 2026, 06:29 UTC: "Make it 5 if it happens along side the 17 minute check anyway"). The first run on GitHub, 23 Dec 2026, took 2 minutes 48 seconds. Nothing counts the runs or changes GitHub by itself: Claude counted them and the owner made the check required by hand, on 24 Dec 2026 at 11:50 UTC. The runs are listed in `owner-actions.md`.
