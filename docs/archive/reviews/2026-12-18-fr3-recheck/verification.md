# Verification of the Codex FR3 re-check (18 Dec 2026)

Every finding with a code or test cause was written as a test first. Eight of the first fifteen new tests failed on `aca755b` as Codex described (X-28, X-29, X-30, X-31, X-32, X-33, X-34, X-35); the rest were guards that passed. The printed recovery commands are now replayed in the tests and the staged and working bytes read afterwards.

| Finding | Fix | Guard (mutation) |
|---|---|---|
| X-28 | ownership of each index entry is worked out whether or not HEAD moved back; HEAD only decides whether anything is reset | caught (3 tests) |
| X-29 | kept working files no longer hide their index entry; the index reset command covers them (it touches the index only) | caught (2 mutations) |
| X-30 | the commit that added the record must hold every listed file with the recorded after-bytes | caught |
| X-31 | the clean of an introduced file comes after the index reset in the printed commands | caught |
| X-32 | only CRLF to LF is tolerated | caught |
| X-33 | the "no file was changed" sentence is added by the caller only after the clean-up is verified | caught (2 mutations) |
| X-34 | the working file of an owner-staged path is read directly against the starting commit | caught |
| X-35 | file modes are compared (rollback only; apply does not know the mode a write leaves) | caught |
| X-36 | real combined-failure tests (index lock, failing removal through a mocked `rm`, token metadata with HEAD unmoved, command replay) | by construction |
| X-37 | HEAD read once inside the plan; ledger reading asks for that commit | caught |
| X-38 | FR3 report and verification corrected | n/a |

Stall rule (D-032 point 3): X-20 was raised in the FR review round (X-8), the FR3 review (X-20) and again here (X-30). Each was a different hole in the same repair; this round made it check the batch's own commit. It must not come back again without a design rethink. Checks: tsc clean; `npx vitest run` 2917 passed, 2 skipped (2919, 101 files); `npm run clickthrough` 66 passed.
