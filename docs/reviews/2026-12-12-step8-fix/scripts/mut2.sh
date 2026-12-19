#!/bin/bash
cd /home/user/rev-fix
run(){ name="$1"; file="$2"; old="$3"; new="$4"
  python3 - "$file" "$old" "$new" <<'P'
import sys
f,o,n=sys.argv[1:4]
s=open(f).read()
assert s.count(o)>=1,('not found',o)
open(f,'w').write(s.replace(o,n,1))
P
  r=$(npx vitest run 2>&1 | grep -E "^\s+Tests ")
  echo "$name => $r"; git checkout -q -- "$file"; }
run "N1 base rounds down" packages/ui/src/traders/model.ts "ceilDiv(BigInt(min) + BigInt(max), 2n)" "(BigInt(min) + BigInt(max)) / 2n"
run "N2 base uses Max" packages/ui/src/traders/model.ts "const base = basePrice(i.minPrice, i.maxPrice);" "const base = i.maxPrice;"
run "N3 100% applies formula" packages/ui/src/traders/model.ts "if (percent === 100) { out.unchanged.push(i.className); continue; }" ""
run "N4 currency note dropped (service)" packages/service/src/api/proposals.ts "if (files.some((x) => isExchangeCategory(x.buf))) notes.push(CURRENCY_NOTE);" ""
run "N5 above-100 at >=100" packages/service/src/api/proposals.ts "(value > 100 ?" "(value >= 100 ?"
run "N6 screen sell warning at >=100" packages/ui/src/traders/TradersScreen.tsx "?? 0) > 100;" "?? 0) >= 100;"
run "N7 currency row warning removed" packages/ui/src/traders/TradersScreen.tsx "{i.exchange && text?.trim() ?" "{false ?"
run "N8 currency not skipped in bulk" packages/ui/src/traders/model.ts "if (i.exchange) {" "if (false) {"
run "N9 unchanged check ignores Min" packages/ui/src/traders/model.ts "else if (to === i.minPrice && to === i.maxPrice)" "else if (to === i.maxPrice)"
git status --short | head
