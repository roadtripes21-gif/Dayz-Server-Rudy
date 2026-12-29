# Owner decisions of 24 December 2026: how the project is run (D-042 to D-049)

Written by Claude from the owner's own words in the project. If the owner meant something different, this record is wrong and must be corrected. The rules themselves are in `docs/charter.md`.

## What was asked and answered
On 23 December the owner approved changes 12 to 18 in principle (`decisions-2026-12-23.md`), on the condition that the exact wording was shown first. That wording was shown on one page on 23 and 24 December, with its changes marked.

**06:09 UTC**, on that wording: quoted in full in `decisions-2026-12-23.md`. It led to "there is no live server until the owner says there is one" (D-043, point 7) and to harder tests on copies (D-047, point 4).

**06:13 UTC**, the answer to "is there anything that is conflicting?": one real conflict. GR-009 made every approved picture binding, so it would have forbidden the small details of change 16.

**06:29 UTC**, the owner, in full:

> Conflicts, thank you for checking I thought there might have been. Final on this are there any charter rules/golden rules that are currently in place that either you believe are no longer necessary and/or during this project I have clearly told you to break multiple times?
> 14. Make it 5 if it happens along side the 17 minute check anyway
> 17. That's fine we can set that up.
>
> Once we have agreed the above you can merge

**06:35 UTC**, the answer: seven rules, listed one by one, with the exact wording as change 19 on the same page. The question put was: "Do you agree to change 19 and the wording for 12 to 18? If you do, I'll merge changes 5 to 10 once its checks pass. I'll then build 12 to 19 as a second pull request and ask you before merging that one."

**09:07 UTC**, the owner, in full:

> D14 just make it doesn't rule out the Claude review. Codex only does that daily review. This is also 5 above.
> Otherwise I agree with everything above

So pull request 16 (changes 5 to 10) was merged, and point 2 of D-049 now says that the fresh Claude review stays. **That was not a yes to merging the pull request that adds D-042 to D-049**; the yes came at 11:51 UTC, below.

That sentence of D-049 was written after the owner's message, to carry it out, so the owner is shown it when asked for the merge yes.

**09:20 UTC**, in the thread on automations, the owner answered three numbered questions: "1. Yes agreed 2. Yes 3. Agree". The questions were:
1. "**Keep the reviewers' random tests** in the permanent test suite, instead of throwing them away each time?" Built after pull request 17: see 18:23 UTC below.
2. "**Add the two sentences above** to 15?" They are in `review-guide.md` now: "The reviewer works in its own throwaway copy of the exact version under review." and "This guide is the least a review covers: look for anything else that could hurt the owner, and report it."
3. "**Make one set-up command** that installs everything, copies in the private test files and hides them from Git, so they can't end up in the public repo by accident?" Built after pull request 17: see 18:23 UTC below.

**10:19 UTC**, Claude asked for two things: a typed yes or no to merging pull request 17, and to make "Browser tests (Chromium)" a required check. The question named three things to know first: the sentence of D-049 above, the short extra Codex run that goes, and the list of files that need a yes, which is wider than the wording page showed (both explained below). It also said that Claude would still wait for that day's Codex result and for GitHub's last Windows check.

**11:51 UTC**, the owner, in full:

> Yes happy with all and approved. Merges can happen and I has added that browsers test to GitHub

GitHub shows the check as required since 11:50 UTC. So D-044 starts when pull request 17 is merged.

**15:04 UTC**, on how Codex lays out a long review. That day's review came back as one block, too long for the owner to copy. An earlier version of pull request 17 had asked for one block and said that the owner wanted it, which was wrong. Asked about it, the owner answered:

> Oh yes that wasn’t a new rule that was just what I had been given by codex. The old way of laying it out worked well so let’s go back to that please

The old way is the length rule of 17 December: numbered parts under about 12,000 characters, each in its own code block, with nothing shortened or dropped. After the owner's yes of 11:51 UTC it was put back in the prompt form, and written into the three pages that had asked for one block since before pull request 17 (`AGENTS.md`, step 7 of `codex-review.md`, and the Codex set-up guide).

**15:42 UTC**, the owner pasted that day's Codex review. It covered pull request 16, already merged, and found six things in it (F-287 to F-292). All six were put right in pull request 17, after the owner's yes of 11:51 UTC, so the owner is asked again before it merges. Two of them change something that the owner had agreed or that decides whether work passes:
- **GitHub's test jobs show less** (F-287). Their log is public and the tests read private files. The log now gives counts, places and kinds of error, and no messages.
- **The notes at D-032 and D-035 on the review rounds** (F-288) now point to point 2 of D-041 instead of saying "3 rounds, not 6". D-041 itself is not changed.

**17:47 UTC**, asked again whether pull request 17 could merge with those changes in it, the owner answered: "Yes all approved". It was merged as 4f7bd1b.

**18:23 UTC**, the owner answered "Yes all approved" to the "Done means" list for the two things agreed at 09:20 UTC: the random tests and the set-up command. The list is in the description of their pull request. It names one known fault that the Proposals test may meet until it is fixed: a typed number is lost when the proposal is changed somewhere else (Codex X-4 of 24 December). That is never recorded as right behaviour. The yes was to building this, not to merging it.

**21:30 UTC**, asked whether that pull request (18) could merge without asking again, once all its checks are green and a fresh review has nothing serious open, the owner answered: "Yes assuming that PR18 can merge when it is complete". The question named the fixes of that day's Codex findings as well: "Can PR 18 and the Codex fixes merge without asking you again? I recommend yes, as long as each one has all its checks green and a fresh review with nothing serious open. If a fix would change something you've agreed, I'd still ask."

**22:08 UTC**, a new list, "Needs you (I recommend yes to 1 to 5)", asked again and more exactly. The second and third: "**Codex fixes:** can they merge without asking you again, if every check is green and the review finds nothing serious?" and "**Traders failure and getting-stuck fixes:** can these merge on the same terms?" The answer is the next one.

**25 December, 04:59 UTC**, the owner: "I am happy and authorise all fixes/work to be completed before we move to milestone 2. If I have missed a question that needs my direct answer bring it forward. If you have made a recommendation it is approved." That answers the list of 22:08 UTC: the fixes of the Codex findings, of the failed Traders save of 14 December (F-163) and of Studio getting stuck may each merge without another yes, when every check is green and a fresh review has nothing serious open. Two more questions about pull request 18 were open then, each with "yes" recommended:
- May it merge although the Proposals test found three more faults in today's screen (F-293, F-294 and F-296) besides X-4, and although it changes rule files and skills that the list of 18:23 UTC did not name? The faults are marked as faults and are fixed next, in Studio.
- May one older Export test take 4 minutes instead of 1 (F-295)? What it checks stays the same.

**25 December, 05:03 UTC**, the owner answered four numbered questions, each with a recommendation:

> 1-3 all agreed
> 4. I still need to read the plan. Once I have I’ll come back with its approval or changes
>
> You have until 8am to use as much usage and power as you like to get these fixes and test complete.

What he agreed:
1. When a proposal changes in another window while he is typing a number in it, Studio keeps his number, shows what changed, and makes him look again before approving (Codex X-4). An older test expected the number to be dropped; it changes with this.
2. When a proposal is rejected in another window while he is typing in it, Studio says that it was rejected and shows the number that was not saved (F-294).
3. That day's Codex review waits until the fixes are merged.

The fourth question was about the plan for milestone 2. He answered it at 12:05 UTC, below.

**25 December, 05:12 UTC**, on effort and helpers, the owner:

> If max is slower don’t use it unless it going to catch more/fix more and get milestone 1 across the line today.
> If ultracode doesn’t work but what you said does you have my authority until 8am to use as many helpers as you like.

So until 8am that day more than three helpers may work at once: a one-off exception to D-048. **Claude's reading, not the owner's words:** this also covers helpers that change files, each in its own copy and no two in the same file, with one Claude putting the pieces together and running every check on the result. Three helpers built the screen fixes of that morning like this.

**25 December, 07:21 UTC**, the owner: "Yes". That answers Claude's message of 07:18 UTC in the same thread: "Please look at 8 pictures and type "yes" if these small screen changes may stay." The eight are DV-112 to DV-115, DV-117 to DV-119, and what is seen after Studio was stopped during a save or a restore, or when another program holds a file, which comes with the pull request for F-163.

**25 December, 07:26 UTC**, the owner, in the project chat: "Yes happy". That answers the coordinator's message of 07:22 UTC: "Four small lines of text were left off the list you just approved. None of them adds or changes a button, and I recommend yes to all four [...] Are you happy with all four?" The four are DV-116, DV-120, DV-123 and the lines about lock files in DV-121.

**25 December, 09:11 UTC**, the owner, in the project chat: "Yes to both 1 & 2". That answers the coordinator's message of 07:52 UTC, which recommended yes to both: "1. Two small behaviours: can both stay as they are? If Windows is holding a file, Studio doesn't try again by itself. If a save fails and is undone, it's left out of History. 2. Test times in Claude's main instructions: can I correct them to about 3 minutes on GitHub's Linux, 9 to 15 in a project thread and over 20 on GitHub's Windows? It's a rule file, so it needs your typed yes."

**25 December, 09:12 UTC**, the owner, in the project chat: "Yes that's fine". That answers the coordinator's message of 09:11 UTC: "Restore: can Studio open your restored files once more, so Windows puts them safely on the disk before it says 'done'? This doesn't change what's in them. [...] It adds one place to the list of where Studio may open your files for writing, so it needs your typed yes. I recommend yes." It is `onDisk` in `packages/service/src/batch/rollback.ts` (F-326).

**25 December, 12:05 UTC**, the owner, in the project chat: "Yes I authorise milestone 2 as set out in the plan with the changes above." That answers the coordinator's message of 09:53 UTC, which asked for it in those words and said what it covers: "It covers all seven goals in the separate copy, with milestone 1 still not accepted. Pieces can merge into that copy without asking you, but nothing goes into the main version until you give a separate yes." The separate copy is the branch `milestone-2`. The plan also leaves out any real AI call, which needs its own typed yes. The changes, his other answers and the plan belong to that branch's records, not to this page.

**25 December, 13:35 UTC**, the owner, in the project chat: "Yes that's fine". That answers the coordinator's message of 13:25 UTC: "Can GitHub's full Windows test run have up to 60 minutes instead of 40? The new save and restore tests made it longer, so it now needs 30 to 40 minutes. An earlier run was cut off at the limit, with no test failing. No test is removed or made easier. I recommend yes." It is `LIMIT` in `scripts/github-tests.mjs` and the time limit of the test job in `.github/workflows/ci.yml`, which is 5 minutes longer, as before.

| Change | Decision |
|---|---|
| 12 Less paperwork | D-042 |
| 13 Bigger goals, smaller pull requests | D-043 |
| 14 Ordinary work merges without a yes, after five clean browser runs | D-044 |
| 15 A two-page review guide | D-045 |
| 16 Small screen details | D-046 |
| 17 Windows checks by Claude | D-047 |
| 18 Read-only helpers | D-048 |
| 19 Rules that no longer fit | D-049 |

## Why change 19: what the owner had said before
Claude compared all 104 Golden Rules and D-001 to D-041 with the owner's messages in the main project chat from 8 to 23 December. For replies inside other threads only the saved notes were read.

| Rule | What had happened |
|---|---|
| A screen difference needs a yes before it is built (GR-010, section 4) | All 42 in milestone 1 were built first and approved on 22 and 23 December. The Mods screen went ahead without a picture: "You can build the screen, you seem to have the design philosophy correct now." |
| Freak-timing findings come to the owner one by one (D-033, D-034) | The risk was accepted on 10, 16, 17, 18 and 19 December |
| No high autonomy (section 2) | The owner asked for more to run by itself on 17, 18, 20 and 22 December |
| Work waits for a PC check (a habit) | The owner asked to carry on without it on 10, 11, 14, 16 and 19 December |
| All AI work through Claude, not Codex (D-014) | Codex has reviewed since 13 December, through D-028, D-029 and D-035 |
| Snapshots kept for 30 days (GR-098, D-008) | Git keeps every one; approved on 9 December (DV-003) |
| The v0.8 pictures are binding | The v0.9 look was merged on 20 December, and newer pictures were approved since |

**A rule left out of the new build page: the owner was asked about it with the merge, and approved it at 11:51 UTC.** The old page said that a blocker found by Codex gets a short extra Codex run before the next block. The owner agreed to that on 20 December. (Claude: "The only short Codex runs are re-checks of its own fixes. I'm making the rule say that in so many words." The owner, 23:33 UTC: "If that is correct you can merge".) A day later, 21 December, 22:48 UTC, during the third Codex run on pull request 9, the owner asked: "I thought we had switched to daily codex reviews?" Claude recommended no more Codex that night, with the fixes going into the next daily run, and the owner answered at 23:12 UTC: "Yes happy with that". That answer was about one case. Since then every fix has waited for the next daily run, as D-035, point 2, says. The new page makes that the rule. The wording page the owner agreed on 24 December did not mention it, so the merge question did. The line that the owner is told when Codex finds a blocker the Claude review missed stays.

**The list of files that need a yes is a little wider than the start named in D-044.** It covers all of the service's code, not only the parts for batches, setup and export, so that code moved to a new file cannot drop off it. It also covers the approved pictures, the starting point of the project, and the tiers and prices approach the owner agreed.

The rules on writing and restoring server files (GR-096 to GR-100) and on clear approval (GR-003, GR-007) stay as strict as they were. About 20 Golden Rules repeat another one; merging them waits for the fresh review after milestone 1. (On 27 December, 23:24 UTC, the owner said that he does not want to loosen anything, so none are merged.)

## Formal amendment records (charter, "Mandatory application", section 8)

### AM-01: GR-009, Approved design fidelity

| Detail | |
|---|---|
| Current wording | "Approved designs must be implemented faithfully. Approved reference images, annotations and detailed design specifications are binding implementation requirements." |
| New wording | "Approved designs must be implemented faithfully. Approved reference images, annotations and detailed design specifications are binding implementation requirements. A small detail settled under GR-010, or a difference the owner has approved, does not break this rule." |
| Reason | An approved picture is binding down to its spacing, so GR-009 on its own would forbid what GR-010 now allows |
| Alternatives | Leave both rules as they are, and keep asking about every detail |
| Impact | None beyond the change to GR-010. Approved pictures stay binding for everything else. No effect on requirements, data or security |
| Scope and duration | Permanent, until the owner changes it |
| Owner decision | Approved (D-046) |
| Approval evidence | The message of 24 Dec 2026, 09:07 UTC, above |
| Effective date | The day the pull request that adds it is merged, on the owner's typed yes |
| Charter version | 1.1 amendments (5) |

### AM-02: GR-010, Independent design changes

| Detail | |
|---|---|
| Current wording | "No independent design changes are permitted. Changes to the approved user-facing design require explicit owner approval." |
| New wording | "No independent design changes are permitted. Changes to the approved user-facing design require explicit owner approval. The one exception is a small detail within the approved look: spacing, alignment, size, or a small change of wording that keeps the meaning. The builder may settle it and must show the owner a picture afterwards, and the owner can have it changed back. Adding, removing, renaming or moving a control, or changing what something does or means, is never a small detail. Any other difference may be built first and shown in a picture, but it is never merged without the owner's yes." |
| Reason | The design register has more than 100 entries. Many are small details, and each one needs an answer from the owner. All 42 differences in milestone 1 were built first and approved afterwards |
| Alternatives | Keep asking about each one before it is built, or ask about them in batches |
| Impact | Fewer questions. A detail may look different from what the owner expected until the picture is shown. No effect on requirements, data or security |
| Scope and duration | Permanent, until the owner changes it |
| Owner decision | Approved (D-046) |
| Approval evidence | The message of 24 Dec 2026, 09:07 UTC, above |
| Effective date | The day the pull request that adds it is merged, on the owner's typed yes |
| Charter version | 1.1 amendments (5) |

### AM-03: GR-098, Snapshots around every change

| Detail | |
|---|---|
| Current wording | "Studio must take a verified snapshot of the affected files before and after each approved batch of changes. A snapshot is never the only copy of a file, and restoring from it must be verified. The retention period is set by the owner (initially 30 days). Studio must never delete the only remaining copy of an original source file." |
| New wording | "Studio must take a verified snapshot of the affected files before and after each approved batch of changes. A snapshot is never the only copy of a file, and restoring from it must be verified. Snapshots are kept for good. Studio must never delete the only remaining copy of an original source file." |
| Reason | Git history is the backup and nothing in it expires. The old sentence would allow snapshots to be deleted after 30 days |
| Alternatives | Leave it, with a rule that says less than Studio does |
| Impact | None on what Studio does today. It protects the owner's history better |
| Scope and duration | Permanent, until the owner changes it |
| Owner decision | Approved (D-049) |
| Approval evidence | The message of 24 Dec 2026, 09:07 UTC, above |
| Effective date | The day the pull request that adds it is merged, on the owner's typed yes |
| Charter version | 1.1 amendments (5) |
