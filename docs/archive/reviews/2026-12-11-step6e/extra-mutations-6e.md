# Extra mutations on `packages/core/src/facts.ts` (reviewer's own, not the builder's 18)
Each was applied, the core and facts tests run (1,304 tests), then the file restored (`git diff` empty).
| # | Break | Result |
|---|---|---|
| X1 | merge cost cap set to 1 | caught (30 failed; shows the cap is used, but see X2) |
| X2 | merge cost cap check removed | **NOT caught** (all pass): the cost cap has no test of its own (F-100) |
| X3 | a class naming itself as parent is not ignored | caught (1) |
| X4 | an append is never lost to a later outright set | caught (1) |
| X5 | equal values count as a conflict | caught (4) |
| X6 | definition order tie broken by read order | caught (1) |
| X7 | a conflict in a base class hidden from its children | caught (14) |
| X8 | section name compared with case | caught (20) |
