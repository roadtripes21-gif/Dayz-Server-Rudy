# FR6 prototype results (18 Dec 2026)

The prototype (`lib.mjs`, `run.mjs` in this folder; plain Node and Git in throw-away repos, nothing of the real project) tested Studio saving through a private Git index (GIT_INDEX_FILE) and then bringing the owner's own index in line only after a verified success.

43 checks, all passed. They cover: a normal save with the owner's other staged and unstaged work; the owner's different staged copy of a managed path (stays staged, not committed); a file staged at the ancestor of a deleted child (X-51); a failure injected at each step (read-tree, add, write-tree, commit-tree, update-ref): the owner's `.git/index` is byte for byte identical, HEAD unchanged, no temporary file left; a run that stops after the commit and before the index update, finished by a second idempotent pass; a branch that moved (compare-and-swap refuses); a missing or emptied owner's index (never created or filled in); the owner's index lock held (update fails safely, retry works); an executable bit; an ignored path (clean refusal); commit hooks never run; the reflog records the save.

Not provable here: Windows (path forms, locks, antivirus). The Windows premortem reading is in the FR6 report.
