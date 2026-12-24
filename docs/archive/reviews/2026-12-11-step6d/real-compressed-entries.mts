import { readPbo, PboError } from '/tmp/rv10/packages/core/src/index.ts';
import { openSync, readSync, closeSync, fstatSync } from 'node:fs';
const src=(p:string)=>{const fd=openSync(p,'r');const size=fstatSync(fd).size;return {src:{size,read:(o:number,n:number)=>{const b=new Uint8Array(Math.min(n,size-o));readSync(fd,b,0,b.length,o);return b;}},close:()=>closeSync(fd)};};
const base='/mnt/user-data/uploads/steamapps/workshop/content/221100/';
for (const f of ['1602372402/Addons/JMC_AreaTriggerEvents.pbo','2777701910/Addons/BetterVendingMachines.pbo']) {
  const h=src(base+f); const p=readPbo(h.src); let comp=0, ok=0, bad=0, signedDiffer=0, bytes=0;
  for (const e of p.entries) { if (e.method!==0x43707273) continue; comp++;
    try { const out=p.read(e); ok++; bytes+=out.length; let s=0; for (const b of out) s=(s+(b<<24>>24))|0; const raw=h.src.read(e.offset+e.size-4,4); const st=new DataView(raw.buffer,raw.byteOffset,4).getUint32(0,true); if ((s>>>0)!==st) signedDiffer++; }
    catch(err){ bad++; console.log('  FAIL', e.name, (err as Error).message.slice(0,120)); } }
  console.log(f.split('/')[2], 'entries',p.entries.length,'compressed',comp,'decoded ok',ok,'failed',bad,'unpacked bytes',bytes,'signed-sum would differ on',signedDiffer);
  const cfgs=p.findConfigs(5000); console.log('  configs', cfgs.entries.map(e=>e.name+(e.method===0x43707273?' [cprs]':'')).join(' | '));
  h.close();
}
