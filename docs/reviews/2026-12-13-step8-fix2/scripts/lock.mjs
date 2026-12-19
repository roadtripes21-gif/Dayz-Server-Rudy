import {execSync} from 'node:child_process';
import fs from 'node:fs';
const B='http://127.0.0.1:4180';
const call=async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json'},body:b===undefined?undefined:JSON.stringify(b)});return {s:r.status,j:await r.json().catch(()=>null)}};
const sh=(c)=>execSync(c,{cwd:'/tmp/rc3',shell:'/bin/bash'}).toString().trim();
const hist=(await call('GET','/api/history')).j;const next='B-'+String(hist.batches.length+1).padStart(4,'0');
const mode=process.argv[2];
const items=(await call('GET','/api/market')).j.items.filter(i=>!i.exchange&&!i.locked).slice(0,3);
const ids=[];for(const i of items){const r=await call('POST','/api/proposals',{kind:'market-price',className:i.className,price:Math.ceil((i.minPrice+i.maxPrice)/2)+3});ids.push(r.j.id)}
for(const id of ids)await call('POST',`/api/proposals/${id}/approve`,{});
const lock=`/tmp/rc3/.git/refs/tags/studio/${next}-after.lock`;fs.mkdirSync('/tmp/rc3/.git/refs/tags/studio',{recursive:true});fs.writeFileSync(lock,'');
const h0=sh('git rev-parse HEAD'),f=sh('git ls-files server-copy|head -0; echo');
const r=await call('POST','/api/batches',{proposalIds:ids});console.log('apply',r.s,JSON.stringify(r.j));
fs.rmSync(lock);
console.log('HEAD moved',h0!==sh('git rev-parse HEAD'),'| tags',sh('git tag --list "studio/'+next+'*"'),'| status',JSON.stringify(sh('git status --short|head -5')));
console.log('proposal statuses',[...new Set((await call('GET','/api/proposals')).j.proposals.filter(p=>ids.includes(p.id)).map(p=>p.status))]);
const r2=await call('POST','/api/batches',{proposalIds:ids});console.log('retry',r2.s,JSON.stringify(r2.j).slice(0,200));
