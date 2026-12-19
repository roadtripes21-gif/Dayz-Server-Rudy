import { readPbo } from '/tmp/rv10/packages/core/src/index.ts';
import { openSync, readSync, fstatSync } from 'node:fs';
const base='/mnt/user-data/uploads/steamapps/common/DayZServer/addons/';
for (const f of ['weapons_firearms','weapons_pistols','weapons_shotguns','weapons_launchers','weapons_archery','animals','gear_medical','weapons_melee','weapon_magazines']) {
  const fd=openSync(base+f+'.pbo','r'); const size=fstatSync(fd).size;
  const p=readPbo({size,read:(o,n)=>{const b=new Uint8Array(Math.min(n,size-o));readSync(fd,b,0,b.length,o);return b;}});
  const all=p.entries.filter(e=>/(^|[\\/])config\.(bin|cpp)$/i.test(e.name));
  const sel=p.findConfigs(5000);
  console.log(f,'config-named entries',all.length,'selected',sel.total,'dirs-with-both',all.length-sel.total, 'prefix',p.prefix);
  if (all.length!==sel.total) console.log('  dropped:',all.filter(e=>!sel.entries.includes(e)).map(e=>e.name).join(', '));
}
