import { scanMods } from '../../../packages/service/src/facts/scan';
for (const p of ['/tmp/f4-unreadable/m','/tmp/f4-unreadable/m2']) { const r = scanMods([p]); console.log(p, JSON.stringify(r.mods.map((m:any)=>[m.mod,m.status,m.reason])), 'errs', r.sources.filter((s:any)=>s.status==='error').length); }
