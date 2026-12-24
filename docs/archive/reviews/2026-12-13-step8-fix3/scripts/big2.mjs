import {execSync} from 'node:child_process';
const B='http://127.0.0.1:4180';
const call=async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json'},body:b===undefined?undefined:JSON.stringify(b)});return {s:r.status,j:await r.json().catch(()=>null)}};
const sh=(c)=>execSync(c,{cwd:'/tmp/rc3'}).toString().trim();
const tree0=sh('git rev-parse HEAD:server-copy');
const items=(await call('GET','/api/market')).j.items.filter(i=>!i.exchange&&!i.locked&&i.minPrice>=0);
console.log('items',items.length);
const ids=[];
for(const i of items){const r=await call('POST','/api/proposals',{kind:'market-price',className:i.className,price:Math.ceil((i.minPrice+i.maxPrice)/2)+1});if(r.j?.id)ids.push(r.j.id)}
for(const id of ids)await call('POST',`/api/proposals/${id}/approve`,{});
console.log('approved',ids.length);
const t=Date.now();
const r=await call('POST','/api/batches',{proposalIds:ids});
console.log('apply',r.s,Date.now()-t,'ms',JSON.stringify(r.j).slice(0,200));
console.log('msg',JSON.stringify(sh('git log -1 --format=%B')).slice(0,400));
console.log('tags',sh('git tag --list "studio/*"').replace(/\n/g,','));
console.log('diff files',sh('git diff --stat HEAD~1 HEAD -- server-copy | tail -1'));
// only min/max digits changed?
const d=sh('git diff -U0 HEAD~1 HEAD -- server-copy | grep -E "^[-+] " | grep -vE "(Min|Max)PriceThreshold" | head -3');
console.log('non price lines changed:',JSON.stringify(d));
const h=(await call('GET','/api/history')).j;console.log('history keys',Object.keys(h||{}), 'entries',JSON.stringify(h).length);
const hist=h.batches?.[0]||h.history?.[0];console.log('batch entries',hist?.entries?.length,hist?.summary?.slice(0,200));
const rb=await call('POST','/api/rollbacks',{target:'studio/B-0002-before'});console.log('rollback',rb.s,JSON.stringify(rb.j).slice(0,200));
console.log('tree restored',tree0===sh('git rev-parse HEAD:server-copy'), sh('git status --short|head -3'));
