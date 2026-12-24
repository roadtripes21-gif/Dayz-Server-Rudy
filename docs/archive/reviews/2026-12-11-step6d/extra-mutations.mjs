import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const T=['packages/core/test/step6d.test.ts','packages/core/test/pbo.test.ts','packages/core/test/config.test.ts','packages/service/test/facts-6d.test.ts','packages/service/test/facts.test.ts'];
const M=[
['N1 length +2 not +3','packages/core/src/pbo.ts','const len = (b2 & 0x0f) + 3;','const len = (b2 & 0x0f) + 2;'],
['N2 flag bit sense inverted','packages/core/src/pbo.ts','if (flags & (1 << bit)) {','if (!(flags & (1 << bit))) {'],
['N3 distance high bits shift 3','packages/core/src/pbo.ts','((b2 & 0xf0) << 4)','((b2 & 0xf0) << 3)'],
['N4 findConfigs off by one (max+1)','packages/core/src/pbo.ts','all.slice(0, max)','all.slice(0, max + 1)'],
['N5 array item subtype 6 removed','packages/core/src/config.ts','if (sub === 6) return rd.i64();',''],
['N7 no row for configs beyond the per-PBO cap','packages/service/src/facts/scan.ts','if (found.total > found.entries.length) mine.push(','if (false) mine.push('],
['N9 unreadable items not listed','packages/service/src/facts/run.ts','unreadableItems.slice(0, 10)','unreadableItems.slice(0, 0)'],
['N10 obfuscated match case-sensitive exact','packages/core/src/pbo.ts',"value.trim().toLowerCase() === 'obfuscated'","value === 'obfuscated'"],
['N11 multi-config files count only read ones','packages/service/src/facts/scan.ts','multiConfig.files += found.total;','multiConfig.files += found.entries.length - 1;'],
['N12 distance 0 allowed','packages/core/src/pbo.ts',"if (dist === 0) bad(","if (false) bad("],
['N13 value text not checked for protection','packages/core/src/pbo.ts',"const value = asciiz('the header properties', true);","const value = asciiz('the header properties');"],
['N14 extra data after checksum allowed','packages/core/src/pbo.ts','if (data.length - ip > 4) bad(','if (false) bad('],
['N15 a dir with both configs keeps .cpp','packages/core/src/pbo.ts',"file === 'config.bin' && !cur.name","file === 'config.bin' && cur.name.length>999 && !cur.name"],
['N16 sameSource preferred after samePbo','packages/core/src/facts.ts','if (sameSource.length) next = sameSource[0];\n      else if (samePbo.length === 1)','if (false) next = sameSource[0];\n      else if (samePbo.length === 1)'],
];
let miss=0;
for(const [n,f,a,b] of M){ const o=readFileSync(f,'utf8'); if(!o.includes(a)){console.log('?? not found',n);miss++;continue;}
 writeFileSync(f,o.replace(a,b)); let r='PASSED';
 try{execFileSync('npx',['vitest','run',...T],{encoding:'utf8',stdio:['ignore','pipe','pipe']});}catch(e){r=String(e.stdout??'')+String(e.stderr??'');}
 finally{writeFileSync(f,o);}
 if(r==='PASSED'){console.log('NOT CAUGHT',n);miss++;} else console.log('caught',n,'('+(/Tests\s+(\d+) failed/.exec(r)?.[1]??'?')+')'); }
console.log(miss?miss+' not caught':'all caught');
