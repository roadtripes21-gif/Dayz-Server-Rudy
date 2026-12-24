#!/bin/bash
cd /home/user/rev-step8
run(){ # name file python-expr-old python-new
  name="$1"; file="$2"; old="$3"; new="$4"
  python3 - "$file" "$old" "$new" <<'P'
import sys
f,o,n=sys.argv[1:4]
s=open(f).read()
assert s.count(o)>=1,('not found',o)
open(f,'w').write(s.replace(o,n,1))
P
  r=$(npx vitest run 2>&1 | grep -E "^\s+Tests " )
  echo "$name => $r"
  git checkout -q -- "$file"
}
run "M1 adjustPrice floors" packages/ui/src/traders/model.ts "return ceilPercent(price, percent);" "return Math.floor(price * percent / 100);"
run "M2 bulk ignores price range" packages/ui/src/traders/model.ts "if (i.minPrice !== i.maxPrice) {" "if (false) {"
run "M3 bulk changes currency" packages/ui/src/traders/model.ts "if (i.exchange) {" "if (false) {"
run "M4 bulk ignores open proposals" packages/ui/src/traders/model.ts "if (open.has(i.className.toLowerCase())) {" "if (false) {"
run "M5 price cap raised" packages/ui/src/traders/model.ts "2_147_483_647;" "9_999_999_999;"
run "M6 price job sends when unchanged" packages/ui/src/traders/model.ts "return n === item.minPrice && n === item.maxPrice ? null :" "return false ? null :"
run "M7 zoneOf picks first not smallest" packages/ui/src/traders/model.ts "(!best || z.radius < best.radius!)" "(!best)"
run "M8 leave guard ignores running send" packages/ui/src/shell/unsent.tsx "const hasWork = unsent > 0 || busy;" "const hasWork = unsent > 0;"
run "M9 no beforeunload" packages/ui/src/shell/unsent.tsx "window.addEventListener('beforeunload', warn);" ""
run "M10 typing allowed during send" packages/ui/src/traders/TradersScreen.tsx "if (busyRef.current) return; // nothing can be typed while a send runs" ""
run "M11 trader mode 0-9" packages/core/src/trader.ts "(?::([0-3]))?" "(?::([0-9]))?"
run "M12 trader item value any digit" packages/core/src/trader.ts "/^[0-3]\$/" "/^[0-9]\$/"
run "M13 duplicates not reported" packages/service/src/api/workspace.ts "if (e.locked === 'duplicate-name') duplicates.add(e.name);" ""
run "M14 exchange flag always false" packages/core/src/trader.ts "dec(buf, v.start, v.end) === '1'" "false"
run "M15 world zone counted as trading place" packages/ui/src/traders/model.ts "if (isWorldZone(z.path) || !z.position" "if (!z.position"
git status --short | head
