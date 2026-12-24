import {execSync} from 'node:child_process';
const B='http://127.0.0.1:4180';
const call=async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json'},body:b===undefined?undefined:JSON.stringify(b)});return {s:r.status,j:await r.json().catch(()=>null)}};
const sh=(c)=>execSync(c,{cwd:'/tmp/runcopy2'}).toString().trim();
const items=(await call('GET','/api/market')).j.items.filter(i=>!i.exchange&&!i.locked).slice(0,60);
const ids=[];
for(const i of items){const r=await call('POST','/api/proposals',{kind:'market-price',className:i.className,price:Math.ceil((i.minPrice+i.maxPrice)/2)+1});ids.push(r.j.id)}
for(const id of ids)await call('POST',`/api/proposals/${id}/approve`,{});
const head0=sh('git rev-parse HEAD');
const r=await call('POST','/api/batches',{proposalIds:ids,summary:'x'.repeat(200000)});
console.log('batch status',r.s,JSON.stringify(r.j).slice(0,300));
console.log('HEAD same:',head0===sh('git rev-parse HEAD'),'| status:',JSON.stringify(sh('git status --short')),'| tags:',JSON.stringify(sh('git tag --list "studio/*"')),'| staged:',JSON.stringify(sh('git diff --cached --name-only')),'| ledger files:',JSON.stringify(sh('ls studio/ledger 2>/dev/null || echo none')));
const st=(await call('GET','/api/proposals')).j.proposals.map(p=>p.status);console.log('proposal statuses',[...new Set(st)]);
// retry with normal summary works?
const r2=await call('POST','/api/batches',{proposalIds:ids});console.log('retry normal summary',r2.s,JSON.stringify(r2.j).slice(0,160));
