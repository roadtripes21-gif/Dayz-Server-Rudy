import { mkdirSync, writeFileSync, symlinkSync, rmSync, truncateSync, openSync, closeSync } from 'node:fs';
import { runFacts } from '../../../../packages/service/src/facts/run';
import { scanMods } from '../../../../packages/service/src/facts/scan';
const W='/tmp/rv/w'; rmSync(W,{recursive:true,force:true}); mkdirSync(W,{recursive:true});
const cpp=(n:string,w:string)=>`class CfgVehicles{class Inventory_Base;class ${n}:Inventory_Base{scope=2;weight=${w};};};`;
const mk=(p:string,t:string)=>{mkdirSync(p.replace(/\/[^/]*$/,''),{recursive:true});writeFileSync(p,t)};
const sum=(r:any)=>({mods:r.mods.map((m:any)=>m.mod+':'+m.status),src:r.sources.length,links:r.links,notices:r.notices,drop:r.droppedLoose});
// 1 links
mk(`${W}/a/@Real/addons/config.cpp`,cpp('Real','1'));
symlinkSync(`${W}/a/@Real`,`${W}/a/@Linked`,'dir');
symlinkSync(`${W}/a/@Real/addons/config.cpp`,`${W}/a/@Real/addons/config2.cpp`);
symlinkSync(`${W}/a/@Nowhere`,`${W}/a/@Dangling`);
symlinkSync(`${W}/a`,`${W}/a/@Real/loop`,'dir');
console.log('links',JSON.stringify(sum(scanMods([`${W}/a`]))));
// link as root itself
symlinkSync(`${W}/a`,`${W}/rootlink`,'dir');
console.log('rootlink',JSON.stringify(sum(scanMods([`${W}/rootlink`]))));
// all-mods-are-links
mkdirSync(`${W}/b`);symlinkSync(`${W}/a/@Real`,`${W}/b/@Only`,'dir');
const r=runFacts({repoRoot:`${W}/db`,modsPaths:[`${W}/b`]});console.log('alllinks\n'+r.summary.split('\n').slice(0,8).join('\n'));
// mixed folder
mk(`${W}/m/addons/vanilla.cpp`,'x'); mk(`${W}/m/@X/addons/config.cpp`,cpp('X','2')); mk(`${W}/m/keys/readme.txt`,'k');
console.log('mixed',JSON.stringify(sum(scanMods([`${W}/m`]))));
// mixed with uppercase Addons and sub without addons holding pbo-less cpp
mk(`${W}/n/Addons/config.cpp`,cpp('V','3')); mk(`${W}/n/@Y/Addons/config.cpp`,cpp('Y','4')); mk(`${W}/n/@Z/config.cpp`,cpp('Z','5'));
console.log('mixed2',JSON.stringify(sum(scanMods([`${W}/n`]))));
// >256MB sparse
mk(`${W}/big/@B/addons/config.cpp`,'');const fd=openSync(`${W}/big/@B/addons/config.cpp`,'w');closeSync(fd);truncateSync(`${W}/big/@B/addons/config.cpp`,300*1024*1024);
const t=Date.now();console.log('big',JSON.stringify(sum(scanMods([`${W}/big`]))),Date.now()-t,'ms',scanMods([`${W}/big`]).sources[0]?.error);
// corrupt db
mk(`${W}/cdb/studio/item-facts.sqlite`,'this is not a database at all');
try{runFacts({repoRoot:`${W}/cdb`,modsPaths:[`${W}/a`]});console.log('corrupt db: ok')}catch(e:any){console.log('corrupt db error:',String(e.message).slice(0,150))}
// unreadable values
mk(`${W}/u/@U/addons/config.cpp`,`class CfgVehicles{class Inventory_Base{scope=public;weight=SOME_MACRO;itemSize[]={WIDE,3};inventorySlot[]={"a",FOO};};class Itm:Inventory_Base{};};`);
const ru=runFacts({repoRoot:`${W}/udb`,modsPaths:[`${W}/u`]});console.log(ru.summary.split('\n').filter((l:string)=>/could not read|Items with/.test(l)).join('\n'));
import { DatabaseSync } from 'node:sqlite';
const d=new DatabaseSync(`${W}/udb/studio/item-facts.sqlite`);console.log(JSON.stringify(d.prepare('select classname,scope,weight,item_size,slot,unreadable,inherited_from from item_facts').all()));
