import { readPbo, parseConfigBin } from '/tmp/rv10/packages/core/src/index.ts';
import { openSync, readSync, fstatSync } from 'node:fs';
const get=(f:string,name='config.bin')=>{const fd=openSync(f,'r');const size=fstatSync(fd).size;const pbo=readPbo({size,read:(o,n)=>{const b=new Uint8Array(Math.min(n,size-o));readSync(fd,b,0,b.length,o);return b;}});const e=pbo.findConfigs(5000).entries.find(x=>x.name.toLowerCase()===name)!;return parseConfigBin(pbo.read(e)).root;};
const show=(label:string,root:any,secName:string,cls:string)=>{const sec=[...root.children.values()].find((s:any)=>s.name.toLowerCase()===secName.toLowerCase());const k=sec?.children.get(cls.toLowerCase());console.log(label,secName,cls,k?`parent=${k.parent} external=${k.external} props=[${[...k.props.values()].map((p:any)=>p.name+'='+JSON.stringify(p.value).slice(0,40)).join(', ')}] children=[${[...k.children.values()].map((c:any)=>c.name).join(', ')}]`:'(absent)');};
const D='/mnt/user-data/uploads/steamapps/common/DayZServer/';
const dz=get(D+'addons/dz.pbo'); show('dz.pbo',dz,'cfgWeapons','Rifle_Base'); show('dz.pbo',dz,'cfgWeapons','RifleCore'); show('dz.pbo',dz,'cfgWeapons','Pistol_Base');
const sh=get(D+'addons/sounds_hpp.pbo'); show('sounds_hpp',sh,'cfgWeapons','Rifle_Base'); show('sounds_hpp',sh,'cfgWeapons','Pistol_Base');
const gc=get('/mnt/user-data/uploads/steamapps/workshop/content/221100/2572331007/addons/objects_gear_gravecross.pbo'); show('gravecross',gc,'cfgWeapons','Rifle_Base'); show('gravecross',gc,'cfgWeapons','Pistol_Base');
const me=get(D+'addons/weapons_melee.pbo'); show('weapons_melee',me,'CfgAmmo','MeleeDamage');
{ const sec=[...gc.children.values()].find((s:any)=>s.name.toLowerCase()==='cfgweapons'); const k=sec.children.get('rifle_base'); console.log('gravecross inventorySlot append flag:', JSON.stringify([...k.props.values()][0])); }
{ const sec=[...sh.children.values()].find((s:any)=>s.name.toLowerCase()==='cfgweapons'); const k=sec.children.get('rifle_base'); const a=k.children.get('animevents'); console.log('sounds_hpp AnimEvents children:', [...a.children.values()].slice(0,5).map((c:any)=>c.name).join(','), 'props', a.props.size); }
