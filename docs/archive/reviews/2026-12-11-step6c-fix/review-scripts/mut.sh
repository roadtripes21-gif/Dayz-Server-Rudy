cur="";bak=$(mktemp);restore(){ [ -n "$cur" ] && cp "$bak" "$cur" && cur=""; };trap restore EXIT
run(){ cur="$2";cp "$2" "$bak";sed -i "$3" "$2";if cmp -s "$2" "$bak";then echo "$1: SED NO CHANGE";else echo "$1: $(npx vitest run packages/core packages/service 2>&1 | grep -E 'Tests ')";fi;restore;}
C=packages/core/src/config.ts;F=packages/core/src/facts.ts;SC=packages/service/src/facts/scan.ts;RU=packages/service/src/facts/run.ts
run X1-no-cow $C 's/old.props = new Map(old.props); old.children = new Map(old.children);//'
run X2-pbo-wins-flip $SC 's/fromPbo.has(itemKey(sec, k))/!fromPbo.has(itemKey(sec, k))/'
run X3-skip-links-top $SC 's/if (st.isSymbolicLink()) links.push/if (false) links.push/'
run X4-links-summary $RU 's/if (scan.links.length) L.push/if (false) L.push/'
run X5-notices $RU 's/for (const n of scan.notices) L.push/for (const n of []) L.push/'
run X6-dropped-summary $RU 's/if (scan.droppedLoose) L.push/if (false) L.push/'
run X7-class-count-prune $F 's/classesRead += c.classes ?? countClasses(c.root);/classesRead += countClasses(c.root);/'
run X8-float-limit $C 's/d <= 9; d++/d <= 6; d++/'
run X9-max-nodes $C 's/MAX_NODES = 2_000_000/MAX_NODES = 2_000_000_000/'
run X10-schema-const $RU "s/schema: SCHEMA/schema: '1'/"
run X11-handle-close $SC 's/try { closeSync(fd); } catch { \/\* ignore \*\/ } throw e;/throw e;/'
git status --short
