import { readPbo, parseConfigBin } from '/tmp/rv12/packages/core/src/index.ts';
import { openSync, readSync, fstatSync } from 'node:fs';
const B='/mnt/user-data/uploads/steamapps/common/DayZServer/';
const get=(f:string)=>{const fd=openSync(B+f,'r');const size=fstatSync(fd).size;const pbo=readPbo({size,read:(o:number,n:number)=>{const b=new Uint8Array(Math.min(n,size-o));readSync(fd,b,0,b.length,o);return b;}});return pbo.findConfigs(5000).entries.map((e:any)=>({n:e.name,root:parseConfigBin(pbo.read(e)).root}));};
const show=(f:string,cls:string)=>{for(const {n,root} of get(f)){const k=root.children.get('cfgvehicles')?.children.get(cls.toLowerCase());if(!k||k.external)continue;
 console.log('\n##',f,n,cls,'parent=',k.parent,'\n props:',[...k.props.values()].map((p:any)=>p.name+(p.append?'+=':'')+'='+JSON.stringify(p.value).slice(0,30)).join('; ').slice(0,900),'\n children:',[...k.children.keys()].join(','));}};
for (const [f,c] of [['dta/bin.pbo','All'],['addons/dz.pbo','All'],['addons/dz.pbo','AllVehicles'],['dta/bin.pbo','Man'],['addons/dz.pbo','Man']] as const) show(f,c);
for (const f of ['dta/bin.pbo','addons/dz.pbo']) for (const {n,root} of get(f)){const p=root.children.get('cfgpatches'); if(p&&!p.external) console.log('\nCfgPatches',f,n,[...p.children.values()].map((c:any)=>c.name+' requires '+JSON.stringify(c.props.get('requiredaddons')?.value)).join(' | ')); else if(f.includes('bin')) console.log('\nNO CfgPatches in',f,n);}
