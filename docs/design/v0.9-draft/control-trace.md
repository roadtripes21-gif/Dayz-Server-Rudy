# Economy screen (S-04): control trace for the v0.9 mock-up (draft, 15 Dec 2026)

**Owner approved the look of both mock-ups (Economy and Proposals) on 15 Dec 2026.** Building v0.9 is a separate step that needs its own authorisation and a DV register entry (see `docs/records/owner-actions.md`).

Source: the shipped screen, read from `packages/ui/src/economy/EconomyScreen.tsx`, `ItemRow.tsx`, `packages/ui/src/shell/Shell.tsx`, `shell/unsent.tsx`, and the screenshot `docs/reports/screenshots/s04-1-overview.png`. The approved design is v0.8 dark with DV-019 to DV-054 (`docs/design/design-register.md`). This is a mock-up proposal only: no app code, no DV row, no decision changes until the owner approves.

Rule for every row below: the mock-up may change how a thing looks (colour, type, spacing, shape). It may not remove it, rename it, move it to another screen, add a function, or change what it does. The "Mock-up" column says where it appears. Every row must read "same behaviour" for the mock-up to be mergeable, except row 45, which the owner asked for and which is marked NEW.

| # | Control or message (exact text where there is one) | What it does today | Mock-up |
|---|---|---|---|
| 1 | Brand "DayZ Server Studio" and "Deer Isle Hardcore PvE" | Fixed header of the side bar | Same behaviour, same place |
| 2 | Nav: Home, Mods, Mod settings, Proposals, Economy, Traders, History and backups | Proposals, Economy, Traders, History are links; Home, Mods, Mod settings are shown, not clickable ("Not built yet"); the current one is highlighted | Same behaviour, same place |
| 3 | Proposals badge (open count) | Shows the number of open proposals | Same behaviour, same place |
| 4 | Nav click with unsent edits | Opens the leave dialog (row 41); ignored while a dialog is open | Same behaviour (not visible in a still) |
| 5 | "AI spend this month" and the bar, "£x of £20.00" | Shows spend against the cap | Same behaviour, same place |
| 6 | Header "Economy: how much spawns" | Screen title | Same behaviour, same place |
| 7 | Red alert banner (service errors, "The price preview failed.") | Shows an error message at the top of the main area | Same behaviour, same place |
| 8 | "No readable types file was found in the working copy." | Empty state | Same behaviour, same place |
| 9 | Intro text: "Nominal is how many of an item the economy aims to keep on the map and min is when it spawns more. Change a number and send it as a proposal. Nothing is written until you approve it." | Explains the screen | Same text, same place |
| 10 | "Types file" drop-down | Switches the types file; disabled while a send runs; with unsent edits it opens the switch dialog (row 42) | Same behaviour, same place |
| 11 | Mod file notice "This is a mod file. A mod update may overwrite edits made here. ..." | Shown when the file is not the vanilla one | Same text, same place |
| 12 | Read-only alert "This file is read-only: ..." | Shown when the file cannot be edited | Same behaviour, same place |
| 13 | Group chips with counts (All, categories, "No category") | Filter the list; pressed state | Same behaviour; moves inside the collapsible filter panel (row 45) |
| 14 | Tier chips (All, names, Unique, "No tier"), with a warning mark on undefined names | Filter the list | Same behaviour; moves inside the collapsible filter panel (row 45) |
| 15 | Usage chips (All, names, "No usage"), with a warning mark on undefined names | Filter the list | Same behaviour; moves inside the collapsible filter panel (row 45) |
| 16 | Search box "Part of an item name", "Clear" button, Escape clears | Plain text, case-insensitive filter | Same behaviour; stays visible when the filters are folded |
| 17 | Count line "Showing N of M items. An item with several tiers or usages shows under each of them." | Counts the visible items | Same text; moves to the filter bar so it shows when folded |
| 18 | Note "N shown only because of unsent edits." | Explains kept rows | Same text, same place |
| 19 | Group warning note | Shown for a group with a warning | Same behaviour, same place |
| 20 | Table header: Item, Nominal, Min, Tier, Usage | Five columns | Same columns, same order |
| 21 | Section rows: name, "N items", pill "not defined in cfglimitsdefinition" | Groups the rows | Same behaviour, same place |
| 22 | "No items match these filters." | Empty state | Same text |
| 23 | Item name button (monospace) | Click shows the item in the right panel (row 36) | Same behaviour |
| 24 | "Locked" pill with the reason | Marks a row that cannot be edited; its boxes are disabled | Same behaviour |
| 25 | "In Proposals: P-0001, ..." pill | Lists open proposals for the item | Same behaviour |
| 26 | Item notes (warning text) | Row-level warnings | Same behaviour |
| 27 | Nominal box | Whole number 0 to 999; starts a price preview; disabled while a send runs or the row is locked | Same behaviour, same place |
| 28 | Min box | Whole number 0 to 999; disabled as above | Same behaviour, same place |
| 29 | "Computed min N" and the rule line | Shown when a preview has answered; hidden while a newer one loads (DV-054) | Same behaviour, same place |
| 30 | "Computed min N, you set M." and "Use the computed min" | Shown when the owner's min differs; the button restores the computed min | Same behaviour, same place |
| 31 | Over-limit message with its four endings (computed / being worked out / failed) | Explains a min above 999 that goes with a nominal change (DV-036, DV-053, DV-054) | Same text, same place |
| 32 | "Use a whole number from 0 to 999 in both boxes." | Shown for a refused number | Same text, same place |
| 33 | Existing-value notes ("The existing nominal (N) is above the 0 to 999 limit. It stays as it is unless you change it.") | Warns, does not block | Same text, same place |
| 34 | "The min is above the nominal." | Warning only | Same text, same place |
| 35 | Tier and Usage chips in each row, "none" | Read-only display | Same behaviour, same place |
| 36 | Right panel: item detail (name, Category, Tiers, Usages, Locked) | Appears after an item name is clicked | Same behaviour, same place |
| 37 | Right panel: "Names this file uses" (checked file, warnings, "These are warnings only. ...") | Reports undefined names | Same text, same place |
| 38 | Right panel: "How the min is chosen" | Explains the min rule | Same text, same place |
| 39 | Row highlight for an edited row | Marks unsent edits | Same behaviour (a visible mark remains) |
| 40 | Footer: "No changes yet" / "N change(s) ready to send", and the Send button "Send N change(s) to Proposals" / "Send changes to Proposals" | Button is on only when every edit is valid, no preview is loading and no send is running | Same behaviour, same place |
| 41 | Leave dialog: "Leave this screen and lose your edits?" / "A send is still running", Cancel focused, Escape cancels | Confirms before leaving | Same behaviour (not visible in a still) |
| 42 | Switch dialog: "Switch file and lose your edits?" / "A send is still running" | Confirms before switching | Same behaviour (not visible in a still) |
| 43 | Sent banner "N proposal(s) made. Nothing is written until you approve them." and "Open Proposals" | Replaces the footer line after a send | Same text, same place |
| 44 | Fixed 2560 x 1440 dark layout | D-024 | Same |
| 45 | **NEW, owner-requested 15 Dec 2026: "Show filters" / "Hide filters"** | Does not exist today. Folds the Group, Tier and Usage chip rows into one bar that still shows the current choice for each ("Group All", "Tier All", "Usage All") and the count line. Search stays visible. No filter behaviour changes; only whether the chip rows are showing. | **New function: needs a DV row and the owner's approval before any build.** **Owner answers, 15 Dec 2026:** folded by default; remembers the last choice and which filters were selected; opens by itself when a filter is on. Still to settle before a build: how long it remembers (this visit, or after Studio is closed and reopened), and whether the remembered filters are kept per types file |

Not in a still, so not shown in the mock-up: rows 4, 41 and 42 (dialogs), loading states, and the keyboard behaviour. They stay unchanged because nothing in the app is changed.
