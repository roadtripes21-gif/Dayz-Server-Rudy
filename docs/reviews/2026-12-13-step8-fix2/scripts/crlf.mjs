import {execSync} from 'node:child_process';
const B='http://127.0.0.1:4180';
const call=async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json'},body:b===undefined?undefined:JSON.stringify(b)});return {s:r.status,j:await r.json().catch(()=>null)}};
const sh=(c)=>execSync(c,{cwd:'/tmp/rc3'}).toString().trim();
const files=['Ammo','Ammo_Boxes'].map(n=>`server-copy/mods/DayZ-Expansion-Bundle/Market/${n}.json`);
const items=(await call('GET','/api/market')).j.items.filter(i=>files.includes(i.file)&&!i.exchange&&!i.locked);
console.log('items',items.length);
const ids=[];for(const i of items){const r=await call('POST','/api/proposals',{kind:'market-price',className:i.className,price:Math.ceil((i.minPrice+i.maxPrice)/2)+1});ids.push(r.j.id)}
for(const id of ids)await call('POST',`/api/proposals/${id}/approve`,{});
const tests=[['newline summary','ok -m "q" $(x) `y`'],['emoji','😀'.repeat(400)],['weird',' '],['nonstring',123]];
// first normal apply
const before=files.map(f=>sh(`git hash-object "${f}"`));
const r=await call('POST','/api/batches',{proposalIds:ids,summary:tests[0][1]});
console.log('apply',r.s,JSON.stringify(r.j).slice(0,120));
console.log('msg',JSON.stringify(sh('git log -1 --format=%B')));
for(const f of files){const crlf=sh(`git show HEAD:"${f}" | grep -c $'\\r' || true`),lines=sh(`git show HEAD:"${f}" | wc -l`);console.log(f.split('/').pop(),'cr lines',crlf,'lines',lines)}
const nonprice=sh('git diff -U0 HEAD~1 HEAD -- server-copy | grep -E "^[-+] " | grep -vE "PriceThreshold" | head -3');console.log('non price changed',JSON.stringify(nonprice));
const rb=await call('POST','/api/rollbacks',{target:'studio/B-0006-before'});console.log('rb',rb.s);
console.log('hashes restored',JSON.stringify(before)===JSON.stringify(files.map(f=>sh(`git hash-object "${f}"`))));
// odd summaries on fresh proposals
for(const [n,s] of tests.slice(1)){
  const it=items[3];const p=await call('POST','/api/proposals',{kind:'market-price',className:it.className,price:Math.ceil((it.minPrice+it.maxPrice)/2)+7});
  if(!p.j?.id){console.log(n,'proposal',p.s,JSON.stringify(p.j).slice(0,100));continue}
  await call('POST',`/api/proposals/${p.j.id}/approve`,{});
  const r=await call('POST','/api/batches',{proposalIds:[p.j.id],summary:s});console.log(n,r.s,JSON.stringify(r.j).slice(0,110));
  console.log(' msg',JSON.stringify(sh('git log -1 --format=%B')).slice(0,120));
  const rr=await call('POST','/api/rollbacks',{target:`studio/${r.j.batch}-before`});console.log(' rb',rr.s);
}
