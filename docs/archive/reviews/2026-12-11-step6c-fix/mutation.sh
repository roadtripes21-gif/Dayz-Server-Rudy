#!/bin/bash
# Run from the repo root: bash docs/reviews/2026-12-11-step6c-fix/mutation.sh
# Each run changes one source line, runs the core and service tests, then restores the file (also on Ctrl-C).
# A mutation is KILLED when the run shows failed tests. "SED DID NOT CHANGE" means the pattern needs updating.
cur=""; bak=$(mktemp)
restore(){ [ -n "$cur" ] && cp "$bak" "$cur" && cur=""; }
trap restore EXIT INT TERM
run(){
  cur="$2"; cp "$2" "$bak"; sed -i "$3" "$2"
  if cmp -s "$2" "$bak"; then echo "$1: SED DID NOT CHANGE"; else
    echo "$1: $(npx vitest run packages/core packages/service 2>&1 | grep -E 'Tests ')"; fi
  restore
}
C=packages/core/src/config.ts; F=packages/core/src/facts.ts; SC=packages/service/src/facts/scan.ts; ST=packages/service/src/facts/store.ts; RU=packages/service/src/facts/run.ts
run F017-no-memo $C 's/const seen = bodies.get(offset);/const seen = undefined as typeof bodies extends Map<number, infer V> ? V | undefined : never;/'
run F017-no-work-cap $C 's/if (++work > MAX_WORK) throw new ConfigError(TOO_BIG); out.push/out.push/'
run F018-crlf-continuation $C "79s/if (src\[k\] === '\\\\n')/if (false)/"
run F018-continuation-in-hash-line $C "85s/if (src\[k\] === '\\\\n')/if (false)/"
run F019-minus-equals-cpp $C 's/if (remove) { removed++; continue; }/if (remove) { fail("not accepted"); }/'
run F019-minus-equals-bin $C 's/else ignored++;/else throw new ConfigError("not accepted");/'
run F019-depth-guard $C "s/if (depth >= MAX_DEPTH) fail('arrays are nested too deeply');//"
run F020-float-rounding $C 's/for (let d = 1; d <= 9; d++)/for (let d = 1; d <= 0; d++)/'
run F021-lstat-to-stat $SC 's/lstatSync(p, { throwIfNoEntry: false })/statSync(p, { throwIfNoEntry: false })/'
run F022-mixed-folder $SC "s/dirs.filter((n) => n.toLowerCase() !== 'addons' \&\& hasAddonsFolder(join(root, n)))/[] as string[]/"
run F023-no-duplicate-drop $SC 's/if (pboCount \&\& modConfigs.length > pboCount)/if (false)/'
run F024-no-prune $SC 's/doPrune ? prune(parsed.root) : parsed.root/parsed.root/'
run F024-no-size-limit-pbo $SC 's/if (entry.size > MAX_CONFIG_BYTES) throw new ConfigError(TOO_LARGE);//'
run F024-no-size-limit-loose $SC 's/if ((lstatOf(full)?.size ?? 0) > MAX_CONFIG_BYTES) throw new ConfigError(TOO_LARGE);//'
run F025-unreadable-not-listed $F 's/fact.unreadable = \[...bad\];/fact.unreadable = [];/'
run F025-no-schema-rebuild $ST 's/if (old !== SCHEMA) for/if (false) for/'
run F025-no-summary-line $RU 's/if (unreadable) L.push/if (false) L.push/'
run F030-no-config-line $RU 's/if (noConfig.length) {/if (false) {/'
run F027-M3-same-source $F 's/if (sameSource.length) next = sameSource\[0\];/if (false) next = sameSource[0];/'
run F027-M7-append-order $F 's/added.unshift(p.value)/added.push(p.value)/'
