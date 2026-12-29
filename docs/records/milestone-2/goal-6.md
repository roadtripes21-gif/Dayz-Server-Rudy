# Milestone 2, goal 6: the AI. What it found and decided

First part, 25 December 2026: the settings screen, the key, the counting, the limit and the likely cost of a run. Second part, 26 December 2026: what Claude is asked about the sorting, the check of its answers, and how they show (lines 4 and 5). The goal and its "Done means" list: `../milestone-2.md`.
Everything was built and tested with made-up answers. Nothing was ever sent to Anthropic and nothing was spent. **Real use needs the owner's own yes, and so does switching on the web search** (G6-2).

## Decided while building the suggestions
- **Claude is only asked about what is left**: families that nothing settled above Low, that the owner has not approved, and that are not merely spelt wrong, numbered for an older map, or meant for a place that is no tier. When nothing is left there is no run.
- **Who is asked first.** Haiku 5.5 sorts what Studio knows nothing about. Sonnet 5.6 looks harder at what is Low and at what Haiku left unsure or got refused, one run for each mod and one for the small mods together. The web search comes after that. Opus 5.6 only gives a second opinion, for a family where the owner asks for it. Each looks at a family once; only a second opinion that brought no answer can be asked for again. Every run waits for the owner's click, with its cost.
- **An answer is a suggestion on the first tab of the Sorting screen and nothing more.** The list of categories, Economy, stock and prices go by Studio's own sorting until the owner approves the answer in Proposals. The save then remembers that Claude suggested it. When the owner changed the suggestion first, it counts as his own choice, and Proposals says both.
- **What Studio has good evidence for stays.** Claude fills in what is missing. When it says another category than good evidence does, or only guesses at another one than the mod's file has, the table takes nothing from that answer, its tiers neither. The card shows what Claude said and says what was left out.
- **An answer is never surer than Medium**, and only when Claude says so itself, names at least one fact from the owner's files and has nothing against it. Everything else is flagged, with the reason, and is Low where the table shows it. High stays for facts that agree (`docs/research/tiers-and-classification.md`, section 11).
- **Refused, and not used anywhere** (line 5): an answer that names a tier, category or subcategory the map does not have, in exactly that spelling, and one that is not complete. A tier that is in the limits file but is no place on the map is refused too. The other answers of the same request still count.
- **Sources are checked.** A fact has to be one that was sent, and a web page one that the search really found. What Claude names besides is left out.
- **What is sent for a family**: its name, its mod, how many colours, category, numbers and ammunition from the mods' files, and where those say nothing the name, numbers and ammunition from the published item list, the tiers it has now, the closest vanilla item and the tiers of the map. With it go the map's categories, subcategories and tiers, with how many of the map's own items are where. All of that is read from the owner's files (D-016). No price, path, server or trader.
- **An answer belongs to the family as it was.** When the mod's file or the map's names change, the answer does not count any more and the family can be asked about again. A name that looks like a folder, an address or a key is left out, so that one mod does not stop a run.
- **The web search starts switched off.** Switching it on asks first and says that one unusually large search can pass the limit by a part of one request. The service refuses it without that answer.
- **What was sent and what came back is kept** in `ai.sqlite` and can be read under "Why?", also after the owner approved the family or its file changed. The AI settings list what was flagged this month. That file is now version 2. Looking at a file of version 1 changes nothing in it; the first save brings it over.

## The three small notes from the review of pull request 34
1. Closing Studio during a save now stops an AI run at once and no longer only after the save. The request that is going on is not waited for: it counts as the most it can have cost.
2. Another program that holds `ai.sqlite` makes a look wait for one second at the most, not five. A save still waits five seconds.
3. The page of a first start shows what was really spent and the real limit. It always said £0.00 of £20.00.

## Decided while building the settings
- **The AI has one small file of its own, `ai.sqlite`, in the owner's Windows user folder** (`%LOCALAPPDATA%\DayZ Server Studio`), outside the data folder and the program folder. So the key is never near the Git history, an export or a copy of the server files, and a new data folder does not start the counting again. Without a folder for it (every test, and a service started without `aiFolder`) the AI is off and nothing is kept. Studio never looks for the folder by itself. The owner said yes to this file on 25 December 2026.
- **The box for the key is no password box.** For a password box the browser offers to keep what is typed, and can send it to an online account. It is a text box that shows dots.
- **Windows locks the key** (DPAPI, for this Windows account on this PC). The key goes to Windows' own PowerShell through its input, never on a command line. The screen gets the last four characters and no more.
- **Saving a key checks it**: Studio asks Anthropic for its list of models, which is free and uses no AI. A key that Anthropic refuses is not kept, and the one before it stays. When Anthropic cannot be reached the key is kept and marked "Not checked yet".
- **The limit is kept twice.** A run does not start when its likely cost is more than what is left, or when there is no room for the most its last request can cost. And before each request that most is put aside, so a run that turns out dearer than expected stops before the limit. A request without a known end counts as the most it can have cost. So close to the limit Studio stops early: a web search needs more than 90p left, although it likely costs 10p.
- **Stop, and removing or changing the key, also count while a run is still starting.** Each request checks that the key is the one the run started with.
- **A start names exactly what was on the screen**: the items, the instructions, the number and the cost. When any of it has changed, nothing is sent.
- **The text that is shown is the text that is sent**, made by one function (`itemText`). Before each request it is searched for a key, a folder, a server address and an email address. When one is found, nothing is sent.
- **Money is counted in millionths of a pound and rounded up. $1 counts as £1.** The prices are in `ai/cost.ts` with the day they were looked up, and the screen shows that day.

## The settings: different from the approved picture
The owner approved all of this on 25 December 2026, 23:31 UTC: "AI settings screen all approved."

1. No switch "Ask me before every run". Every run waits for the owner's click, as line 2 of the goal says, and a sentence in its place says so. The owner agreed to leave the switch out (25 December 2026).
2. The likely costs say "about", and for how many: "about 10p for 1,000" where the picture has "under £1 for all 3,767". The number of leftover items is not known until sorting is in. The date of the prices is below them.
3. Buttons and links that the picture does not have:
   - "Stop" ("Stopping…" until the last answer is in) on a run that is going on, with how far it is;
   - "Remove the key" and "Cancel" in the question that "Remove" asks first;
   - "Check" beside a key that could not be checked, or that Anthropic refused;
   - "Save" and "Cancel" with the box for a new key or a new limit, and a link to the page where a key is made;
   - "Bring it back" on a run that was put off to the next month;
   - "Previous one", and "What Claude is asked to do with them", beside what is sent;
   - "See what is sent" also on a run that will not start;
   - "Try again" when something could not be read.
4. The line "12 unsure answers were flagged ... Show them" is there since the second part.

## The suggestions: not in an approved picture
**Shown to the owner afterwards.** The words are approved since 28 Dec 2026 under the owner's rule on words (D-052); that rule does not cover the new buttons and lists themselves. Those may stay: the owner, 28 Dec 2026, 22:56 UTC, "Yes all approved", to the question about them with their pictures (`cmsg_01XLuyjwBAS8aj7mNBQwd1zmMQE1LzW7W2kQxRAcjHB5s2`). He had allowed everything that could be worked through until midnight (26 December 2026, 15:30 UTC). The pictures, with made-up data, are in the project's own files: `milestone-2/ai-suggestions/`.

1. Sorting, the table: "Claude, Haiku 5.5" with "Most like ..." under "Based on", and "Suggested by Claude" as a choice under "How sure".
2. Sorting, "Why?": a card "What Claude said" with the category and tiers, the reason, what it rests on, "Unsure, so look at it yourself" with why, what the table left out, the other answers and those from before, "Read it again" when the table is older than the answer (ticks that would then stand for something else are taken off, and a line says how many), and "What was sent, and what came back". Below it "Ask for a second opinion", and "Never mind" while that waits. The approved settings picture speaks of that button ("only when you press the button"), but no picture shows it.
3. Sorting, "What Studio tried": the fourth line, "Ask the AI", says "used this", "no answer to use", "not used", "asked before", or "not asked yet" and "ask again" with a link to the AI settings. It said "comes later".
4. AI settings: the list "Unsure and refused answers" on the right after "Show them", and the question "Let Claude search the web?". The switch for the web search is off at first; the picture has it on.
5. Proposals: a sentence that says how many of the families Claude suggested. The others say "No AI was used."; three of them said "There is no AI in this version", which is not true any more.

## Notes for later
| # | What |
|---|---|
| G6-1 | A part of Studio hands its work over as a `WorkSource` in `ai/index.ts`: a title, the instructions, the items, and `take` for the answers. The cost, the limit, the showing, the counting and the stopping are then done. `take` has to check the answer (line 5 of the goal). Done for the sorting, in `ai/sorting.ts` |
| G6-2 | `Provider.ask` in `ai/anthropic.ts` is written, and tested against made-up answers of Anthropic only. It has to keep to `mostOutput` and `mostSearches`, or the limit no longer holds, and must not try again by itself: Anthropic can then charge twice while Studio counts once. **How much one web search brings in has no limit at Anthropic.** `most.found` in `ai/cost.ts` is an estimate: 25,000 tokens, counted at twice their price. Compare it with the first real searches. A request that costs more ends its run, so the limit can be passed by part of one request and no more. GR-102 allows that only with the owner's yes: ask before web search is switched on for the first time (it starts switched off). Also check how often Claude reads everything again in one search: `mostCost` counts one more time than there are searches. It throws `NotCharged` only when it is certain that a request cost nothing |
| G6-3 | The likely costs come from a guess of how much Claude writes for one item (`JOBS` in `ai/cost.ts`). The first real runs show both numbers side by side: compare them then and correct the guess |
| G6-4 | Anthropic's prices are written down in the code. When they change, change them with their date. Tax is not counted: Anthropic's prices are without it |
| G6-5 | The month is the calendar month on the PC's clock. It is not Anthropic's own bill, which also counts what other programs use with the same key |
| G6-6 | "Never sent" on the screen also names passwords, the server's name and trader positions. Those have no shape a program can recognise, so the parts that make items must leave them out, and be tested on it. The search before sending only finds keys, folders, addresses and email addresses. A version of four numbers (1.30.159.1) is taken for an address: leave it out of the items |
| G6-7 | GR-102 says the owner can see what was sent. Before a run every item can be looked at. Since the second part, what was sent and what came back is kept for every family too |
| G6-8 | The setting `ANTHROPIC_CUSTOM_HEADERS` of the PC still reaches Anthropic's library. It can replace the key, not show it. Nobody sets it by accident |
| G6-9 | An `ai.sqlite` that is completely empty counts as new: that is also what is left when the first save fails on a full disk. So a file that something else emptied starts the count at nothing. The key is gone then too, so nothing starts until the owner pastes it again. The limit is then £20 again and every job but the web search is on |
| G6-10 | A run that goes past the end of a month shows in each month's list with that month's part of the cost, and nothing says so. Leave such a run out when expected and real costs are compared (G6-3) |
| G6-11 | `ai.sqlite` is at version 2. Any change to its tables after this needs a new version number, and a way over from versions 1 and 2 (`ai/store.ts`) |
| G6-12 | Not tried with a real key or a real Anthropic: nothing may be spent yet. The first press on Save by the owner is the first real check |
| G6-13 | With the item facts of 25 December there are about 250 families for the first run (about 3p) and about 470 for Sonnet (about £4 together), before the owner's table of tiers by ammunition is saved. Save that table first: it settles a part of them for nothing. These are counts and likely costs; nothing was run |
| G6-14 | How good Claude's answers are is not known. Before the first large run, try one small mod and compare its answers with what the owner would choose |
| G6-15 | A family that already waits in Proposals still counts as left over, so it can be asked about again. Approve or reject what waits before a run |
| G6-16 | The settings say that what comes back "waits on Sorting or Suggestions". For now it only waits on Sorting. "Most like" is not used for stock amounts or prices yet (G4-N4) |
| G6-17 | When another program holds `ai.sqlite` for more than about ten seconds just when an answer comes in, that answer is lost and counted as the most it can have cost. The list then says that Studio was closed in the middle of it, which is not the reason. Nothing is spent twice |
