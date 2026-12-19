#!/bin/bash
# Run from the repo root: bash docs/reviews/2026-12-11-step6c-fix2/mutation.sh
# Covers the step 6c-fix2 findings and the fix review's mut.sh cases (paths and patterns updated for the new code).
# Each run changes one source line, runs the core and service tests, then restores the file (also on Ctrl-C).
cur=""; bak=$(mktemp)
restore(){ [ -n "$cur" ] && cp "$bak" "$cur" && cur=""; }
trap restore EXIT INT TERM
run(){
  cur="$2"; cp "$2" "$bak"; sed -i "$3" "$2"
  if cmp -s "$2" "$bak"; then echo "$1: SED DID NOT CHANGE"; else
    echo "$1: $(npx vitest run packages/core packages/service 2>&1 | grep -aE 'Tests ')"; fi
  restore
}
C=packages/core/src/config.ts; F=packages/core/src/facts.ts; SC=packages/service/src/facts/scan.ts; RU=packages/service/src/facts/run.ts
run X1-no-copy-on-write $C 's/m = { ...old, props: new Map(old.props), children: new Map(old.children) };/m = old;/'
run X1b-owned-always $C 's/if (!ctx.owned.has(old)) {/if (false) {/'
run X8-float-limit-6 $C 's/d <= 9; d++/d <= 6; d++/'
run X9-max-nodes-2bn $C 's/MAX_NODES = 2_000_000/MAX_NODES = 2_000_000_000/'
run F036-no-merge-cap $C 's/if (merged > MAX_MERGE) throw/if (false) throw/'
run F036-merge-cap-huge $C 's/MAX_MERGE = 4_000_000/MAX_MERGE = 4_000_000_000/'
run F017-no-work-cap $C 's/if (++work > MAX_WORK) throw new ConfigError(TOO_BIG); out.push/out.push/'
run F039-itemsize-partial $F "s/if (out.length !== v.length) { bad.add(name); return undefined; }/if (out.length !== v.length) bad.add(name);/"
run F037-no-link-read $SC 's/found.push(why ? {/found.push(true ? {/'
run F037-no-dup-guard $SC 's/else if (plainReal.has(rp)) why =/else if (false) why =/'
run F037-no-loop-guard $SC 's/if (rp === realRoot || realRoot.startsWith(rp + sep)) why =/if (false) why =/'
run F037-no-dangling $SC "s/why = (e as NodeJS.ErrnoException).code === 'ELOOP' ? 'link loops back on itself' : 'link points to nothing';/why = 'x';/"
run F037-inside-links-followed $SC 's/if (st.isSymbolicLink()) out.links.push(r);/if (false) out.links.push(r);/'
run F037-summary-inside $RU 's/if (scan.links.length) {/if (false) {/'
run F037-summary-linked $RU 's/if (scan.linkedMods.total) L.push/if (false) L.push/'
run F038-limit-4gb $SC 's/MAX_CONFIG_BYTES = 64 \* 1024 \* 1024/MAX_CONFIG_BYTES = 4096 * 1024 * 1024/'
run X11-handle-not-closed $SC 's/try { closeSync(fd); } catch { \/\* ignore \*\/ } throw e;/throw e;/'
run X2-pbo-wins-flip $SC 's/fromPbo.has(itemKey(sec, k))/!fromPbo.has(itemKey(sec, k))/'
run X7-class-count-prune $F 's/classesRead += c.classes ?? countClasses(c.root);/classesRead += countClasses(c.root);/'
run X10-schema-const $RU "s/schema: SCHEMA/schema: '1'/"
run X5-notices $RU 's/for (const n of scan.notices) L.push/for (const n of []) L.push/'
run X6-dropped-summary $RU 's/if (scan.droppedLoose) L.push/if (false) L.push/'
