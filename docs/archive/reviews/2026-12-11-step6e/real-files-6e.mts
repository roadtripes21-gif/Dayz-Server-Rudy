import { readPbo, parseConfigBin, parseConfigCpp, buildFacts, extractPatches } from '/tmp/rv12/packages/core/src/index.ts';
import { openSync, readSync, fstatSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const roots:[string,string][]=[['DayZServer','/mnt/user-data/uploads/steamapps/common/DayZServer'],['workshop','/mnt/user-data/uploads/steamapps/workshop/content/221100']];
const walk=(d:string,out:string[]=[])=>{for(const n of readdirSync(d)){const p=join(d,n);if(statSync(p).isDirectory())walk(p,out);else if(n.toLowerCase().endsWith('.pbo'))out.push(p);}return out;};
const cfgs:any[]=[];
for (const [mod,r] of roots) for (const f of walk(r)) { if(/DCW_HUD|BetterVending|JMC_Area/.test(f)) continue;
  const m = mod==='workshop' ? f.split('/221100/')[1]!.split('/')[0]! : 'DayZServer';
  const fd=openSync(f,'r');const size=fstatSync(fd).size;const pbo=readPbo({size,read:(o:number,n:number)=>{const b=new Uint8Array(Math.min(n,size-o));readSync(fd,b,0,b.length,o);return b;}});
  for (const e of pbo.findConfigs(5000).entries){ try{const b=pbo.read(e);const root=e.name.toLowerCase().endsWith('.bin')?parseConfigBin(b).root:parseConfigCpp(new TextDecoder().decode(b)).root; cfgs.push({mod:m,sourceFile:f.split('/').slice(-1)[0]+'!'+e.name,root,patches:extractPatches(root)});}catch(err){} } }
const run=(c:any[])=>buildFacts(c);
const res=run(cfgs);
console.log('configs',cfgs.length,'items',res.items.length,'chain',JSON.stringify(res.chainCounts),'merged',res.mergedClasses,'confl',res.itemsWithConflicts);
const show=(n:string)=>{const i=res.items.find(x=>x.classname.toLowerCase()===n.toLowerCase());if(!i){console.log(n,'MISSING');return;}console.log(n,i.chainStatus,i.parentChain.join('>'),'defs',i.definedIn.map(d=>d.mod+':'+d.sourceFile).join(' | '),'confl',JSON.stringify(i.conflicts),'slot',JSON.stringify(i.slot),'wt',i.weight);};
for (const n of ['Rifle_Base','AK74','AKM','Man','SurvivorBase','SurvivorM_Mirek','MeleeDamage']) show(n);
// determinism: shuffle
const shuf=[...cfgs].reverse(); const r2=run(shuf); console.log('reverse-order identical hashes:', JSON.stringify(res.items.map(i=>i.entryHash+i.chainStatus))===JSON.stringify(r2.items.map(i=>i.entryHash+i.chainStatus)));
// Man experiment: give bin.pbo a synthetic patch that dz's DZ_Data requires
const exp=cfgs.map(c=>({...c, patches:[...c.patches]})); const bin=exp.find(c=>c.sourceFile.startsWith('bin.pbo')); bin.patches=[{name:'ENGINE_BASE',requires:[]}]; for(const c of exp){ if(c.mod==='DayZServer'&&c.patches.some((p:any)=>p.name==='DZ_Data')) c.patches=c.patches.map((p:any)=>p.name==='DZ_Data'?{...p,requires:['ENGINE_BASE']}:p);} 
const r3=run(exp); console.log('with bin as base: chain',JSON.stringify(r3.chainCounts),'confl',r3.itemsWithConflicts);
const a=new Map(res.items.map(i=>[i.section+i.classname,i])); let diff=0; const ex:string[]=[];
for(const i of r3.items){const o=a.get(i.section+i.classname)!; const strip=(x:any)=>JSON.stringify({s:x.scope,sl:x.slot,am:x.ammo,mg:x.magazines,at:x.attachments,d:x.damage,p:x.protection,w:x.weight,is:x.itemSize,c:x.capacity}); if(strip(i)!==strip(o)){diff++; if(ex.length<5)ex.push(i.classname);}}
console.log('items whose reader facts differ when Man is resolved:',diff,ex.join(','));
const man=r3.items.find(x=>x.classname==='Man'); console.log('Man now',man?.chainStatus,man?.parentChain.join('>'));
const keys=new Map<string,number>();
for(const i of r3.items){const o=a.get(i.section+i.classname)!; for(const k of ['scope','slot','ammo','magazines','attachments','damage','protection','weight','itemSize','capacity'] as const){ if(JSON.stringify((i as any)[k])!==JSON.stringify((o as any)[k])){keys.set(k,(keys.get(k)??0)+1);} } }
console.log('facts that change:',JSON.stringify([...keys]));
const ex1=r3.items.find(x=>x.classname==='Animal_BosTaurus')!, ex0=a.get(ex1.section+ex1.classname)!;
console.log('before',ex0.chainStatus,ex0.parentChain.join('>'),JSON.stringify({s:ex0.scope,c:ex0.capacity,d:ex0.damage}),'\nafter',ex1.chainStatus,ex1.parentChain.join('>'),JSON.stringify({s:ex1.scope,c:ex1.capacity,d:ex1.damage}));
const nop=cfgs.filter(c=>c.patches.length===0); console.log('configs with no CfgPatches classes (staged):',nop.length, nop.map(c=>c.mod+':'+c.sourceFile).slice(0,15).join(' | '));
const withItems=nop.filter(c=>['cfgvehicles','cfgweapons','cfgmagazines','cfgammo'].some(s=>{const x=c.root.children.get(s);return x&&!x.external&&[...x.children.values()].some((k:any)=>!k.external);})); console.log('of those, with non-empty item-section classes:',withItems.map(c=>c.mod+':'+c.sourceFile).join(' | '));
