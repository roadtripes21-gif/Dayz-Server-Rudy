# Milestone 2, goal 5: price suggestions. What it found and decided

Started 25 December 2026. The goal, its "Done means" list and who changes which files: `../milestone-2.md`.

- **First piece: BRAZZ & BLOOD's list itself** (lines 1 and 8). Merged on 25 December (pull request 26).
- **Second piece: both prices side by side, and writing the chosen one** (lines 2 to 7). Built in the night to 26 December and merged that day (pull request 39).

## The two prices: decided while building
What the owner agreed on 25 December is in `../milestone-2.md`: answer 12, the "Done means" list, and answers 3 and 5 about the screens. The rest was chosen while building. The owner can change any of it.

| # | Decided | Why, and what it means |
|---|---|---|
| P-1 | **Studio's own price of an item in a Market file is its top price as it is in the file now** | Line 2. So once brazzblood's price is approved for an item, that is the owner's price, and it is what Studio starts from the next time, also for mod items near it |
| P-2 | **A mod item starts from the closest item the owner sells**: the item it is made from if that is much the same, otherwise one of the same subcategory with the same ammunition and the nearest numbers | Which numbers count: damage times rounds a minute for guns. For anything else the first of these that both have, from the same source: rounds it holds, bullet protection, room inside, zoom, energy, water. The price goes up or down by as much, rounded up. With no such number the price is the same. "Why?" names the item and the numbers |
| P-3 | **When the two are not much alike, the price is marked "low confidence"** and does not go along when its category is chosen. When they are too far apart, Studio gives no price | The number of items left out is shown with the reason, and one click takes them in |
| P-4 | **An item with no stock in its loot file is left out in the same way** | It does not spawn, so nobody needs a price for it yet |
| P-5 | **A new item goes in a Market file of its own**, named after the category with `_Mods` behind it, and no trader offers that file | A trader sells whole Market files. In the category's own file the item would be on sale the moment it is approved. The approved picture says "It is sold only once you add it to a trader", and this keeps that true. If a trader already offers the `_Mods` file, the panel and the proposal say that it is on sale at once, or, by the number behind that entry, that players can only sell it there, only get it as an attachment, or that Studio does not know (F-600). A trader can also list the item by itself, or its file may not be readable: then Studio says that instead (F-551, F-570) |
| P-6 | A new item is sold without a magazine or other parts, and copies the limits that are most common in its file | Studio does not know which parts belong to it. The proposal says so |
| P-7 | Colours of one thing are one entry with one price. Where brazzblood asks different prices for the colours, they are separate rows | As Expansion's own files do it |
| P-8 | **Only items of mods are offered as new items.** A vanilla item that no Market file has is not | The owner left those out of the market, and they are not what the page is for |
| P-9 | Choosing brazzblood for a category gives an item they do not price Studio's own price | As in the approved picture. A new item they do not price stays out |
| P-10 | One proposal for each category. An item that waits in Proposals can't be chosen again on this page, and Traders marks it "In Proposals" | Pricing it on Traders all the same makes two proposals that conflict, as with any two prices for one item. A category that is refused stops the ones after it, and the message names it |
| P-15 | While new items of a category wait in Proposals, its other new items can't be chosen | Both proposals would change the same new file, so only one of the two could be approved |
| P-14 | In Proposals "Why" says how many prices are brazzblood's, Studio's own or typed. In the list the ones that differ from most of them are marked, and every price with low confidence | The owner approves there, so it has to be seen there |
| P-11 | "Low for its stats" is only pointed out: a gun with the same ammunition, damage and rate that costs at least twice as much | As in the approved picture |
| P-12 | Money files (`IsExchange`) are not priced. An item that stands in two Market files is shown and locked | Studio cannot know which of the two the game uses |
| P-13 | On Traders both prices only stand beside the item. They are worked out when the first category is opened | It takes about a second, and other questions to Studio wait for it |
| P-16 | On Traders a mod's name and a range of prices may take two lines. For a trader's single items the suggested prices stand under the price box | With one more column the table did not fit. Nothing is cut off at its right-hand side now |
| P-17 | A price he typed is never dropped without a word. When its item is not on the page after reading again, or is locked, the page names it and keeps it, with a button "Forget it" | A file that a virus scanner holds for a moment made it vanish |

**None of their numbers are in this repository.** The tests on real files read their list from the private test files while they run.

## On the screens, but in no approved picture
Compared part by part with `3b-price-suggestions` and `2b-traders-expanded`. On 26 December 2026, 12:03 UTC, the owner said yes to merging with these extras. The question named A, B, C and F, and showed four pictures. The last column says which parts could be seen in them. The owner got pictures of the others right after the merge, and can have any of it changed.

| | Part | To be seen in the question's pictures |
|---|---|---|
| A | "7 new items are left out: for them Studio's price is a guess. Put them in too" | Yes |
| B | "Kept, but not sent: your price for ... Forget it" (P-17) | Yes |
| C | "undo" beside a price he typed | Yes |
| D | What "Use one for every category" opens: Studio's own, brazzblood, Leave them, Cancel | Yes |
| E | After sending: how many proposals were made, with the button "Open Proposals" | No |
| F | On Traders, a card "Suggested prices" with a link to Suggestions | No, but the question named it |
| G | The column Items counts new items too | Yes |
| H | "low confidence" under Studio's own price | Yes |
| I | "In Proposals", or "after" with the number of another proposal, in place of the box, and "N in Proposals" under the category | No |
| J | "Why?" follows the item he clicks, and has a line for the gap | Yes |
| K | Yellow notes when a file cannot be read; a last line with how many mod items are not here; "not edited by Studio" for an entry it cannot change | The notes only |
| L | On Traders both prices under each other; for a trader's single items under the price box | The first only |

## The list: decided while building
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
| G5-1 to G5-3, G5-10 | | Done, the last two with goal 4 |
| G5-4 | Goal 6 | `launch.ts` gives a started Studio the folder for the AI's own files (`aiFolder`, in the owner's Windows profile). `launchOptions` leaves it out, so that a test never reaches it |
| G5-5 | Goal 7 | Two waiting proposals of different categories could both add the same new item, if the sorting of it changed between them. The page stops this by name, but the service does not. Approved together, the item would stand in two Market files, and Studio would show it as locked in both. Restore undoes it |
| G5-8 | Later | For a new item that is a guess, or has only brazzblood's price, the category is a guess too, and "Why?" says so. Setting its subcategory on Sorting puts it right |
| G5-9 | Later | Each open price proposal is made again from all loot, Market and Trader files when the list is shown. If a virus scanner holds one of them at that moment, the proposals show as out of date until the next look. Nothing is written or lost. Fixed 29 Dec 2026 (F-685) |
| G5-6 | Goal 3, final check | On a copy of the owner's files, sending all categories at once takes about 6 seconds here, and approving them about 25. Git on Windows is slower |
| G5-7 | Goal 6 | `GET /api/prices` gives both prices, with what they rest on, for a whole category. `left` counts the mod items that have no subcategory Studio knows, or no price on either side |
