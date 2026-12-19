#!/bin/bash
# Run from the repo root: bash docs/reviews/2026-12-11-step6c-fix4/mutation.sh
# Each run changes one source line, runs the service and core tests, then restores the file. KILLED = failed tests shown.
cur=""; bak=$(mktemp)
restore(){ [ -n "$cur" ] && cp "$bak" "$cur" && cur=""; }
trap restore EXIT INT TERM
run(){
  cur="$2"; cp "$2" "$bak"; sed -i "$3" "$2"
  if cmp -s "$2" "$bak"; then echo "$1: SED DID NOT CHANGE"; else
    echo "$1: $(npx vitest run packages/core packages/service 2>&1 | grep -aE 'Tests ' || echo 'NO RESULT LINE')"; fi
  restore
}
SC=packages/service/src/facts/scan.ts
# the four breaks of F-054 (from the fix3 review)
run X1-no-part-of $SC "s/if (contains(q, rp)) return { text: \`already read as part of \${name}\` }; //"
run X2-no-contains-own $SC "s/if (contains(rp, q)) return { text: \`contains \${name}, which is read on its own\`, group: true };//"
run X3-cap-ge $SC "s/++out.visited! > out.max/++out.visited! >= out.max/"
run X4-depth-2 $SC "s/const MAX_DEPTH = 12;/const MAX_DEPTH = 2;/"
# F-050
run F050-server-links-ignored $SC "s/if (dirs.some((n) => n.toLowerCase() === 'addons')) for (const n of linkNames)/if (false) for (const n of linkNames)/"
run F050-server-links-always-mods $SC "s/if (!why \&\& serverFolder \&\& !looksLikeMod(rp)) return 'inside';//"
run F050-link-still-walked $SC "s/mine.push(e); skip.add(n.toLowerCase());/mine.push(e);/"
run F050-no-loop-check $SC "s/if (!why \&\& (rp === realRoot || contains(rp, realRoot))) why =/if (false) why =/"
# F-051
run F051-group-refused $SC "s/if (t?.group) {/if (false) {/"
run F051-kids-unchecked $SC "s/const krp = real(kdir); const kt = krp ? taken(krp) : undefined;/const krp = real(kdir); const kt = undefined as ReturnType<typeof taken>;/"
run F051-no-notice $SC "s/notices.push(\`\${n} holds mods that were already read/notices.push(\`\`); void (\`\${n} holds mods that were already read/"
# F-052
run F052-unreadable-silent $SC "s/out.problems.push({ rel, reason: \`This folder could not be read/void ({ rel, reason: \`This folder could not be read/"
run F052-depth-silent $SC "s/if (depth > MAX_DEPTH) { out.problems.push(/if (depth > MAX_DEPTH) { void (/"
run F052-problems-not-recorded $SC "s/const mine: SourceRow\[\] = files.problems.map/const mine: SourceRow[] = [].concat(files.problems as never).filter(() => false).map/"
