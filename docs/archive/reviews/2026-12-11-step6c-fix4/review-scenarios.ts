// Needs the 6c-fix4 build branch (claude/fervent-curie-6e1udt). Run from packages/service: node --import tsx ../../docs/reviews/2026-12-11-step6c-fix4/review-scenarios.ts
import { mkdirSync, writeFileSync, symlinkSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { scanMods } from '../../../packages/service/src/facts/scan';
const B = mkdtempSync(join(tmpdir(), 'f4-')); const cfg = 'class CfgVehicles { class A { scope = 2; }; };';
const mk = (d: string) => { mkdirSync(d + '/addons', { recursive: true }); writeFileSync(d + '/addons/config.cpp', cfg); };
const show = (t: string, r: any) => console.log(t, JSON.stringify(r.mods.map((m: any) => [m.mod, m.status, m.reason?.slice(0,70)])), 'links', r.links.length, 'notices', JSON.stringify(r.notices.map((n:string)=>n.slice(0,60))), 'errs', r.sources.filter((s:any)=>s.status==='error').length);
// A: server folder, link to a mod, link to non-mod, link to group
mk(B+'/srv'); mk(B+'/srv/@Real'); mk(B+'/store/@L'); mkdirSync(B+'/store/plain',{recursive:true}); mk(B+'/store/g/@C'); mk(B+'/store/g/@D');
symlinkSync(B+'/store/@L',B+'/srv/@Lnk'); symlinkSync(B+'/store/plain',B+'/srv/@Plain'); symlinkSync(B+'/store/g',B+'/srv/@Grp');
show('A server+links', scanMods([B+'/srv']));
// B: group own files + file in group
mk(B+'/q/grp/@C'); mk(B+'/q/grp/@D'); mk(B+'/q/grp'); mk(B+'/q/@X'); writeFileSync(B+'/q/grp/config.cpp',cfg);
show('B group-own-files', scanMods([B+'/q/grp/@C', B+'/q']));
// C: group within group
mk(B+'/r/g/sub/@C'); mk(B+'/r/g/sub/@D'); mk(B+'/r/g/@E');
show('C nested group', scanMods([B+'/r/g/sub/@C', B+'/r']));
// D: link inside group
mk(B+'/t/grp/@C'); mk(B+'/t/lnk/@Z'); symlinkSync(B+'/t/lnk/@Z', B+'/t/grp/@Zlink'); mk(B+'/t/@X');
show('D link-in-group', scanMods([B+'/t/grp/@C', B+'/t']));
rmSync(B,{recursive:true,force:true});
