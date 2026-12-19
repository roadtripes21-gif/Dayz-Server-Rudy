#!/bin/bash
# Run on the 6c-fix3 build branch from the repo root. Four more breaks than the build's own script; each was run on 11 Dec 2026 and ALL FOUR PASSED every test (nothing caught them).
SC=packages/service/src/facts/scan.ts; cp $SC /tmp/scan.orig
trap 'cp /tmp/scan.orig $SC' EXIT INT TERM
m(){ cp /tmp/scan.orig $SC; sed -i "$2" $SC; cmp -s $SC /tmp/scan.orig && echo "$1 SED NOCHANGE" || echo "$1: $(npx vitest run packages/service 2>&1 | grep -aE 'Tests ' || echo 'NO RESULT LINE (do not read as a pass)')"; cp /tmp/scan.orig $SC; }
m X1-no-part-of "s/if (contains(q, rp)) return \`already read as part of \${name}\`; //"
m X2-no-contains-own "s/if (contains(rp, q)) return \`contains \${name}, which is read on its own\`;//"
m X3-cap-ge "s/++out.visited! > out.max/++out.visited! >= out.max/"
m X4-depth-2 "s/depth > 12/depth > 2/"
