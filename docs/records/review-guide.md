# Review guide for Claude's reviews (D-045)

The charter wins over this page. A review is there to find what would hurt the owner, not to fill in a form. This guide is the least a review covers: look for anything else that could hurt the owner, and report it.

## What failure means here, worst first

1. The owner's server files are lost, damaged, or changed without approval.
2. Studio says "saved", "verified" or "identical" when it is not true.
3. A wrong price, amount or item is written, or the number on the screen is not the number in the file.
4. Something typed but not yet sent is lost.
5. A change cannot be undone, or the owner cannot tell what happened.
6. Something the owner agreed is missing or different.

## How much to check

| The change | The review |
| --- | --- |
| Studio code that writes, deletes, restores or exports files, or says something is saved or verified | Everything on this page, then a second pass that looks only for faults. Keep looking until new checks stop finding anything |
| Any other app code | Everything except "File writing", once |
| Rule files, tests, tools, and any document that fails the quick check | Read all of it, check it against the decisions, and check that no test was weakened |
| Only words: other documents, or words on a screen | The quick check below, instead of "How to review" |

The files in the change decide the row, and for words on a screen the quick check does. If in doubt, use the stricter one.

## The quick check, when only words change

A fresh Claude who did not write the change does it. The app is not run and no code is broken on purpose. One "no" below, for any part of the pull request, and all of it gets the ordinary review of its row.

1. **Only these files changed.** Compare with the branch it merges into (`git diff --name-status`). Allowed are documents, screen files in `packages/ui/src`, tests that quote the changed words, and new pictures. Not allowed is anything that needs the owner's typed yes (`build-block-rule.md`, section 4), a file that is deleted or renamed, or a document in which a rule, a decision, a "Done means" line, a hunt, or steps or commands that someone follows are added, changed or removed.
2. **Only words changed in them.** For screen files and tests, list every change as a pair: old words, new words, and when they are shown. A pair holds only text of the screen, hidden labels included: no code, no name in braces, no condition, no link address, no new or changed number. A pair in a test is the same as the pair on the screen. Then put the old words back in a throwaway copy. `git diff` against the old version must be empty. That proves the list is complete.
3. **Nothing else uses the words.** Search `packages/` for the old and the new words. No code outside the tests may compare, save or send them. Every test about this place on the screen that names the old words, or a part of them, is changed too, above all one that checks they are not there.
4. **On a screen, the words promise nothing.** They do not say what Studio did, did not do, will do or has checked, such as "saved", "identical", "nothing changed" or "can be undone". They do not explain how Studio, the server or the game works. No warning is taken away or made weaker. Words that do any of this get the ordinary review, as words from working code: every case the sentence covers is tested.
5. **They are the agreed words, or true.** On a screen, they match what the owner approved, or are a small change that keeps the meaning (GR-010), and they fit in the picture. In a document, every approval, decision, result or statement about Studio can be found where it says, or in the code.

The review gives the list of pairs and the answer to each point. The automatic checks on GitHub still run and must be green before the merge.

## How to review

The reviewer works in its own throwaway copy of the exact version under review.

1. Read the "Done means" list, the decisions and the approved pictures. Do this before you read what the builder says.
2. Read the whole change. Mark each "Done means" line met, not met or not checked.
3. Use the app on a copy of the real files. Reading the code is not enough.
4. Break the code on purpose in five places that matter. A test must fail each time. Put the code back.
5. Open the pictures. Compare each changed screen with its approved picture and list every difference. If shared styles changed, compare every screen with how it looked before.
6. For a new or changed screen, answer the ten simplicity questions in the charter (Mandatory application, section 5).
7. Check each claim yourself. A claim without evidence is "not checked".
8. When you find a fault, name the kind of fault and look for every other case of it.

**File writing: try to break it.** This is done before the change may merge. Change a real file and compare the bytes, with both kinds of line ending. Restore it and compare again. Feed it damaged and random files. For Export, the percentages and Proposals, also play new random orders with a number of your own (`project-conventions` skill, "Random orders"). Make each step fail halfway, and make the recovery itself fail. Nothing may be left half done without saying so. Then, only on throwaway copies of the real files and of files you make up, look for faults the way Codex does:
- **Awkward files:** an unusual but valid layout, comments and extra details in a line, the same name twice or in other capitals, a name Studio uses itself, a line of another kind.
- **The parts against each other:** what each screen, Proposals, Export and the file itself say about the same thing must agree.
- **Ordinary use after one failure:** let one step fail, carry on working, and restart Studio later.

List in the review what you tried and what happened.

## What has broken before

- **Two edits to the same item,** in either order, and then Undo or Send.
- **Every way out of a screen** with something typed: links, Back, reload, closing the tab, another file.
- **Late answers.** The file changed on disk, or an answer arrived after the owner moved on.
- **Actions still running** when the owner clicks something else, or clicks twice.
- **Odd input:** empty, minus, decimals, letters, pasted text, huge numbers.
- **A limit** that also blocks a value already in the file, or is lower than a real value.
- **Reassuring sentences.** List every case the sentence covers, and test each one.
- **"The same as".** Compare the two things the sentence names, not a copy of one of them.
- **A fix that caused a new fault.** Always review the last fix.
- **Made-up test data.** Try the real files, every line of them.
- **Windows.** Paths, line endings, capital letters, locked files and short folder names.
- **Approvals.** Find the words in which the owner said yes to that exact thing.

The full list is in `review-misses.md`. Add each new miss there.

## Hunts: extra checks for as long as they are needed

When Codex finds a blocker or a "should fix" in Studio, fixing that one case is not enough.

1. **Start.** Claude adds a line to "Hunts in force" in `review-misses.md`, at the latest in the pull request with the fix: the kind of fault, and how Codex found it. One line can cover several findings of the same kind.
2. **Hunt.** One reviewer, normally the reviewer of the first fix, looks for that kind of fault in the whole program, the way Codex found it, on the branch where the fix is made. The review says what was tried and found. What turns up elsewhere goes in `findings-log.md` and gets its own fix, with a test. It does not hold up the first one.
3. **Meanwhile.** Every other review checks the hunts in force too, but only where the change could have that kind of fault.
4. **End.** Claude puts each hunt on the re-check list of the next daily Codex prompt. Claude takes the line out when the fixes are merged into the branch they were made for, the hunt leaves no blocker or "should fix" open, and Codex finds no more of that kind.

The whole program is searched once for each hunt. After that, only new fixes and what they touch are checked again, also when Codex finds one more. D-033, D-034 and the limit of three rounds apply as always. So after two re-checks a narrower version of the same fault is a note and does not keep a hunt open, unless it could silently lose or damage server files, or says "saved" or "verified" when that is not true. That stays a blocker.

## What a finding needs

- The steps that show it, or the words "read only" if you did not run it.
- One plain sentence on what goes wrong for the owner.
- A class. **Blocker:** it does real harm in the owner's normal use, or it is number 1 or 2 above. **Should fix:** wrong, but not dangerous. **Note:** it happens only when another program changes the same file at the same moment, whatever the result (D-033), or it needs two or more unusual things at once and is not number 1 or 2 above (D-034). Say how likely it is and what it would do.

Finding nothing is a good result: say what you tried. Give at most five points on style or naming, as notes. Put each real finding in `findings-log.md`, and never drop or soften one. The builder checks it is real before fixing it, and stops to rethink after three rounds (D-041).

## What to hand back

The verdict first: pass, or fix and check again. Then the findings, most serious first, what you checked, and what you could not check and why. A reviewer changes nothing, approves nothing and merges nothing.
