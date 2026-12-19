#!/bin/bash
# Run from the repo root: bash docs/reviews/2026-12-11-step6c-fix5/mutation.sh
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
run F056-list-failure-silent $SC "s/^      mods.push({ mod: unique(basename(root) || root), status: 'failed'/      void ({ mod: unique(basename(root) || root), status: 'failed'/"
run F056-no-continue $SC "s/configFiles: 0, path: root });\n      continue;/XX/;s/^      continue;\$/      void 0;/"
run F056-code-dropped $SC "s/could not be listed\${codeOf(e)}, so none/could not be listed, so none/"
run F057-collect-silent $SC "s/if ((e as NodeJS.ErrnoException)?.code !== 'ENOENT') out.problems.push({ rel: r, reason: openProblem(e) }); continue; }/continue; }/"
run F057-enoent-is-error $SC "s/if ((e as NodeJS.ErrnoException)?.code !== 'ENOENT') out.problems.push({ rel: r, reason: openProblem(e) }); continue; }/out.problems.push({ rel: r, reason: openProblem(e) }); continue; }/"
run F057-top-silent $SC "s/if ((e as NodeJS.ErrnoException)?.code !== 'ENOENT') unopened.push({ n, code: codeOf(e) }); continue; }/continue; }/"
run F057-unopened-not-rows $SC "s/for (const u of unopened) found.push(/for (const u of []as typeof unopened) found.push(/"
run F057-default-lstat-swallows $SC "s/^const lstatStrict = (p: string) => lstatSync(p, { throwIfNoEntry: false });/const lstatStrict = (p: string) => { try { return lstatSync(p, { throwIfNoEntry: false }); } catch { return undefined; } };/"
run F057-code-dropped $SC "s/could not be opened\${codeOf(e)}, so it was not read/could not be opened, so it was not read/"
