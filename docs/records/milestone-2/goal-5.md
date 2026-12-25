# Milestone 2, goal 5: price suggestions. What it found and decided

Started 25 December 2026. The goal, its "Done means" list and who changes which files: `../milestone-2.md`.

**First piece: BRAZZ & BLOOD's list itself** (lines 1 and 8). Studio's own prices, the two prices side by side and writing a price come after sorting is in.

## Decided while building
- **Their site is asked only when the owner presses "Fetch the newest list".** Never when Studio starts, and never by itself. One address, `https://brazzblood.github.io/brazz-items/data.json`. When it sends Studio on to another address, that is not followed: only this one was agreed.
- **The list is kept exactly as it came**, as `studio/item-list.json` in the data folder. A fetched list is read whole first. One that cannot be read, that breaks off or that is far too large is not kept, and the one from before stays.
- **The owner said yes to that one file** on 25 December 2026: "Yes studio can keep the list as well." The owner also asked to keep an eye on how much in this public repository is clearly tied to BRAZZ & BLOOD. This piece adds the credit and the address the fetch needs, and none of their items, prices or totals: its tests use made-up lists, or count in the private test file while they run.
- **How they trade is left out when the list is read** (`core/src/item-list.ts`), so no other part of Studio can see their sell percentages or where their traders stand. They do stand in the kept file. A test changes all of them in the real list and gets exactly the same items.
- **The age is counted from the date in the list**, not from when it was fetched. The screen shows both.
- **A new list says how many items have a price, and how many had one before** (G1-5): a list that lost most of its prices can still be read.
- **A fetch goes on when the owner leaves the page.** Pressing the button is answered at once. The service remembers how the last fetch ended, and when, until the next is pressed or Studio stops. The page, here or in another window, only shows what the service says, and asks again every second while a fetch goes on. No request is held open: a browser allows six at a time, and a page that was opened again five times had used them all (review of pull request 26).
- **A date that is no real date, or that lies more than a day ahead, gives no age.** A date that is no real date is shown as the list has it.
- **Fetching does not wait for a save or a restore, or the other way round.** It touches none of their files.

## Notes for the later pieces and goals
| # | For | What |
|---|---|---|
| G5-1 | Goal 5, next piece | The screen `ui/src/prices/PricesScreen.tsx` has the top of the picture `3b-price-suggestions`. The tiles and the panel on the right describe the list for now; the tiles, the table, the bar at the bottom and "Why?" of the picture take their place |
| G5-2 | Goal 5, next piece | `GET /api/item` reads and checks the whole list again for each question, about 6 MB. That is fine for one look. A table of all items should read it once |
| G5-3 | Goal 4 | "Suggestions" in the menu opens "Trader prices" until "Loot on the map" exists. Then it opens that one, because it stands first in `screens.ts` |
| G5-4 | Goal 6 | `launch.ts` gives a started Studio the folder for the AI's own files (`aiFolder`, in the owner's Windows profile). `launchOptions` leaves it out, so that a test never reaches it |
