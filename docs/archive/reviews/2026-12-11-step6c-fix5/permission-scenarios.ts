// Needs the 6c-fix5 build branch (claude/fervent-curie-6e1udt). Run setup first (needs root and setpriv), then from packages/service: setpriv --reuid=65534 --regid=65534 --clear-groups node --import tsx ../../docs/reviews/2026-12-11-step6c-fix5/permission-scenarios.ts
import { scanMods } from '../../../packages/service/src/facts/scan';
const t=(l:string,f:()=>any)=>{ try{ const r=f(); console.log(l, JSON.stringify(r.mods.map((m:any)=>[m.mod,m.status,(m.reason||'').slice(0,80)])), 'notices', JSON.stringify(r.notices.map((n:string)=>n.slice(0,50)))); }catch(e:any){ console.log(l,'THROW',e.message); } };
t('1 plain file in 444 mods folder', ()=>scanMods(['/tmp/f5-perm/a']));
t('2 mod folder itself 444', ()=>scanMods(['/tmp/f5-perm/b']));
t('3 parent without x', ()=>scanMods(['/tmp/f5-perm/c/mods']));
t('4 group 311 expanded', ()=>scanMods(['/tmp/f5-perm/d/top/grp/@G1','/tmp/f5-perm/d/top']));
