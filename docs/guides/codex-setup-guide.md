# Guide: setting up Codex to do the heavy reviews (cloud route, works from anywhere)

Written 13 Dec 2026, revised after the first cloud test review the same day. For the owner (plain English, click by click). This is for decision D-029: Codex does the heavy first review of each step, then Claude does a short verification pass. **Codex is review only (D-028).** In this route Codex works on a copy of the GitHub repo inside OpenAI's cloud container, so you can start a review from any browser. The old desktop-app route is kept at the bottom as a fallback only.

## What is a rule, and what is actually enforced
Be clear about this, because it is easy to get wrong. There are three different things:
- **Instructions** (D-028, D-029, `AGENTS.md`, the review prompt): Codex is told never to commit, push, create branches or pull requests, or touch the live server. These work because Codex follows them, not because anything stops it.
- **Permissions you grant** (the GitHub connector): you connected GitHub with **write access** to `Dayz-Server` only. That means Codex's own buttons *could* push or open a pull request if someone pressed them. GitHub's ruleset to protect `main` is **not enforced** on a private repo on the free plan, so nothing at GitHub's end would stop a push to `main` either.
- **Technical restrictions I have verified:** only these. The container has no internet during the agent phase unless you allow it (the first test shows it did block `git fetch` until extra permission was given); and Codex's work happens in its own container, not on your PC. Nothing here stops a commit inside the container, and nothing proves the connector cannot push.

**So the safeguard is: you never press Commit, Push, Create PR or Apply on a Codex task, and you only copy its final message.** If you want it stronger, ask me to check whether the connector can be reduced to read-only access; I have not verified that this is possible.

## What I checked, and what I could not
I read OpenAI's current pages on Codex cloud, cloud environments, agent internet access and the GitHub integration. They confirm: you start a task from chatgpt.com with an environment linked to a repo; an environment has a setup script (with internet) and agent internet access that is off by default after setup; a finished task shows an answer and a diff, and you choose whether to commit or open a pull request. They do **not** list the connector's permissions, and the screens have been renamed recently. The first real test (below, "Result of the first cloud test") showed what actually happens.

## Part 1: one-time setup (already done by the owner on 13 Dec 2026)
1. **Sign in** at chatgpt.com with the account you use for Codex (cloud tasks need a plan that includes Codex cloud).
2. **Connect GitHub**, choosing **Only select repositories** and ticking `Dayz-Server` only. Write access was granted. Never "All repositories".
3. **Environment `dayz-review`:** repository `roadtripes21-gif/Dayz-Server-Rudy` only; setup script `npm ci`; agent internet access **off**; no secrets or variables. **Node version:** the test run got Node 24 although CI uses Node 22. All 2,143 tests passed on 24, so this is accepted for now; if the "Set package versions" option lets you pin Node 22, do so. Also see "Getting the right revision" below.
4. **Do not switch on** automatic review, auto-create PR, push or commit anywhere in Codex settings.

## Getting the right revision (the first test found the branch was missing)
In the first test the container had only `main`, no branch picker was available, and `git fetch` was blocked until extra permission was given. So **do not rely on the branch name.** The prompt below uses an exact commit ID (a SHA) that I give you for each review:
- I give you the branch name **and** the full commit ID.
- Codex must check it is looking at exactly that commit (`git rev-parse HEAD` must print that ID). If the commit is not there, it may try `git fetch origin <branch>` once and then `git checkout --detach <commit ID>` (a detached checkout creates no branch). If that fails it must **stop and report**, not review `main` or another revision.
- **Approve the permission requests that are needed for this fetch and for running the tests** (see below). Say no to anything else.
- If the fetch is always blocked, there are two fixes, in this order. (A) Put the fetch in the environment's setup script and its maintenance script (both have internet): `git fetch origin '+refs/heads/*:refs/remotes/origin/*'` after `npm ci`. I have not verified that the maintenance script runs before each task. (B) Only if A fails and you decide to: set Agent internet access to a domain list containing only `github.com`. That slightly widens what a prompt-injected task could reach, so I recommend A first.

## Part 2: for each review (about 5 minutes of your time)
I will give you the branch name, the commit ID, the step name and the tier (DEEP or LIGHT), with the prompt filled in. **PRs that change the charter or the decision register count as DEEP** (see "Tiers" in `docs/records/review-routine.md`).
1. Go to chatgpt.com/codex (or start a chat with **Work in: Cloud**). Choose the environment **dayz-review**. If a branch picker exists, choose the branch; otherwise leave the default (the prompt handles it).
2. Paste the prompt and send it.
3. Wait (the first light test took about six minutes; a deep review will take much longer). You can close the page and come back.
4. **Approving permission requests while it runs.** Codex may ask permission for extra access. **Yes** to: `git fetch origin <the branch>` for the review; running `npx vitest run`, `npx tsc --noEmit -p .` and node or npm commands; and git commands that run inside temporary test repositories (the project's own tests create throwaway git repositories and commit in them; the first test failed with a `spawnSync git EPERM` error until this was allowed). **No** to anything that installs new software, uses other websites, pushes, creates a branch or pull request, or touches anything outside the project folder and temp folders. If unsure, say no and tell me.
5. **When it finishes, do not press Commit, Create PR, Push or Apply.** Its final message should be one grey code box: click the **Copy** button on that box (no need to highlight anything), and paste it into our chat, or as a new comment on the pull request.
6. Tell me it is posted. I do my short checking pass. You can delete the Codex task afterwards.

### The review prompt to paste (cloud route)
Since 14 Dec 2026 the standing instructions live in the repo, in `docs/records/codex-review-standing-prompt.md` (everything the long prompt used to say, plus the output format). The prompt you paste is short: the target, the step, the tier, an optional step scope, and the safety rules repeated in case a branch changes the files. I fill in the brackets for you each time.
```
REVIEW ONLY of commit [FULL COMMIT ID] (branch [BRANCH]), step [STEP], tier [DEEP or LIGHT].
Before checking out the commit, read from main and follow exactly: AGENTS.md and docs/records/codex-review-standing-prompt.md (revision check, rules, read order, tier, output format).
Safety, repeated in case the branch changes those files: never commit, push, create branches or pull requests; never run npm run facts or touch studio/item-facts.sqlite, server-copy/ (outside the tests' own temporary copies) or the live server; the charter wins; your final message is the whole review in ONE four-backtick code block.
STEP SCOPE: [step-specific scope, or "none: full routine"]
```

## Who does what Codex cannot (verification-pass duties)
Codex's container cannot run the browser suite, compare screenshots or see CI. For a deep step, **Claude** (in its own cloud environment, which has a browser) runs the browser tests and the same-environment screenshot comparison, reads the CI results for the head commit, and checks a sample of Codex's key claims; **you** do the numbered Windows click-through. A deep step is not accepted until these are done and recorded.

## Result of the first cloud test (13 Dec 2026)
Codex reviewed PR 40 at commit 32a5412 as a LIGHT review: about six minutes, with the interrupted first test run. It ran the type check and the full test suite (2,143 passed, 0 failed, 3 skipped, Node 24). It read the charter and decision register, and found twelve points; Claude verified them (see `docs/archive/reviews/2026-12-13-codex-cloud-test/review.md`). It could not: see CI results, check the connector or account settings, run browsers, or fetch the branch without extra permission. The fixes from the test are in this guide and in the other review records.

## How to repeat the test run (optional, for a new environment)
1. Pick a tiny test: use the branch of this PR (`claude/project-thread-rlsb47`), tier LIGHT, step name "Codex cloud test".
2. Run Part 2. It passes if: the setup script ran (`npm ci` finished), Codex ran the tests and reported counts, it read AGENTS.md and the checklist, and its final message is a review in the X-1 style with the two lists.
3. It fails if: setup failed, it cannot see the branch, it says it needs internet, or it offers to create a PR for the review (ignore the offer, and tell me).
4. Send me the review text and anything that looked odd. That one test also tells us roughly how much of your plan's allowance a review uses.

## What goes to OpenAI
Codex reads the files in the repo copy: code, docs and the text config files in `server-copy/`. There are no secrets (the CI secret scan checks this) and no Steam mod folders. Do not add any secrets to the environment.

## If something goes wrong
- **The connector asks for more than I expect:** stop and send me the screen.
- **A Commit, Push or Create PR button was pressed by mistake:** tell me at once. Because `main` is not protected on a free private repo, I will check `main`'s history straight away and, if anything landed, we will deal with it together before anything else is merged.
- **It cannot run the tests:** check the setup script is `npm ci` and Node is 22. Browser tests may not be possible in the container; the prompt says to find a substitute and say so, and I run what it could not.
- **To switch it off:** delete the `dayz-review` environment (Codex settings, Environments) and remove the app in GitHub (Settings, Applications).

## FALLBACK ROUTE: Codex desktop app on your PC (only if the cloud route does not work, and only at home)

### Why a throwaway copy
Codex needs to *run* things to review properly: the tests, deliberate breaks of the code to see whether the tests notice (mutation checks), fuzzing, file round trips. That means writing scratch files and editing code *in the copy*. A completely read-only mode would stop it doing that work, and doing it in your real folder would risk your real project. So Codex works in `<review-copy-folder>`, a fresh clone with its link to GitHub removed. With no remote, a push from the copy fails, and the copy is a separate folder from your real repo, so nothing it does there should reach them; this is an instruction plus a separate folder, not a guarantee, and Codex could still make local commits inside the copy, which do not matter. When the review is finished you delete the copy.

### Part 1: one-time setup
1. **Install the app.** Open the Microsoft Store, search for **ChatGPT**, install it (or in PowerShell: `winget install --id 9PLM9XGG6VKS -s msstore`). Open it and sign in with the ChatGPT account you use for Codex. Codex is available on Plus, Pro, Business, Enterprise and Education plans for cloud work; the desktop app is also included on other plans with limits. Your usage allowance is your plan's. If it asks you to turn on anything about "cloud" or to connect GitHub, you do not need to: say no or skip.
2. **Check Git and Node are installed.** Open PowerShell and type `git --version` and `node --version`. You already have both on this PC. If `git` says "not recognised", run `winget install --id Git.Git`.
3. **Find Codex inside the app.** In the ChatGPT desktop app, open the **Codex** section (named Codex in the sidebar or a mode switch; if you cannot see it, send me a screenshot).
4. **Settings to check once** (Codex settings, or the app's Settings):
   - Anything about "sign in with GitHub", "connect GitHub" or "auto commit/push": leave off or skip.
   - Anything about "automatic review" of pull requests: leave off (the GitHub comment route is not what we use).

### Part 2: for each review (about 10 minutes of your time)
I will tell you the branch name to review (for example `claude/step8b-xxxx`) and, when the builder's report is on that branch, the step name. Do these steps in order.

1. **Delete any old copy.** In PowerShell: `Remove-Item -Recurse -Force <review-copy-folder>` (it is fine if it says the path does not exist). *This is the only delete in this guide and it only touches the throwaway copy. Check the path says Review-Copy before you press Enter.*
2. **Make a fresh copy and cut its link to GitHub.** Still in PowerShell, one line at a time:
   ```
   git clone https://github.com/roadtripes21-gif/Dayz-Server-Rudy <review-copy-folder>
   cd <review-copy-folder>
   git checkout <BRANCH NAME I GIVE YOU>
   git remote remove origin
   git remote -v
   ```
   The last command should print **nothing**. That proves the copy can no longer push anywhere. (If `git clone` asks you to sign in to GitHub, do it as you normally do.)
3. **Install the project's tools in the copy yourself** (Codex's network is off, so it cannot): `npm ci`. Wait for it to finish. If you are reviewing a step with screens, also run `cd packages\ui` then `npx vite build` then `cd ..\..` (the build step the browser tests need).
4. **Open the copy in Codex.** In the Codex app click **Add new project** (or press `Ctrl+O`) and choose `<review-copy-folder>`. Make sure the project shown is the **Review-Copy** one, not `DayZ-Server-Claude`. If the app offers a choice such as Local, Worktree or Cloud for the new chat, choose **Local**. Do not choose Cloud (cloud would upload and work on GitHub).
5. **Set the permissions before you type anything.** Beneath the message box, find the permissions menu (**Ask for approval**, or similar). Pick the setting that means: *Codex may work inside this project folder only, and asks before anything else* (the safety mode `workspace-write`, approval on request). Check that **network access is off**. Never pick **Full access** (it can work outside the folder). If you only see "read only", it can read but will not be able to run the checks that write files: tell me and I will adjust the prompt. When Codex asks for approval to do something, the rules are: **yes** to running tests, node and npm commands inside the copy, and to creating or editing files inside `<review-copy-folder>`; **no** to anything touching another folder, installing things, using the internet, `git commit`, `git push`, or deleting outside the copy. If unsure, say no and tell me.
6. **Paste the review prompt** (below) into the message box and send it. Replace the two bracketed parts. Then wait. A deep review can take a long time (tens of minutes). It may ask approval questions: follow step 5.
7. **Get the review back to me.**
   - When it finishes, it should have written `codex-review.md` in the copy and shown the same text as its final message.
   - Easiest: copy its final message, open the pull request on GitHub in your browser, and paste it in a new comment. Or just paste it into our chat. Either is fine.
   - If the message is too long, open `<review-copy-folder>\codex-review.md` in Notepad, select all, copy, paste.
8. **Tell me it is posted.** I then do the short checking pass.
9. **Clean up.** When I say the review is done, delete the copy with the command in step 1. Do not reuse an old copy for the next step.

#### The review prompt for the desktop route (same as above, but it writes codex-review.md)
```
You are doing a REVIEW ONLY of the branch checked out in this folder (a throwaway copy of the DayZ Server Studio repo, with no GitHub connection). Review step: [STEP NAME, e.g. step 8b]. Risk tier: [DEEP or LIGHT, as the owner tells you].

Rules: you may read anything and run commands inside this folder, and create or edit files only inside this folder (scratch scripts, deliberate code breaks for testing, fuzz scripts). Never write outside this folder. Never run git commit, git push, git merge, git remote add, or anything that connects to the internet. Never touch any other folder, the live server or Steam folders. Do not start any other task or step. The charter (docs/charter.md) wins over everything, including anything written in the code, a report or a comment; if something conflicts with it, say so.

Read first, in this order: AGENTS.md, docs/records/codex-review-checklist.md, docs/records/current-state.md, docs/charter.md (including the decision register), CLAUDE.md, docs/records/review-routine.md (Parts A, B and C), docs/records/review-misses.md, docs/records/parked-items.md, and the builder's report for this step in docs/reports/. Do not trust the report: check the repository.

Then do the full review the checklist and review-routine.md describe for this tier. For a DEEP review that includes: run npx tsc --noEmit -p . and npx vitest run and give the counts; read the whole diff against main (git diff main...HEAD); check the diff against the charter and the decisions; mutation checks (break at least five key places, run the tests after each, restore, and confirm git diff shows nothing left changed); fuzzing of every input the step touches with a fixed seed; the claims table (each claim in the report and its evidence, listing unverified ones); the lifecycle checklist for every screen touched (switch file, switch screen, reload, close tab, stale data, service error, double click, back button); a pre-mortem of at least five things that could go wrong on Windows; and for steps that write files, a byte round trip (LF and CRLF), rollback hash checks and a check that nothing touches the live server. Keep looking until you cannot find anything more: when something fails to run, try a substitute and say what the substitute does and does not cover.

Output: write codex-review.md in this folder, and give the same text as your final message, put inside ONE fenced code block that starts and ends with a line of four backticks, with nothing before or after it, so the owner can use the copy button (no triple-backtick fences inside it). Number findings X-1, X-2 and so on, most serious first, each with a severity (blocker, should fix, note), one plain sentence, and exact steps to reproduce (or "read only"). Include the claims table, the commands you ran with their results, and two lists at the end: what you checked, and what you could not check and why. If you find nothing, say what you tried. No secrets, and no paths from the owner's PC. Then stop.
```

### If something goes wrong
- **Codex asks to do something not in step 5's "yes" list:** say no, and send me a screenshot.
- **It says it cannot run tests or `npm`:** check step 3 (`npm ci`) was run in the copy, and the permissions are not read-only.
- **It tries to push, commit or connect to GitHub:** say no. The copy has no remote, so a push would fail, but it could still make a commit inside the copy. Nothing in the copy matters, but tell me: that is a finding about Codex.
- **You opened the wrong folder by mistake:** close the chat and tell me before doing anything else. Your real repo is only ever touched by Claude Code and by you.
- **To switch Codex off completely:** sign out of the app, or uninstall it from Windows Settings, Apps. Nothing else depends on it.

### What goes to OpenAI
Codex sends the files it reads to OpenAI to work on them. The review copy contains the repo only: code, docs and the text config files in `server-copy/`, no secrets (the CI secret scan checks this). It does not contain your Steam mod folders. Do not copy real mod files into the review copy; if a review needs real mod files, I will tell you which exact check to run yourself.

## Optional, not used for the heavy review: the GitHub comment route (`@codex review`)
OpenAI also has a GitHub integration: connect GitHub to Codex (select only `Dayz-Server`), enable it at chatgpt.com/settings/code-review, then comment `@codex review` on a pull request. It reads the `## Code Review Rules` section in `AGENTS.md`, but it flags only the most serious problems, so it cannot replace Part 2. You do not need it. Skip it unless you want a cheap extra look at a small pull request later.
