# Proposals screen (S-03): control trace for the v0.9 mock-up (draft, 15 Dec 2026)

Source: `packages/ui/src/proposals/ProposalsScreen.tsx` and the screenshot `docs/reports/screenshots/s03-2-min.png`. Same rule as the Economy trace: the mock-up may change how things look and nothing else. Sample rows in the picture are the test data from that screenshot (Test, Ratio, ratio, ratio_own, Big, Big, Same), not real server data. Side bar, header and AI spend are the same as Economy rows 1 to 6.

| # | Control or message | What it does today | Mock-up |
|---|---|---|---|
| 1 | Filter chips: All, Economy, Pricing, Traders, Needs attention, each with a count | Filter the open proposals | Same behaviour, same place |
| 2 | Table: select box, Item, Type, Change, Basis, Status | Lists open proposals; the item name button shows it in the Advisor | Same columns, same order |
| 3 | Select box per row | Ticks a proposal for approval; disabled for stale, conflict and while busy; "Needs confirmation" rows start unticked | Same behaviour, same place |
| 4 | Type pill, Change text, Basis text | Read-only display | Same text |
| 5 | Status pill: Ready, Needs confirmation, Stale, Conflict, Approved | Read-only status with a colour | Same words; colours may change |
| 6 | Highlight on the focused row | Marks the row shown in the Advisor | Same behaviour (a visible mark remains) |
| 7 | "No open proposals. Proposals appear here when they are made from the Economy and Traders screens." | Empty state | Same text (not shown in the still) |
| 8 | Error alert | Shows service errors | Same behaviour (not shown in the still) |
| 9 | Batch banner "Batch N applied. Backup taken and verified, N proposals applied and read back." (and the warning version) and "See in history" | Shown after an approve | Same text (not shown in the still) |
| 10 | Footer "N selected. A backup is taken before anything is written." and "N needs your confirmation first (tick it on the right)." | Counts ticked rows | Same text, same place |
| 11 | Button "Approve N selected" | On only when something is ticked, all confirmed and nothing is running | Same behaviour, same place |
| 12 | Advisor title and "Select a proposal to see why it was made and exactly what it changes." | Right panel header and empty state | Same text |
| 13 | Proposal card: item, change, "P-0003 · Economy" | Describes the focused proposal | Same text, same place |
| 14 | "Reject this proposal" | Rejects the focused proposal | Same behaviour, same place |
| 15 | Stale card with "Make it again" and "Discard" | Shown for a stale proposal | Same behaviour (not shown in the still) |
| 16 | Conflict card "This changes the same value as P-... Reject one before approving." | Shown for a conflict | Same behaviour (not shown in the still) |
| 17 | "Needs your confirmation" card with the note and "I confirm the game will use this value" | Required before approving | Same behaviour (not shown in the still) |
| 18 | "Nominal and min" card: Nominal and Min boxes, "Nominal was 15. Min was 10.", computed-min sentence, "Save change", "Use the computed min", form error | Edits a pending proposal | Same behaviour, same place |
| 19 | "Why" text | Explains the basis | Same text, same place |
| 20 | "Notes" list | Shown when there are notes | Same behaviour (not shown in the still) |
| 21 | "Exact file change" card (file path, old and new values, byte ranges) | Shows exactly what will be written | Same text; the byte-range lines are not shown in the still but stay |
| 22 | Fixed 2560 x 1440 dark layout | D-024 | Same |

No new function on this screen. Not shown in the still: rows 7 to 9, 15 to 17 and 20, because the app does not change.
