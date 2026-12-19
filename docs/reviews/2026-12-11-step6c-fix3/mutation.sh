#!/bin/bash
# Run from the repo root: bash docs/reviews/2026-12-11-step6c-fix3/mutation.sh
# Each run changes one source line, runs the core and service tests, then restores the file (also on Ctrl-C).
# KILLED = failed tests shown. "SED DID NOT CHANGE" means the pattern needs updating.
cur=""; bak=$(mktemp)
restore(){ [ -n "$cur" ] && cp "$bak" "$cur" && cur=""; }
trap restore EXIT INT TERM
run(){
  cur="$2"; cp "$2" "$bak"; sed -i "$3" "$2"
  if cmp -s "$2" "$bak"; then echo "$1: SED DID NOT CHANGE"; else
    echo "$1: $(npx vitest run packages/core packages/service 2>&1 | grep -aE 'Tests ')"; fi
  restore
}
SC=packages/service/src/facts/scan.ts
run F045-contains-doubles-separator $SC "s/return r !== '' \&\& r !== '..' \&\& !r.startsWith('..' + p.sep) \&\& !p.isAbsolute(r);/return p.relative(parent, child).length > 0 \&\& child.startsWith(parent + p.sep);/"
run F045-no-root-refusal $SC "s/if (!why \&\& parse(rp).root === rp) why =/if (false) why =/"
run F045-no-ancestor-check $SC "s/if (rp === realRoot || contains(rp, realRoot)) why =/if (rp === realRoot) why =/"
run F045-no-self-check $SC "s/if (rp === realRoot || contains(rp, realRoot)) why =/if (contains(rp, realRoot)) why =/"
run F045-no-walk-cap $SC "s/if (out.max !== undefined \&\& ++out.visited! > out.max) { out.capped = true; return; }//"
run F045-cap-ignored $SC "s/if (files.capped) {/if (false) {/"
run F046-double-listing $SC "s/      const subMods = dirs.filter((n) => n.toLowerCase() !== 'addons'/      for (const n of linkNames) links.push({ name: \`\${basename(root)}\/\${n}\`, reason: INSIDE });\n      const subMods = dirs.filter((n) => n.toLowerCase() !== 'addons'/"
run F047-map-per-root $SC "s/^    let realRoot = root;/    readReal.clear(); let realRoot = root;/"
run F047-plain-dirs-unchecked $SC "s/const dir = join(root, n); const rp = real(dir); const why = rp ? taken(rp) : undefined;\$/const dir = join(root, n); const rp = real(dir); const why = undefined as string | undefined;/"
run F047-direct-root-unchecked $SC "s/const own = taken(realRoot);/const own = undefined as string | undefined;/"
run F047-links-unchecked $SC "s/          else why = taken(rp);/          else why = undefined;/"
