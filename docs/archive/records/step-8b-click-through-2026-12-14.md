# Step 8b Windows click-through, 14 Dec 2026 (owner)

Result: **failed. Step 8b is not accepted.** PR 48 (code) and PR 50 (records) are not to be merged. The owner says the Traders screen needs a complete redesign because it is very complicated to use.

Evidence: six screenshots, 21:22 to 21:24 on 14 Dec 2026 (in the project files). What each shows:
1. Review proposals, 34 proposals; red banner "The changes could not be saved to Git. Nothing was written or changed." Weapons (Traders) ticked and Approved; Advisor shows a conflict on AlarmClock_Blue. (Two screenshots of this, different zoom.)
2. Traders, Weapons trader file, tab "What Weapons sells and buys": table of 9 categories visible, each with a dropdown and a Remove button; text at the top cut off; "No changes yet".
3. Same screen with the add-a-category picker open: 67 Market categories, "Already on this trader" or Add on each; the real table is squeezed to one row underneath.
4. Picker searched for "ex": 2 of 67 (Exchange marked Currency, Explosives_And_Grenades); Assault_Rifles set to "Players can buy and sell"; "3 changes ready to send".
5. A close-up of the "Reject one before approving" conflict box (P-0036).

Steps from the plan, as far as the screenshots show (the owner has not listed each result; to confirm with him):
- Open Traders, pick a trader, Remove buttons visible at 2560 x 1440: shown working, but crowded and cut off (F-164, F-165).
- Change a mode: shown working (Assault_Rifles changed).
- Add from picker, search box with count: shown working ("2 of 67").
- Send, approve: **failed** at approval (F-163).
- Stop-server reminder, only the trader file changed, history and rollback: not reached, so not checked.
- Remove then Undo, leave-screen warning: not visible in the screenshots, to confirm.

Findings: F-163 to F-167 in `findings-log.md`.
