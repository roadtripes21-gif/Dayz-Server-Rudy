# Owner decision of 25 December 2026: small buttons (D-050)

Written by Claude from the owner's own words in the project. If the owner meant something different, this record is wrong and must be corrected. The rule itself is GR-010 in `docs/charter.md`. The owner's other answers of that day are in `decisions-2026-12-24.md` and in the records of milestone 2.

## What was asked and answered
The AI settings screen of milestone 2 had buttons and links that were not in its approved picture, such as Stop, Check, Cancel and Try again. Each one needed the owner's yes, because GR-010 said that adding a control is never a small detail.

**23:31 UTC**, the owner, in the project chat:

> AI settings screen all approved. This will be a rule change buttons like that I think should be auto approved, am I wrong with that don’t just agree?

**23:31 UTC**, the answer: "You're mostly right, and I'd change the rule, but not for every button.
- **No need to ask:** Cancel, Try again, Check, Stop, help links and "show me more", on a screen you've already approved. You'd get a picture afterwards and could have any of them changed back.
- **Still ask:** anything that saves, deletes, restores or exports, spends money, sends something out, or removes, moves or changes something you approved. New screens too."

It added that "Bring it back", on the same screen, "would still have been asked, because it can restart a run that costs money". The question put was: "**That rule:** shall I change it as above?"

**23:50 UTC**, the owner: "1. Agree with button approval."

**Claude's reading, not the owner's words:** the two lists can overlap, for example a "Try again" that saves, or a "Check" that sends something out, as the one on the AI settings screen does with the key. The owner is then asked, and also when it is not clear which list a button is on. Point 3 of D-050 says so. A screen counts as already approved once the owner has approved its picture, as with the AI settings screen.

**23:55 UTC**, Claude showed the owner the new rule in plain words: the two lists; that a button on the second list is asked about "whatever it's called"; and "If it isn't clear, you're asked too." It also corrected the first answer: "a Check button like the one on AI settings would still be asked about, because it sends your key to Anthropic to test it." The question put was: "**Can this go into the main version once its checks are green?**"

**26 December, 00:03 UTC**, the owner: "Yes you can merge"

## Formal amendment record (charter, "Mandatory application", section 8)

### AM-04: GR-010, Independent design changes

| Detail | |
|---|---|
| Current wording | "No independent design changes are permitted. Changes to the approved user-facing design require explicit owner approval. The one exception is a small detail within the approved look: spacing, alignment, size, or a small change of wording that keeps the meaning. The builder may settle it and must show the owner a picture afterwards, and the owner can have it changed back. Adding, removing, renaming or moving a control, or changing what something does or means, is never a small detail. Any other difference may be built first and shown in a picture, but it is never merged without the owner's yes." |
| New wording | "No independent design changes are permitted. Changes to the approved user-facing design require explicit owner approval. The one exception is a small detail within the approved look: spacing, alignment, size, or a small change of wording that keeps the meaning. The builder may settle it and must show the owner a picture afterwards, and the owner can have it changed back. On a screen the owner has already approved, adding one of these is a small detail too: a Cancel, Try again, Check or Stop button, a help link, or a "show me more". It is not a small detail if it saves, deletes, restores or exports anything, spends money, sends something out, or removes, moves or changes something the owner approved. Then it needs the owner's yes, whatever it is called. Adding any other control, removing, renaming or moving a control, or changing what something does or means, is never a small detail. Any other difference may be built first and shown in a picture, but it is never merged without the owner's yes." |
| Reason | Harmless buttons each needed an answer from the owner. On 25 December the owner had to approve a whole list of small additions to one screen |
| Alternatives | Keep asking about every button, or stop asking about any button. The second would let through buttons that save, delete or spend money |
| Impact | Fewer questions. A screen may have one of these buttons before the owner has seen it, and the picture afterwards shows it. No effect on requirements, data or security: anything that saves, deletes, restores, exports, spends money or sends something out still needs a yes |
| Scope and duration | Permanent, until the owner changes it |
| Owner decision | Approved (D-050), on the two lists above. The exact wording is Claude's; the owner was shown it in plain words before the merge |
| Approval evidence | The messages of 25 Dec 2026, 23:50 UTC, and 26 Dec 2026, 00:03 UTC, above |
| Effective date | The day the pull request that adds it is merged, on the owner's typed yes |
| Charter version | 1.1 amendments (6) |
