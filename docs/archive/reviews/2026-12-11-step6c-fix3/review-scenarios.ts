// Needs the 6c-fix3 build branch (claude/fervent-curie-6e1udt). Run from packages/service: node --import tsx ../../docs/reviews/2026-12-11-step6c-fix3/review-scenarios.ts
import { mkdirSync, writeFileSync, symlinkSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { scanMods } from '../../../packages/service/src/facts/scan';
const B = mkdtempSync(join(tmpdir(), 'rv-')); const cfg = 'class CfgVehicles { class A { scope = 2; }; };';
const mk = (d: string) => { mkdirSync(d + '/addons', { recursive: true }); writeFileSync(d + '/addons/config.cpp', cfg); };
const show = (t: string, r: any) => console.log(t, JSON.stringify(r.mods.map((m: any) => [m.mod, m.status, m.reason])), 'links', JSON.stringify(r.links));
// S1: server root (has addons) with a real mod and a junction-style mod
mk(B+'/srv'); mk(B+'/srv/@Real'); mk(B+'/store/@Linked'); symlinkSync(B+'/store/@Linked', B+'/srv/@Lnk');
show('S1 server-root + link mod', scanMods([B+'/srv']));
// S2: same but pointed at plain mods folder
mkdirSync(B+'/mods',{recursive:true}); mk(B+'/mods/@Real'); symlinkSync(B+'/store/@Linked', B+'/mods/@Lnk');
show('S2 mods folder + link', scanMods([B+'/mods']));
// S3 group folder
mk(B+'/q/grp/@C'); mk(B+'/q/grp/@D'); mk(B+'/q/@X');
show('S3 group', scanMods([B+'/q/grp/@C', B+'/q']));
// S4 cap timing: 200000 files in one mod
mkdirSync(B+'/big/@Big/addons',{recursive:true}); writeFileSync(B+'/big/@Big/addons/config.cpp',cfg);
for (let d=0; d<200; d++){ const p=B+`/big/@Big/data/d${d}`; mkdirSync(p,{recursive:true}); for(let i=0;i<1000;i++) writeFileSync(p+`/f${i}.txt`,''); }
let t=Date.now(); const r=scanMods([B+'/big']); console.log('S4 200k files (200k+ entries, expect refuse):', Date.now()-t,'ms', JSON.stringify(r.mods.map((m:any)=>[m.status,m.reason])));
t=Date.now(); const r2=scanMods([B+'/big'],{maxWalk:1_000_000}); console.log('S4b under big cap:', Date.now()-t,'ms', r2.mods.map((m:any)=>m.status));
rmSync(B, { recursive: true, force: true });
