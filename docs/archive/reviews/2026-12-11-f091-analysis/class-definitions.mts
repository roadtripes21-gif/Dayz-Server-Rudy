import { readPbo, parseConfigBin, parseConfigCpp } from '/tmp/rv10/packages/core/src/index.ts';
import { openSync, readSync, fstatSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const roots=['/mnt/user-data/uploads/steamapps/common/DayZServer','/mnt/user-data/uploads/steamapps/workshop/content/221100'];
const targets=new Set(['rifle_base','pistol_base','meleedamage','itemoptics','itemoptics_base','fxcartridge','meleezombie']);
const walk=(d:string,out:string[]=[])=>{for(const n of readdirSync(d)){const p=join(d,n);const s=statSync(p);if(s.isDirectory())walk(p,out);else if(n.toLowerCase().endsWith('.pbo'))out.push(p);}return out;};
const rows:string[]=[];
for (const r of roots) for (const f of walk(r)) {
  if (/DCW_HUD|BetterVending/.test(f)) {}
  let fd=-1; try{ fd=openSync(f,'r'); const size=fstatSync(fd).size;
  const pbo=readPbo({size,read:(o,n)=>{const b=new Uint8Array(Math.min(n,size-o));readSync(fd,b,0,b.length,o);return b;}});
  for (const e of pbo.findConfigs(5000).entries) {
    let root; try{ const b=pbo.read(e); root = e.name.toLowerCase().endsWith('.bin')?parseConfigBin(b).root:parseConfigCpp(new TextDecoder().decode(b)).root; }catch{continue;}
    for (const sec of root.children.values()) for (const k of sec.children.values()) {
      if (!targets.has(k.name.toLowerCase())) continue;
      rows.push([f.split('/').slice(-1)[0]+'!'+e.name.replace(/\\/g,'/'), sec.name, k.name, k.external?'EXTERN-DECL':'DEFINED', 'parent='+(k.parent??'-'), 'props='+k.props.size, 'children='+k.children.size].join(' | '));
    }
  } } catch(err){ /* skip */ } 
}
console.log(rows.join('\n'));
