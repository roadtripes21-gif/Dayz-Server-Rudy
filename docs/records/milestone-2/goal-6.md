# Milestone 2, goal 6: the AI. What it found and decided

First part, 25 December 2026: the settings screen, the key, the counting, the limit and the likely cost of a run. The goal and its "Done means" list: `../milestone-2.md`.
The suggestions themselves come later, after sorting, stock and prices. Until then Studio has no way to ask the AI anything: `ai/anthropic.ts` can only check a key.

## Decided while building
- **The AI has one small file of its own, `ai.sqlite`, in the owner's Windows user folder** (`%LOCALAPPDATA%\DayZ Server Studio`), outside the data folder and the program folder. So the key is never near the Git history, an export or a copy of the server files, and a new data folder does not start the counting again. Without a folder for it (every test, and a service started without `aiFolder`) the AI is off and nothing is kept. Studio never looks for the folder by itself. The owner said yes to this file on 25 December 2026.
- **The box for the key is no password box.** For a password box the browser offers to keep what is typed, and can send it to an online account. It is a text box that shows dots.
- **Windows locks the key** (DPAPI, for this Windows account on this PC). The key goes to Windows' own PowerShell through its input, never on a command line. The screen gets the last four characters and no more.
- **Saving a key checks it**: Studio asks Anthropic for its list of models, which is free and uses no AI. A key that Anthropic refuses is not kept, and the one before it stays. When Anthropic cannot be reached the key is kept and marked "Not checked yet".
- **The limit is kept twice.** A run does not start when its likely cost is more than what is left, or when there is no room for the most its last request can cost. And before each request that most is put aside, so a run that turns out dearer than expected stops before the limit. A request without a known end counts as the most it can have cost. So close to the limit Studio stops early: a web search needs more than 90p left, although it likely costs 10p.
- **Stop, and removing or changing the key, also count while a run is still starting.** Each request checks that the key is the one the run started with.
- **A start names exactly what was on the screen**: the items, the instructions, the number and the cost. When any of it has changed, nothing is sent.
- **The text that is shown is the text that is sent**, made by one function (`itemText`). Before each request it is searched for a key, a folder, a server address and an email address. When one is found, nothing is sent.
- **Money is counted in millionths of a pound and rounded up. $1 counts as £1.** The prices are in `ai/cost.ts` with the day they were looked up, and the screen shows that day.

## Different from the approved picture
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
4. The line "12 unsure answers were flagged ... Show them" comes with the suggestions.

## Notes for the suggestions
| # | What |
|---|---|
| G6-1 | A part of Studio hands its work over as a `WorkSource` in `ai/index.ts`: a title, the instructions, the items, and `take` for the answers. The cost, the limit, the showing, the counting and the stopping are then done. `take` has to check the answer (line 5 of the goal) |
| G6-2 | `Provider.ask` has to be written in `ai/anthropic.ts`. It has to keep to `mostOutput` and `mostSearches`, or the limit no longer holds, and must not try again by itself: Anthropic can then charge twice while Studio counts once. **How much one web search brings in has no limit at Anthropic.** `most.found` in `ai/cost.ts` is an estimate: 25,000 tokens, counted at twice their price. Compare it with the first real searches. A request that costs more ends its run, so the limit can be passed by part of one request and no more. GR-102 allows that only with the owner's yes: ask before web search is switched on. Also check how often Claude reads everything again in one search: `mostCost` counts one more time than there are searches. It throws `NotCharged` only when it is certain that a request cost nothing |
| G6-3 | The likely costs come from a guess of how much Claude writes for one item (`JOBS` in `ai/cost.ts`). The first real runs show both numbers side by side: compare them then and correct the guess |
| G6-4 | Anthropic's prices are written down in the code. When they change, change them with their date. Tax is not counted: Anthropic's prices are without it |
| G6-5 | The month is the calendar month on the PC's clock. It is not Anthropic's own bill, which also counts what other programs use with the same key |
| G6-6 | "Never sent" on the screen also names passwords, the server's name and trader positions. Those have no shape a program can recognise, so the parts that make items must leave them out, and be tested on it. The search before sending only finds keys, folders, addresses and email addresses. A version of four numbers (1.30.159.1) is taken for an address: leave it out of the items |
| G6-7 | GR-102 says the owner can see what was sent. Before a run every item can be looked at. Afterwards only the counts and costs are kept: keep the text too when real runs begin |
| G6-8 | The setting `ANTHROPIC_CUSTOM_HEADERS` of the PC still reaches Anthropic's library. It can replace the key, not show it. Nobody sets it by accident |
| G6-9 | An `ai.sqlite` that is completely empty counts as new: that is also what is left when the first save fails on a full disk. So a file that something else emptied starts the count at nothing. The key is gone then too, so nothing starts until the owner pastes it again. The limit is then £20 again and every job is on |
| G6-10 | A run that goes past the end of a month shows in each month's list with that month's part of the cost, and nothing says so. Leave such a run out when expected and real costs are compared (G6-3) |
| G6-11 | Any change to the tables of `ai.sqlite` after this needs a new version number, and a way over from version 1 (`ai/store.ts`) |
| G6-12 | Not tried with a real key or a real Anthropic: nothing may be spent yet. The first press on Save by the owner is the first real check |
