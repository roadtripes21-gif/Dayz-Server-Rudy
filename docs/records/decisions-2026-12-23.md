# Owner decisions of 22 and 23 December 2026: stock amounts and percentages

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

## Not settled here
- Which items the engine values on the owner's own server: all of them, or only mod items and the ones he picks. His answer 2 asks for a choice when files are loaded; the details are for the engine's own design step.
- The look of the percentage step's screens. It needs pictures and his typed yes to merge, like any other step.

## Who does what
The percentage step is built in its own thread, on its own branch, with its own authorisation record. This record holds the decision only.
