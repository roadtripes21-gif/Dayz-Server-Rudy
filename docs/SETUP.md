# Setup guide - GitHub (local folder) and Claude Code

Local working copy: `<your-folder>`
GitHub repo: https://github.com/roadtripes21-gif/Dayz-Server-Rudy

## Part 1 - Connect the local folder to GitHub (once)

1. Install Git for Windows (https://git-scm.com/download/win) with the default options. Open a new PowerShell window afterwards and check: `git --version`.
2. Tell Git who you are (once per PC):
   `git config --global user.name "Your Name"`
   `git config --global user.email "you@example.com"`
3. Open PowerShell in the project folder: `cd <your-folder>`
4. Turn the folder into a Git repo: `git init`
5. Point it at GitHub: `git remote add origin https://github.com/roadtripes21-gif/Dayz-Server-Rudy.git`
6. Download the repo history: `git fetch origin`
7. Move to the GitHub version without touching your files: `git reset origin/main`
8. Name the branch and link it: `git branch -M main` then `git branch --set-upstream-to=origin/main main`
9. Check: `git status`. Files identical to GitHub are not listed. If CLAUDE.md, docs/ or .gitignore show as modified, run `git pull` (or `git checkout -- .` to take the GitHub copies).
10. First sign-in: the first command that talks to GitHub (`git pull`) opens a browser sign-in via Git Credential Manager. Sign in as roadtripes21-gif and approve.

## Part 2 - Daily routine

- Start of work: `git pull`
- See what changed: `git status`
- Save a piece of work: `git add -A` then `git commit -m "short description"`
- Send to GitHub: `git push`
- If cloud work has been done: `git pull` brings it down (cloud work arrives on a branch: `git fetch` then `git checkout <branch>`, or merge its pull request on GitHub first).
- Rule: only one place (local or cloud) works on a branch at a time. Always push before switching.

## Part 3 - Claude Code on your PC

Easiest route: the Claude desktop app. It includes Claude Code in its Code tab, so no Node.js and no terminal install is needed.

1. Install the Claude desktop app for Windows (https://claude.ai/claude-code/desktop-download?platform=win-x64) and sign in with your Claude account (Claude Code needs a paid plan).
2. Click the Code tab at the top of the sidebar.
3. Under the prompt box choose the Local environment, then the folder control, Open folder, and pick `<your-folder>`.
4. Pick the main model in the model picker (Sonnet).
5. First message: `Read CLAUDE.md, docs/charter.md and docs/brief.md, then tell me what you understand the project to be and what the first milestone is.` Check the answer before building anything.
6. Advisor: type `/advisor opus` in the prompt box (works in the desktop app). `/advisor off` turns it off.
7. Subagents (optional): save a file such as `.claude/agents/test-runner.md` in the project with `model: haiku` in its header, or ask Claude Code to create one for you.
8. Permission mode: start on Manual (it asks before each change) until you trust the flow. Review the diff view before committing.
9. Work in small steps, tests first, review each commit before `git push`.

Optional alternative, the terminal version (also no Node.js needed): in PowerShell run `irm https://claude.ai/install.ps1 | iex`, open a new PowerShell, check `claude --version`, then `cd <your-folder>` and run `claude`. Git for Windows is recommended.

## Part 4 - Claude Code in the cloud (PC off)

1. Open Claude Code on the web (claude.ai/code) and connect the GitHub repo roadtripes21-gif/Dayz-Server-Rudy.
2. Start a session on the repo and describe the task. It works on a branch and pushes it.
3. Back at your PC: `git fetch`, review the branch (or its pull request), merge, then `git pull` on main.
4. Cloud sessions cannot see your PC, the live server or SteamCMD. Keep tasks to UI, code, tests with sample files, and docs.

## Part 5 - How to start Studio

Studio runs on your PC and opens in your browser. It only edits the working copy in the `server-copy` folder of this project. It never touches your live server.

Needs (once): Git for Windows (Part 1) and Node.js 22 or newer from https://nodejs.org (the LTS download, default options). Open a new PowerShell afterwards and check: `node --version`.

1. Open PowerShell in the project folder: `cd <your-folder>`
2. Get the latest version: `git pull`
3. Install the tools (first time, and again whenever `git pull` brings in new tools): `npm install`
4. Start Studio: `npm start`
5. Wait for the line `Studio is running at http://127.0.0.1:4180`, then open that address in your browser. The screens are made for a 2560 x 1440 display.
6. To stop Studio, click the PowerShell window and press Ctrl+C. If a save or restore is going on, Studio finishes that first. The window may show its prompt again a moment before that; wait a few seconds before you close it.

Good to know:
- `npm start` builds the screens each time, so it takes a few seconds before it says it is running.
- A yellow "SQLite is an experimental feature" warning is normal on Node 22 and harmless.
- "Port 4180 is already in use" means Studio is probably already running (look for an open browser tab), or another program uses that port. Close it and run `npm start` again.
- If PowerShell says "running scripts is disabled on this system", use `npm.cmd install` and `npm.cmd start` instead of `npm`.
- Studio keeps its own list of open proposals in `studio\pending.sqlite`. Git ignores it. Your history and backups are the Git commits.
- Not yet checked on Windows: this was built and tested on Linux. If it fails on your PC, copy the red message into Claude chat.
