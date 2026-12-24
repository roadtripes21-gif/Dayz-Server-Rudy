# Automated click-through (step PW)

Run `npm run clickthrough` in the project folder (PowerShell works). It builds the screens, drives every screen in real Chromium at 2560 x 1440 against throw-away copies (never the live server, never `server-copy/` itself except the read-only real-file checks, never the facts database) and prints a plain result per screen, then the folder with the screenshots. It takes a few minutes.

First time on a PC (once, after `npm ci`): run `npx playwright install chromium` in the project folder. It downloads the browser the checks drive (added 18 Dec 2026).

Since 23 Dec 2026 GitHub also runs it on every pull request, as the check "Browser tests (Chromium)", and since 24 Dec 2026 on Windows too, as "Browser tests (Chromium, Windows)" (D-047). For now both are information only: a red one does not stop a merge, but Claude looks into it and tells you what it was. After five clean runs in a row of the first one you will be asked to make it a required check. The Windows one stays information only for now.

## What it replaces from your manual passes
| Manual check | Scripted by |
|---|---|
| 7c click-through 1 to 5, 8 (leave dialog, Back, lock while sending, limits, reload warning, typing speed) | `economy`, `step7c-fix`, `typing-speed`, `f013` |
| Economy edit, min rule, Send, nothing written before approval | `economy`, `journey` |
| Proposals: confirmation tick, conflicts, one batch per approval | `proposals`, `journey` |
| History: Review restore, Cancel changes nothing, Restore now puts files back | `history`, `journey` |
| Traders screen read-only checks, bulk preview, warnings | `traders` |
| No console errors, no failed requests, nothing outside Studio | every file |

## Your eyes only (a script cannot judge these)
- Look and feel: colours, spacing, wording, whether a screen is easy to understand. Open the screenshots folder.
- The Windows hook checks in `docs/archive/reports/2026-12-16-step-p2.md` and `step-p2b.md` (they test your PC's protected folders).
- Anything that needs the real live server or your real mods folder.

## Limits
- It uses synthetic data for the Economy to History journey and your copies of the real files only where the older checks already did.
- A pass means the clicks and file results are right; it does not mean the screen looks right.
