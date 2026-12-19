#!/bin/bash
# Run from the repo root on the step 6c build branch (claude/fervent-curie-6e1udt), not main: bash docs/reviews/2026-12-11-step6c/mutation.sh
# Each run changes one source file, runs the core and service tests, then restores the file (also on Ctrl-C).
cur=""; bak=$(mktemp)
restore(){ [ -n "$cur" ] && cp "$bak" "$cur" && cur=""; }
trap restore EXIT INT TERM
run(){
  cur="$2"; cp "$2" "$bak"; sed -i "$3" "$2"
  if cmp -s "$2" "$bak"; then echo "$1: SED DID NOT CHANGE"; else
    echo "$1: $(npx vitest run packages/core packages/service 2>&1 | grep -E 'Tests ')"; fi
  restore
}
run M1-truncation-check packages/core/src/pbo.ts 's/if (offset + t.size > src.size)/if (false)/'
run M2-bin-cycle packages/core/src/config.ts 's/if (path.has(offset))/if (false)/'
run M3-same-source packages/core/src/facts.ts 's/if (sameSource.length) next = sameSource\[0\];/if (false) next = sameSource[0];/'
run M4-facts-cycle packages/core/src/facts.ts 's/if (seen.has(next))/if (false)/'
run M5-read-compressed packages/core/src/pbo.ts 's/if (entry.method === CPRS) throw/if (false) throw/'
run M6-rollback packages/service/src/facts/store.ts "s/this.db.exec('ROLLBACK')/void 0/"
run M7-append-order packages/core/src/facts.ts 's/added.unshift(p.value)/added.push(p.value)/'
run M8-section-filter packages/core/src/facts.ts 's/!sectionSet.has(sec.name.toLowerCase())/false/'
