import { readPbo, lzssDecompress, PboError } from '/tmp/rv10/packages/core/src/index.ts';
import { openSync, readSync, fstatSync } from 'node:fs';
const p='/mnt/user-data/uploads/steamapps/workshop/content/221100/2777701910/Addons/BetterVendingMachines.pbo';
const fd=openSync(p,'r'); const size=fstatSync(fd).size;
const pbo=readPbo({size,read:(o,n)=>{const b=new Uint8Array(Math.min(n,size-o));readSync(fd,b,0,b.length,o);return b;}});
const e=pbo.entries.filter(x=>x.method===0x43707273).sort((a,b)=>b.originalSize-a.originalSize)[0]!;
const raw=new Uint8Array(size>0?(()=>{const b=new Uint8Array(e.size);readSync(fd,b,0,e.size,e.offset);return b;})():0);
let seed=12345; const rnd=()=> (seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
const outcome:Record<string,number>={}; const t0=Date.now(); let weird=0;
for (let i=0;i<30000;i++){
  const d=raw.slice(); const kind=i%4;
  if(kind===0){ d[Math.floor(rnd()*d.length)]^=1<<Math.floor(rnd()*8); }
  else if(kind===1){ for(let k=0;k<5;k++) d[Math.floor(rnd()*d.length)]=Math.floor(rnd()*256); }
  const dd = kind===2 ? d.slice(0, Math.floor(rnd()*d.length)) : kind===3 ? new Uint8Array([...d, ...[1,2,3]].slice(0, d.length+3)) : d;
  const osz = i%7===0 ? Math.floor(rnd()*(e.originalSize*2)) : e.originalSize;
  try { const o=lzssDecompress(dd,osz,'x'); outcome['ok']=(outcome['ok']??0)+1; if(o.length!==osz) weird++; }
  catch(err){ const k=err instanceof PboError? 'PboError:'+err.code : 'OTHER:'+(err as Error).name+' '+(err as Error).message.slice(0,60); outcome[k]=(outcome[k]??0)+1; }
}
console.log('entry', e.name, 'packed', e.size, 'unpacked', e.originalSize); console.log(outcome, 'weird sizes', weird, 'ms', Date.now()-t0);
