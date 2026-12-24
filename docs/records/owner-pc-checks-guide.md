# Owner PC checks guide (written 11 Dec 2026)

**Status (19 Dec 2026): historical.** Check 1 (7c click-through) was run and passed on 11 Dec 2026 (P-03 closed, `docs/archive/records/p03-click-through-evidence.md`), and the 6c real run (Check 2) was accepted on 12 Dec 2026. The open Windows checks today are the single line in `docs/records/owner-actions.md`; the commands there (`npx vitest run`, `npm run clickthrough`) are in `docs/guides/automated-click-through.md`. Keep this guide for Part 0 to Part A (getting real files) and the junction test, not as the list of what is outstanding.

(Where these checks are tracked: the one master list of what waits for the owner is `docs/records/owner-actions.md`; this guide only explains how to do them.) Two checks are waiting for Ed's Windows PC. This guide is plain English and in the order to do them. Nothing here changes the live DayZ server, and nothing here needs your Steam password. Never type or paste your Steam login into Claude chat, a file in this repo, or Git (CLAUDE.md and `.gitignore` forbid committing it).

- **Check 1 (P-03):** the step 7c click-through. Needs **no mod files**. About 15 minutes.
- **Check 2 (step 6c):** the real run of `npm run facts`. This is the only part that needs the real DayZ server files and mod files. Getting them takes the longest (downloads).

You can do Check 1 while the downloads for Check 2 run.

## What the repo does and does not say about getting mods

Checked in the repo (handover, charter, brief, CLAUDE.md, SETUP.md, milestone plan, continuity file): it says **nothing** about how the server or the 48 mods are meant to be downloaded. There are no Workshop IDs and no SteamCMD instructions. It only says:
- Your PC copy of the project is `<your-folder>`.
- `server-copy/` in the repo holds **text** config files only (no PBO files; `.gitignore` blocks `*.pbo`). Those are not enough for the facts command, which reads the mods' packed files (PBOs).
- Never commit the SteamCMD login.

So Part A below is standard Steam/DayZ practice, **not confirmed by the repo**. Check each folder as described, and tell Claude if it differs.

## Part 0. Prerequisites (once)

1. **Git for Windows** installed (`git --version` in PowerShell works). Already done if you ran SETUP.md Part 1.
2. **Node.js 22 or newer** (LTS from https://nodejs.org). The repo says "22 or newer". The database feature Studio uses (`node:sqlite`) arrived in Node 22.5, so if `node --version` shows 22.0 to 22.4, install the current LTS. Check: `node --version`.
3. Open PowerShell and run `cd <your-folder>`.
4. Run once: `git config core.autocrlf false` (this was on your 10 Dec to-do list; it keeps server files' line endings untouched).
5. If PowerShell says "running scripts is disabled", type `npm.cmd` wherever this guide says `npm`.

## Part A. Get the real files (for Check 2 only)

You need two things on disk: (1) the **vanilla DayZ server files**, (2) the **mod files**. Plan roughly tens of GB of free disk for 48 mods plus a few GB for the server files (sizes are my estimate, not from the repo).

**A1. Vanilla server files.** In the Steam app: Library, set the filter to include **Tools**, find **DayZ Server**, Install. (This is a free Steam tool. It is Steam app 223350.) Default place: `C:\Program Files (x86)\Steam\steamapps\common\DayZServer`. Open that folder; you should see `DayZServer_x64.exe` and an `addons` folder full of `.pbo` files. No SteamCMD needed, no login typed anywhere.

**A2. Mod files.** Mods come from the Steam Workshop and need the DayZ game (not the server tool) on the Steam account that owns DayZ.
1. Install the **DayZ Launcher** (or use the Steam Workshop pages), sign in through Steam as normal, and **Subscribe** to each of your mods. Let them finish downloading.
2. Steam stores them under the Steam library, usually `C:\Program Files (x86)\Steam\steamapps\workshop\content\221100\` (221100 is the DayZ game). Each mod is a folder named by a number (its Workshop ID), and inside it should be an `addons` folder with `.pbo` files.
3. **Point the command at that `221100` folder**, not at `...\DayZ\!Workshop` (that one holds links to the same folders. Since step 6c-fix2 a mod folder that is a link directly inside the folder you give is read, once; any link deeper inside a mod is skipped and listed. Pointing at `221100` is still the plainest.)
4. Mod folders will have number names, not friendly names. That is fine for this test.
5. Quick check: open 2 or 3 of the number folders. If a folder has no `addons` folder or no `.pbo`, note its number.
6. The repo says 48 mods (BS Base Building excluded). The names of 36 of them are in `server-copy\mods`. Subscribe to all 48 for the real test. If that is too much to do before you are back, a **small first run is still useful**: just Expansion and Deer Isle.

**Do not use SteamCMD for the mods unless you really want to.** Workshop downloads of DayZ mods through SteamCMD need a Steam login that owns DayZ. If you do use it, type the login only into the SteamCMD window, never into chat, and keep it outside `<your-folder>`.

## Part B. Check 1: the step 7c click-through (P-03). No mod files needed.

This tests the code merged to `main`.

1. In PowerShell: `cd <your-folder>`
2. `git checkout main` then `git pull`
3. `git status`. It should say "nothing to commit, working tree clean". If not, copy what it says and stop.
4. `npm ci` (if it fails, try `npm install`).
5. `npm start`. Wait for `Studio is running at http://127.0.0.1:4180`. A yellow "SQLite is an experimental feature" warning is normal.
6. Open **Chrome or Edge** at `http://127.0.0.1:4180/#/proposals`. Screen should be 2560 x 1440 or it will scroll.

Now the eight tests (from the end of `docs/archive/reviews/2026-12-10-step7c-fix/review.md`). After each, note "ok" or what you saw.

1. **Dialog.** Click **Economy**, type `5` in any Nominal box. Click **Proposals** in the left sidebar. A warning dialog appears. Press **Esc**: it closes. Open it again, press **Tab** several times: the focus stays on the two buttons in the dialog (it must not wander behind it).
2. **Back, Cancel, Back.** From Proposals click Economy, type `5` in a box, press the browser **Back** button. A dialog appears. Click **Cancel**. Press Back again: the dialog appears again. Click **Leave and discard the edits**: you land on Proposals. Press the browser **Forward** button: you are on Economy again.
3. **Lock during a send.** Change the **Min** of at least 5 items (a different number in each Min box). Click **Send**. While it runs (a second or two), try to type in a box, change the Types file box, and click Proposals in the sidebar. Boxes and the file box must be greyed out. The sidebar click must show "A send is still running". Press Cancel. When it finishes you must see a banner "N proposals made", and Proposals must list the new items. (If it finishes too fast to try, say so; try again with more items.)
4. **Limits.** In a Nominal box type `1000`, then `12345`, then paste `12 34` with Ctrl+V. Send must stay greyed with a red message each time. Type `999`: allowed. (Do not send. Clear your edits afterwards.)
5. **Reload.** Type an unsent edit, press F5. The browser must ask before leaving. Choose to stay.
6. **Fast mouse Back.** Click the real mouse Back button twice quickly, then hold Alt+Left. Note which screen you end on. Known small fault F-012. Only tell Claude if you **lose an edit** or the screen does not match the address bar.
7. **Ctrl-click and middle-click** the Proposals link with an edit typed. Ctrl-click shows the dialog (known, F-006). Middle-click opens a new tab.
8. **Typing speed.** Type quickly in a Nominal box. It should keep up with your typing (this was on your 10 Dec list).

Stop Studio: click the PowerShell window and press **Ctrl+C**. Then `git status` should still be clean (Studio keeps its own `studio\pending.sqlite`, which Git ignores; the proposals you made are not server changes).

**Pass looks like:** every test above matches, apart from the two known oddities. Say **"click-through passed"**, or list what did not match, with the number of the test.

## Part C. Check 2: the step 6c real run (`npm run facts`)

Step 6c is **not on `main` yet**; it is on the build branch `claude/fervent-curie-6e1udt` (at the 6c-fix2 commit, report `docs/archive/reports/2026-12-11-step6c-fix2.md`). That branch only adds files (reader code and tests, plus one new line in `package.json`); the screens are untouched. Run `git log -1` after the checkout: the top line should start with `6c-fix2:`. If it does not, run `git pull` again.

1. Make sure Studio from Part B is stopped (Ctrl+C), and `git status` is clean.
2. `git fetch origin`
3. `git checkout claude/fervent-curie-6e1udt` then `git pull`
4. `npm ci` (or `npm install`)
5. **Run 1, mods only.** Use quotes, **no backslash at the end**:

   `npm run facts -- "C:\Program Files (x86)\Steam\steamapps\workshop\content\221100"`

   (Change the path if your Steam is elsewhere.) Note the time it takes (use the clock; or put `Measure-Command { npm run facts -- "..." }` in front and read "TotalSeconds"). If it has run **more than 15 minutes** with no output, press Ctrl+C and tell Claude which mod was last (known risk F-017).
6. Copy the text from **"Item facts summary"** to the **"Written:"** line. Save it as Run 1.
7. **Run 2, mods plus vanilla.** Same command, second path after the first, space between, each in quotes:

   `npm run facts -- "C:\Program Files (x86)\Steam\steamapps\workshop\content\221100" "C:\Program Files (x86)\Steam\steamapps\common\DayZServer"`

   Copy its summary the same way and save it as Run 2. (Vanilla server folder is read as one "mod". That is fine as long as nothing else is inside it.)
8. Look for these lines in the summary (new in 6c-fix2; they appear only when they apply):
   - **"Mod folders that are links: N (read: R, not read: K)"**: how many of your mod folders are links (shortcuts) and how many were read. A link that was not read has its own row in "Mods that could not be read" with a plain reason, for example "Not read: already read as @X."
   - **"Links inside mods that were skipped (not followed): N"**: links deeper inside a mod are never followed. Fine to see a few. Tell Claude if you see hundreds.
   - **"Config larger than 64 MB, not read"**: a config file over 64 MB is refused on purpose. If you see this, send Claude the mod name and the size, because it tells us your real largest config.
   Also look for the heading **"Mods that could not be read"** in both. Any line saying **"stored compressed"** means Studio needs a decompressor (not built yet): that is a result to report, not something you broke.
9. `git status`. It must say clean. The result file `studio\item-facts.sqlite` is ignored by Git. Nothing in your server or mod folders is changed (the command only reads them).
10. Note any other warnings. The yellow "ExperimentalWarning" for SQLite is normal.

11. **Memory watch.** While a run is going, open Task Manager (Ctrl+Shift+Esc), find **Node.js JavaScript Runtime**, and note the biggest Memory figure you see. A big config can need about 40 times its own size in memory (measured on test data). If the PC slows to a crawl or Node closes, say which mod was last in the output.

**Paste back to Claude:**
- Both summaries (Run 1 and Run 2).
- Every "could not be read" or "stored compressed" line, in full.
- The time each run took.
- Any other red or yellow text other than the SQLite experimental warning.
- The output of `git status`.
- The biggest Node memory figure you saw in Task Manager.
- Your Node version (`node --version`) and roughly how many mod folders you pointed it at.

**Pass looks like:** both runs finish and print a summary with "Written: studio/item-facts.sqlite", the counts of mods read and items with facts are above zero, "Mods that could not be read" is 0 (or each one has a clear reason), no "stored compressed", and `git status` is clean. A fail is not a disaster: report it. The point of the run is to find out what real files do. Findings F-017 to F-031 in `docs/records/findings-log.md` and the 6c review list what is expected to need fixing afterwards.

## Part D. Check 3: the link / junction test on Windows (from the 6c-fix2 report)

This is only worth doing if your mod folders are links (junctions). It needs **one real mod folder** from Part A (any one, or an empty folder that contains a folder called `addons` with one `.pbo` in it). It changes nothing in your mods: it makes three shortcuts in a new test folder and reads them.

Use **Command Prompt** (not PowerShell) for the `mklink` lines. Replace `D:\path\to\one\real\mod` with the real path of one mod folder (the folder that holds `addons`).

1. `mkdir C:\studio-link-test`
2. `mklink /J C:\studio-link-test\@Real "D:\path\to\one\real\mod"` (it should say "Junction created")
3. `mklink /J C:\studio-link-test\@Same "D:\path\to\one\real\mod"` (a second shortcut to the same mod)
4. `mkdir C:\gone`, then `mklink /J C:\studio-link-test\@Gone C:\gone`, then `rmdir C:\gone` (a shortcut that now points to nothing)
5. In PowerShell, in `<your-folder>` on the 6c-fix2 branch: `npm run facts -- "C:\studio-link-test"`
6. **Expect:** `@Real` read once (one mod found with items); `@Same` listed as "Not read: already read as @Real."; `@Gone` listed as "Not read: link points to nothing."; the line "Mod folders that are links: 3 (read: 1, not read: 2)".
7. Optional, needs a Command Prompt run as Administrator: repeat with `mklink /D` (a symbolic link) instead of `/J`. Same expected result.
8. Copy the whole summary back to Claude. If `@Same` was read as a second mod, or the numbers differ, that matters (Windows capitalisation can make two paths look different: known risk F-049).
9. Clean up: `rmdir C:\studio-link-test\@Real`, then `@Same`, then `@Gone` (rmdir on a junction removes only the shortcut, not the mod), then `rmdir C:\studio-link-test`. Do **not** use `del` or `rd /s` on the junctions.

**Important, until F-045 is fixed:** never make a link whose target is a whole drive such as `C:\`, and never point `npm run facts` at a folder that contains such a link. The reader would try to read the whole drive.

## Suggested order

1. Part 0 (prerequisites), 10 minutes.
2. Start the Part A downloads (A1 and A2), then do Part B while they run.
3. Part C after downloads finish. Part D (links) is quick and can be done any time on the same branch.
4. When done: `git checkout main` so your PC is back on main.

## Rules these checks follow (charter)

The Golden Rules Charter and the decision register come first. These checks only read files (D-026: Studio never touches the live server), never use your Steam login, and use no paid connector (CLAUDE.md). If any step here would clash with the charter, stop and ask.
