import {execSync} from 'node:child_process';
import {createHash} from 'node:crypto';import {readFileSync} from 'node:fs';
const B='http://127.0.0.1:4180';
const call=async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json'},body:b===undefined?undefined:JSON.stringify(b)});return {s:r.status,j:await r.json().catch(()=>null)}};
const sh=(c)=>execSync(c,{cwd:'/tmp/runcopy'}).toString();
const hash=(p)=>createHash('sha256').update(readFileSync('/tmp/runcopy/'+p)).digest('hex').slice(0,12);
const A='server-copy/mods/DayZ-Expansion-Bundle/Market/Ammo.json';
const mkts=(await call('GET','/api/market')).j.items;
const lf=mkts.find(i=>i.file.endsWith('Assault_Rifles.json')&&!i.locked&&i.variants.following>0)||mkts.find(i=>i.file.endsWith('Assault_Rifles.json')&&!i.locked);
const cur=mkts.find(i=>i.exchange);
console.log('lf item',lf.className,lf.minPrice,lf.maxPrice,lf.variants,'exchange',cur.className,cur.minPrice,cur.maxPrice);
const before0=sh('git rev-parse HEAD').trim();const before={ammo:hash(A),cl:hash(lf.file),ex:hash(cur.file)};
const ps=[];
for(const [c,p] of [['ammo_22',77],[lf.className,1234],[cur.className,5]]){const r=await call('POST','/api/proposals',{kind:'market-price',className:c,price:p});console.log(c,r.s,r.j.summary,JSON.stringify(r.j.preview.notes),(r.j.preview.warnings||[]).join('|'));ps.push(r.j.id)}
for(const id of ps){const r=await call('POST',`/api/proposals/${id}/approve`,{});console.log('approve',id,r.s,r.j.status)}
const r=await call('POST','/api/batches',{proposalIds:ps});console.log('batch',r.s,JSON.stringify(r.j).slice(0,300));
console.log(sh('git diff --stat HEAD~1 HEAD | tail -5; git log --oneline | head -4'));
console.log(sh(`git diff HEAD~1 HEAD -U0 | grep '^[+-] ' | cut -c1-120 | head -30`));
// byte check: CRLF preserved in Ammo
const buf=readFileSync('/tmp/runcopy/'+A);let lone=0;for(let i=0;i<buf.length;i++){if(buf[i]===10&&buf[i-1]!==13)lone++}console.log('Ammo.json lone LF after write:',lone);
const h=(await call('GET','/api/history')).j;const snaps=h.snapshots.map(s=>s.tag);console.log(snaps);
const target=snaps.find(t=>/before/.test(t))||snaps[0];
const rb=await call('POST','/api/rollbacks',{target});console.log('rollback',target,rb.s,JSON.stringify(rb.j).slice(0,200));
console.log('hashes restored:',JSON.stringify(before)===JSON.stringify({ammo:hash(A),cl:hash(lf.file),ex:hash(cur.file)}));
