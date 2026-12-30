# Milestone 2: what the owner authorised, and how it is built

The full record of the owner's yes to milestone 2, its scope and every answer that shapes it. It lives on the branch `milestone-2` and reaches `main` with everything else, in one pull request at the end. The charter wins over this page. If the owner meant something different, this record is wrong and must be corrected.

The plan itself is a document in the project: "Milestone 2 plan" (https://claude.ai/artifact/2AKbkfnMsbkrnHYnMc3m6P). Claude brought it up to date just after the owner's yes, with the changes that yes names; the price goal was rewritten then. Sections 2 and 5 below repeat what builders and reviewers need from it. Prices from BRAZZ & BLOOD's list are left out here, because this repository is public.

## 1. The yes
**25 December 2026, 12:05 UTC**, the owner, in the project chat:

> Yes I authorise milestone 2 as set out in the plan with the changes above.

It answered Claude's message of 09:53 UTC, point 5: "**The go-ahead:** if you're happy, reply "I authorise milestone 2 as set out in the plan, with the changes above". It covers all seven goals in the separate copy, with milestone 1 still not accepted. Pieces can merge into that copy without asking you, but nothing goes into the main version until you give a separate yes."

"The changes above" are the owner's answers of 09:52 and 12:05 UTC, in section 3.

### Exact scope (GR-090)
| What | Allowed for milestone 2 |
|---|---|
| The work | The seven goals in section 5, with their "Done means" lists |
| Where | Only in the separate copy, the branch `milestone-2` |
| Merging a piece into the copy | No yes needed, once a fresh Claude review has passed with nothing serious open (no blocker or "should fix", D-044) and every check is green. That includes the code in `packages/core` and `packages/service`, which in `main` always needs one. What still needs one here too is listed below the table |
| Building threads | Up to three at once, never on the same files |
| Ultra code | Only for the final check of the whole milestone. It looks for faults and changes no files |
| New library and outside site | Two, and no others: Anthropic's own software library, and BRAZZ & BLOOD's item list |
| How long | Until the owner accepts milestone 2 or says stop |

**Not covered, each needs its own typed yes:** a merge into `main`; any real AI call; accepting milestone 1 or 2; starting milestone 3. No AI money is spent while milestone 2 is built: every AI test uses made-up answers.

**A piece still stops and asks** if a "Done means" line turns out to be wrong, if a serious review finding is still open after three rounds, or if a choice comes up that is hard to undo and is not in the plan. The other pieces carry on.

**What still needs the owner's typed yes, also inside the copy.** This is Claude's reading, so that nobody stretches the yes: it covers the pieces of the seven goals and nothing around them. The rest of `build-block-rule.md`, section 4, and of the list in `scripts/checks/owner-yes.json` holds as in `main`:
- the charter, `CLAUDE.md` or another rule file; the brief, the baseline record, or the tiers document the owner agreed;
- what decides whether work passes: `scripts/`, `.github/`, GitHub's settings, hooks and permissions in `.claude/`, the test settings, a new place that writes in `approved-write-sites.json`, a test that is removed or loosened, or a saved result that tests compare with. A test that stays as strict or gets stricter needs no yes here, in `packages/core` neither (`build-block-rule.md`, section 4, "Changing a test", says who confirms it);
- an approved picture that is changed or removed, or an approved screen changed beyond a small detail (GR-010);
- a big change to how Studio is built underneath, beyond the new parts that the goals name;
- a dependency or outside service beyond the two agreed;
- anything that differs from what is agreed on this page.

If you are not sure, ask. Two things come with the work and need no yes: the skill with the file facts, which is line 5 of Goal 1; and writing into the design register a picture that the owner has approved. That is the register on this branch only: milestone 1 is judged against the one on `main` (D-042). The smallest number of tests (`test-baseline.json`) is not raised in the copy, except by what comes in from `main`. The owner said yes to one exception on 27 December 2026 ("Yes all approved", to raising it from 4,333 to milestone 2's 5,685 tests, after Codex noted the gap): that is in. It was raised twice on 28 December 2026, on the owner's yes: the second time with the check that made this number a second net only, because GitHub now compares every pull request with the branch it goes into (`public-repo-ci.md`, "No test gets lost"). For the rest of milestone 2 it is raised once more, in the pull request that brings everything into `main`, because that one needs the owner's yes anyway (`builder-standing-rules.md`).

## 2. The separate copy
- `milestone-2` was made from `main` at `e9efa7e` (pull request 20) on 25 December 2026. `main` stays milestone 1, and only milestone 1 fixes go into it.
- Each fix is brought from `main` into `milestone-2` soon after it merges. Nothing goes the other way.
- Every piece goes into `milestone-2` through its own pull request. GitHub runs the same checks as for `main`. "Owner's yes needed" always runs on these pull requests; it is only a mark, and section 1 is the answer to it.
- GitHub's protection covers only `main`. Until the owner has protected `milestone-2` the same way, the threads hold themselves to it: a pull request for everything, the four required checks green on the last version, up to date with `milestone-2`, no forced push, and the branch is never deleted.
- **How it comes back:** the newest `main` is brought in one last time and every check runs again; `main` is marked `before-m2`; one pull request brings everything into `main`, with pictures, a recorded walk-through and one page of results; it merges on the owner's one typed yes. Codex must have seen everything before that yes is asked for.
- On the owner's PC, milestone 2 runs from its own program folder with its own data folder, so that trying it cannot change the milestone 1 data.

## 3. The owner's answers

### The 14 questions of the plan
The owner's answers came at 09:52 and 12:05 UTC. For the rest the owner wrote "Otherwise it all looks good" and "Yes", so the recommendation stands.

| No. | Question | Agreed |
|---|---|---|
| 1 | Start before milestone 1 is accepted? | Yes. Milestone 1 stays "not accepted", and the check on the owner's PC stays open |
| 2 | Pictures of the new screens first? | Yes, approved in one sitting: see below |
| 3 | Who builds? | Up to three project threads at once, on separate files. Ultra code only for the final check |
| 4 | May Studio write category and tiers? | Yes, in the file where the item already is, with the same approve, save and restore steps. A separate Studio file is only for items that have no entry at all |
| 5 | May Studio add the lines that load the mod loot files? | Yes, as a change the owner approves, with a warning. The `cfgeconomycore.xml` sent on 25 December does not list any either |
| 6 | Outside things | Two: BRAZZ & BLOOD's item list, and Anthropic's own software library |
| 7 | The two files from the PC | The map file has arrived and is right. The item facts file comes later. It is not needed to start, so the mods are not read again for it. (It came on 25 December, 20:22 UTC, and is right: `milestone-2/goal-1.md`) |
| 8 | Which items get stock suggestions? | Mod items, plus any vanilla items the owner ticks |
| 9 | Do colour versions share one item's stock? | Yes, with a switch for full stock. The 16 colours of the FCPC vest make 16 vests, not 240 |
| 10 | Do mod items come on top of the vanilla total? | Yes, with totals before and after, and a warning when a category grows by more than half |
| 11 | New tiers for items that already have a valid one? | Yes, as suggestions the owner can refuse family by family |
| 12 | Whose prices? | Both, side by side, and no halfway price. "just have both displayed and we can see how different they are. Are we still using the expansion base prices as the starting point for our ones?" Yes: Studio's own price starts from the owner's current Expansion prices, and mod items are priced from there by their stats |
| 13 | Ask the maker of BRAZZ & BLOOD's list, MCCAM, for permission? | Not planned for now. The list is used only as a base for suggestions, with credit wherever it is used, and it stays out of this repository |
| 14 | The first subcategory list | "let's implement those ones first and then we can expand" |

Two details were chosen by Claude so that building can go on, and the owner can change either: Studio starts from the owner's **top** price where the Market files give a range, and uses BRAZZ & BLOOD's **lower** price where they give one. (The percentage tool on the Traders screen starts from the middle of a range, F-123. Do not mix them up.)

Settled on 24 December (21:12 and 21:30 UTC): sorting comes first, milestone 2 is a complete separate copy, there is one yes at the end, and no AI money is spent while it is built.

### The seven answers about the screens
**25 December, 12:51 UTC**, the owner, answering Claude's message of 12:20 UTC ("I recommend yes to all seven points below"):

> Picture 3a is this stock within traders or items in the map?
> 1. Agree
> 2. Yes
> 3. Yeah looks like it works well.
> 4. Which screen and which picture does this question relate to?
> 5. Yes
> 6. Yes
> 7. Yes after warning.

**13:12 UTC**, after Claude had explained number 4 ("So, are you happy for each mod to have that box, with SNAFU starting at 25%?"):

> 3a okay so is that the ai suggestion before we get to the percentages I can change?
> 4. Makes sense now and approved

| No. | What was asked | Agreed |
|---|---|---|
| 1 | "are these the screens to build? The item names, stock and current prices are real, but the suggestions are only examples." | Yes |
| 2 | Three new entries in the menu: Sorting, Suggestions and AI settings | Yes |
| 3 | Prices are chosen on the Suggestions page, where every category is together. Traders still shows both prices | Yes. This goes further than the plan, which named only the Traders screen |
| 4 | Each mod has its own box, "Give them N% of the vanilla item's stock", and SNAFU starts at 25% | Yes. Not in the plan |
| 5 | "none [of the mod guns] are in your Expansion Market files yet. Can approving a price add the gun there? It still wouldn't be sold until you put it on a trader." | Yes. A new kind of write, not in the plan. The question was about guns. Claude reads it as every mod item on that page, and says so when the piece is shown |
| 6 | Merging subcategories with different percentages changes amounts, so it goes through Proposals | Yes |
| 7 | Typing a percentage in Simple for a category marked "Mixed" sets all its subcategories again | Yes, after a warning |

The question at 13:12 matters for picture 3a: the page must make clear that these numbers come from matching to vanilla items, that they are amounts in the map and not trader stock, and that the AI only gets what matching could not settle.

### Two separate decisions (29 December 2026)
The owner, 03:02 UTC: "1,2,3 are all approved" (`cmsg_01XLuyjwBAS8aj7mNBQwd1zm1MNdk3WTxDbPAScxY8dbMi`). Number 2 of the questions of 02:54 UTC was: "**Two separate decisions:** shall we treat accepting milestone 2 and using Export on a real server as two decisions? The second would come only after a try on a separate test server, because only the game can show whether it reads the new loot files. You could then accept milestone 2 without waiting for that."

So a yes to milestone 2 is no yes to Export on a real server, and the first does not wait for the second. Both stay the owner's. Everything that has to be done before Export on a real server, four points since 30 December, is in `current-state.md`, "Do not use Export for the real server yet".

### The approved pictures
Drawn on 25 December at 2560 x 1440. They show parts of BRAZZ & BLOOD's list and a drawing of the owner's map file, so **they are never put in this repository**. Building threads find them, as pictures and as pages, in the project's shared files under `mockups/milestone-2/`. Build from the files there, not from the folder `earlier/`: only the words on 3a and 3b changed after the yes, because the owner's first question showed that they could be read as trader stock.

| Picture | Screen | Goal |
|---|---|---|
| `1-sorting` | Sorting | 2 |
| `2a-categories-merge`, `2b-categories-add` | The list of categories and subcategories | 2 |
| `3a-stock-suggestions` | Suggestions: loot on the map | 4 |
| `3b-price-suggestions` | Suggestions: trader prices | 5 |
| `4-ai-settings` | AI settings | 6 |
| `5-economy-intermediate` | Economy, Intermediate | 3 |

## 4. What this replaces in older documents
| Older text | Now |
|---|---|
| `docs/research/tiers-and-classification.md`, section 10, and O-017 in the requirements register: results go to a Studio-owned types file, not into mod files | Answer 4: into the file where the item already is. A Studio file only for items without any entry |
| The same document, sections 3 and 6, and O-014 in the requirements register: an older list, BRAZZ & BLOOD's prices imported first, and "Studio's own scale" | Answer 12. The list used now is dated 18 December 2026 |
| `docs/design/traders-blend-v2/1-economy-intermediate.png`: "% of today's nominal" | Picture `5-economy-intermediate`. A percentage means percent of stock and is remembered (D-040) |
| `m1-technical-plan.md`, section 3 | The skill `dayz-file-facts` |
| `m1-technical-plan.md`, section 2, and CLAUDE.md, "M1 writes only `nominal` and `min`": what Studio may write | Also, in milestone 2 and always as a change the owner approves: category and tiers in the types files (answer 4), the lines in `cfgeconomycore.xml` that load mod loot files (answer 5), a new item in a Market file when its price is approved (screens, answer 5), and Studio's own types file for items that have no entry anywhere (answer 4) |
| Requirements register, O-008 (a category for an item that has none) and O-009 (`tier1` to `Tier1`): "pending owner approval" | Agreed: answers 4 and 11, and Goal 2, line 5 |

### Open items of the requirements register that milestone 2 takes in
Section B of `requirements-register.md` keeps its own text. This is Claude's reading of the plan the owner agreed.

| Item | Goal |
|---|---|
| O-001, the category screen | 2, as the list of categories and subcategories in pictures 2a and 2b |
| O-005, the expected totals for each category | 4, line 6 |
| O-008, a category for an item that has none | 2, line 7 (answer 4) |
| O-009, `tier1` becomes `Tier1` | 2, line 5 |
| O-011, the owner's rules for tiers | 2 |
| O-012, sorting with the AI's help | 2 without AI, 6 for what is left |
| O-013, the item facts | 1 reads them, 2 uses them |
| O-014, prices | 5, as changed by answer 12 |
| O-015, an item can have several tiers | 2, line 3 |
| O-016, the map's tier zones | 1 reads and draws them, 2 shows them beside a suggestion. Comparing them with the community picture is not in the plan |
| O-017, the safety rules for writing tiers and categories | 2, line 7, as changed by answer 4. No "Done means" line names the ledger that offers approved choices again after a mod update: Goal 2 has to settle that with the owner |
| O-019 and O-020, the stock engine and the choice when a file is loaded | 4 |

Not taken in: O-002, O-004, O-006, O-018 and O-021. O-003, O-007 and O-010 are built already.

## 5. The seven goals
The tests are written from these lists, and from the answers about the screens in section 3 that a goal names. The numbers come from the owner's own files.

### Goal 1. Groundwork
The owner sees one new thing: a picture of the map's nine tier zones.
1. Studio opens the facts file without changing it. Its fingerprint is the same before and after. Until the real file arrives, this is tested on a small made-up one.
2. Looking up the AKM shows that it takes 7.62x39 ammunition. Until the file arrives, that fact comes from BRAZZ & BLOOD's list.
3. Studio reads the tier zones from the map file and gets the known answer: nine tiers, Tier3 the largest at 138.68 square kilometres and Tier7 the smallest at 0.07.
4. The Economy screen is split into parts, and nothing on it looks or works differently.
5. The checked facts about DayZ's file formats are in one place for every building thread to use.

### Goal 2. Sorting into categories, subcategories and tiers
For each item Studio tries four things in this order: copy from its parent item, match it to the nearest vanilla item, apply the owner's rules, and leave the rest for the AI. The owner reviews whole families.
1. The 2,021 Forward Operator Gear entries show as no more than about 350 families.
2. All 16 colours of the FCPC vest are sorted in Studio as clothes, subcategory vests, also the four that the mod files under weapons.
3. The SNAFU AK-103 is in Tier4 only today. Studio suggests the AKM's tiers: Tier4, 5, 6 and 8. "Why?" names the AKM and shows how sure Studio is.
4. An item with no good evidence is marked Unknown and left alone. When the item facts file arrives, the sorting is run again and lists what changed.
5. The 319 Mega Collectibles entries spelt `tier1` are offered as one change to `Tier1`.
6. Items with a stock of 0, and items marked Unique, are sorted inside Studio only. No change to their file entry is offered until the owner switches them on.
7. A tier or category that Deer Isle does not define is never written. After approval only the category and tiers of those items change in the file, and Restore brings the file back exactly.
8. Tested on 200 vanilla items with their answers hidden: the category right for at least 180. That is a target; if it is not met, the owner is told the score. For tiers there is no target: how often High is right is measured and told to him. (The owner dropped the target of 140 for tiers on 26 December 2026; his words and the numbers are in `milestone-2/goal-2.md`.)

From the screens: Sorting gets an entry in the menu (2); merging subcategories whose percentages differ goes through Proposals (6). After Goal 2 the owner is shown pictures of the results. The work does not wait for it.

**First list of subcategories** (Studio's own filters, never written into the game's files; Deer Isle's four small categories need none):

| Category | Subcategories |
|---|---|
| Weapons | Assault rifles, carbines, SMGs, sniper rifles, hunting rifles, shotguns, pistols, launchers, melee, magazines, ammunition, optics, attachments |
| Clothes | Helmets, hats, masks and eyewear, vests, jackets and shirts, trousers, gloves, footwear, belts and pouches, armbands, ghillie |
| Containers | Backpacks, cases and pouches, storage |
| Tools | Medical, hand tools, electrics and lights, repair kits, navigation and radio, base building, vehicle parts, keycards and collectibles |
| Food | Tinned, fresh, drinks |
| Explosives | Grenades, mines and charges |

### Goal 3. Economy Intermediate
1. Assault rifles at 150% turns the AKM's stock of 8 into 12, and its minimum of 6 into 9.
2. The M4A1's stock of 3 becomes 5, because Studio always rounds up.
3. Percentages do not stack: the AK74 has a stock of 20, and at 120%, then 110%, it ends at 22.
4. "Set every category to" fills every slider, and one can still be changed afterwards.
5. An item marked "Set by you" does not move.
6. Items with no subcategory show under "Not sorted yet", with a count.
7. If a category's subcategories have different percentages, the Simple view shows "Mixed".

From the screens: typing a percentage in Simple for a "Mixed" category sets all its subcategories again, after a warning (7).

### Goal 4. Stock suggestions
Once approved, a suggested amount is the item's 100%.
1. When a loot file is loaded the owner chooses "Use the current values" or "Put them through the engine".
2. Each suggestion shows the amount now, the amount suggested and the item it was matched to.
3. The 16 FCPC vest colours are suggested at 1 each when sharing, and at 15 each when not.
4. Raising an item from 0 to 8 suggests a minimum of 5, which is 60% rounded up.
5. An approved stock of 10 in a category already at 120% is written as 12.
6. Each category's total shows before and after, starting from 4,910 for vanilla weapons.
7. Forward Operator Gear and the vehicle mods stay at 0 until the owner switches a mod on. They are reviewed one mod at a time.
8. An item marked "Set by you" does not move, and no amount goes above 999.

From the screens: Suggestions gets an entry in the menu (2). The page says plainly that these are amounts in the map, matched to vanilla items, and not trader stock (the owner's question about 3a). Each mod has its own box, "Give them N% of the vanilla item's stock", and SNAFU starts at 25% (4). The picture shows the other mods at 100%.

### Goal 5. Price suggestions
Two suggestions side by side: Studio's own price and BRAZZ & BLOOD's. Studio's own never uses theirs.
1. Pressing a button fetches the list to the owner's PC and shows its date and credit. If their site is down, Studio uses the last list it fetched and says how old it is.
2. The M4A1 shows Studio's own price, which is the owner's current top price for it, beside BRAZZ & BLOOD's.
3. The SNAFU AK-103 has no price in the owner's files. Studio starts from the AKM's current price and adjusts it for the AK-103's stats. "Why?" names the AKM. BRAZZ & BLOOD's price is beside it.
4. For each category the owner picks Studio's price, BRAZZ & BLOOD's, or no change. Nothing is picked beforehand.
5. Approving writes the picked price as both the lowest and the highest price, because prices are fixed.
6. Where only one of the two has a price, only that one is shown.
7. An item is flagged when one price is more than three times the other.
8. BRAZZ & BLOOD's sell percentages and trader positions are never used.

From the screens: prices are chosen on the Suggestions page, and Traders shows both (3); approving a price adds an item that no Market file has (5). The exact prices of lines 2 and 3 are in the plan. Tests take them from the private files.

### Goal 6. AI suggestions with "Why?"
Claude looks only at what sorting, matching and the owner's rules could not settle.
1. With no key set, every other part of Studio works as before.
2. Before each run the owner sees how many items it covers, the likely cost and exactly what is sent.
3. With £19.90 spent this month, a run estimated at £0.30 does not start, and Studio says why.
4. Every answer has a "Why?" with its sources, and unsure answers are flagged.
5. An answer that uses a tier Deer Isle does not define, such as Tier13, is refused.
6. The key never appears in a log, an export, the Git history or anything sent to the AI as text.
7. All of this is tested with made-up answers, at a cost of £0.

Only item names, numbers and categories are sent, never the key, folder names or server details, and the owner can see exactly what was sent. Studio counts $1 as £1, so it stops a little early and never late.

From the screens: AI settings gets an entry in the menu (2).

The approved picture `4-ai-settings` has a switch "Ask me before every run. Off means small runs start by themselves", while line 2 says the cost is shown before each run. Settled with the owner on 25 December 2026: the switch is left out, and every run waits for his click (`milestone-2/goal-6.md`).

### Goal 7. The joined-up check
1. On a copy of the real files, one run goes from loading to sorting, stock, prices, approving, saving and restoring. At the end every file is back exactly as it was.
2. That run also passes on GitHub's Windows machine.
3. The type check, the full tests and the browser run are green on Linux and Windows.
4. A fresh Claude has reviewed the whole of milestone 2, not only its pieces, and Codex has reviewed all of it.
5. The owner gets one page with pictures, a recorded walk-through, and a short list of things to try on the PC.

**The order.** Goal 1, then sorting, BRAZZ & BLOOD's list and the AI key and cap side by side; then Intermediate, stock and Studio's own prices side by side; then the AI suggestions; then Goal 7.

**Not part of milestone 2:** mod settings, mod import, loadouts, the Home screen, a live server, trader positions, and prices by an item's condition.

## 6. Who changes which files
Two threads never change the same file at the same time. Each part has folders of its own, and the shared files already know them, so most work needs no shared file at all.

### How a part is added
| What | Where | How the rest of Studio finds it |
|---|---|---|
| Rules without files (matching, amounts, prices) | `packages/core/src/<part>/`, everything exported from its `index.ts` | `packages/core/src/index.ts` already exports the folder |
| Addresses of the service, kinds of proposal | `packages/service/src/<part>/index.ts`: `routes` and `kinds` | `packages/service/src/api/features.ts` already lists the part. A kind starts with the part's name ("stock-suggested"). It is made again each time it is looked at, and is out of date as soon as it would say anything else |
| Screens | `packages/ui/src/<part>/`, put in the list in its `index.ts` | `packages/ui/src/screens.ts` already reads the list. The menu entry appears with the first screen in it. Two screens under one entry go from one to the other with `shell/ScreenButtons.tsx` |
| Its own requests from the screen | a file in the same folder, with `call` and `save` from `packages/ui/src/api.ts` | not in `StudioApi` |
| Its styles | a `.css` file beside the screen, imported by it | not in `styles.css` |
| Tests | new files, named after the goal: `m2-stock-*.test.ts` | |
| What it found and decided | `docs/records/milestone-2/goal-<number>.md`, numbered G2-1, G2-2 and so on | Goal 7 brings them into `findings-log.md` with their final numbers |

No folder in this repository may be called `reference` or `server-copy`: those hold the private files, and a check refuses them.

The parts are `sorting` (Goal 2), `stock` (Goal 4), `prices` (Goal 5), `ai` (Goal 6, no folder in `core`: its rules are in the service) and `loot` (the piece about the loot files, `milestone-2/loot-files.md`). Goal 3 changes the Economy screen itself. `packages/service/src/lookup/` holds what several parts look things up in: `GET /api/tier-zones` and `GET /api/item?name=`.

### Who may change what already exists
| Files | Sorting, list and AI key side by side | Intermediate, stock and prices side by side |
|---|---|---|
| `core/src/types-doc.ts`, `limits.ts`, `tier-map.ts`; `service/src/lookup/` except `items.ts`; `ui/src/tier-map/` | Goal 2 | Goal 4 |
| `core/src/item-list.ts`; `service/src/lookup/items.ts`; `service/src/launch.ts`; `core/src/market.ts`, `trader*.ts`; `ui/src/traders/` | Goal 5 | Goal 5 |
| `service/src/api/service.ts`, `proposals.ts`, `workspace.ts`, `checks.ts`, `export.ts`; `service/src/batch/`; `core/src/percent.ts` | Goal 2 | Goal 3 |
| `ui/src/economy/`, `ui/src/api.ts`, `styles.css` | nobody | Goal 3 |
| `ui/src/history/`, `ui/src/proposals/` | Goal 2 | Goal 4 |
| `package.json`, `package-lock.json` | Goal 6, for Anthropic's library only | nobody |
| `App.tsx`, `Shell.tsx`, `screens.ts`, `features.ts`, `core/src/index.ts` | nobody | nobody |
| `current-state.md`, `findings-log.md`, `owner-actions.md`, `design-register.md`, this page | nobody, except to correct a mistake, in a pull request of its own | the same |

A goal that needs a file of another one, or an existing file that is not in this table, asks the coordinator first. The coordinator then says who changes it and when.

**Needs the owner's typed yes before it merges:** `scripts/checks/approved-write-sites.json`, for each new place in the code that writes a file. That is likely for keeping BRAZZ & BLOOD's list (Goal 5) and the AI key (Goal 6). Ask for both in one go.

## 7. What waits for the owner
Nothing here holds the building up.
- **Protecting `milestone-2` on GitHub's website** the way `main` is protected.
- **The daily Codex review.** It covers the separate copy too. If a day is missed the work goes on.
