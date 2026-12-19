import { readFileSync } from 'node:fs';
import { parseConfigCpp, buildFacts } from '/tmp/rv8/packages/core/src/index.ts';
const t = readFileSync('/tmp/scratch9/ak74.cpp','utf8');
const p = parseConfigCpp(t);
const f = buildFacts([{ mod:'V', sourceFile:'ak74', root:p.root }]);
for (const i of f.items.filter(x=>/^AK74|AKS74U/i.test(x.classname))) console.log(i.classname, i.chainStatus, i.parentChain.join('>'));
console.log('unresolved', JSON.stringify(f.unresolvedBases), 'warnings', p.warnings.slice(0,3));
