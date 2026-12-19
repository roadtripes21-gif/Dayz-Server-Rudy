const B='http://127.0.0.1:4180';
const call=async(m,p,b)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json'},body:b===undefined?undefined:(typeof b==='string'?b:JSON.stringify(b))});let j=null;try{j=await r.json()}catch{}return {s:r.status,j}};
const mk=(o)=>call('POST','/api/proposals',o);
const bad=[];
const cases=[];
for(const price of [-1,1.5,'100','abc',null,undefined,2147483648,2147483647,0,1e21,NaN,[1],{},true,'９９'])cases.push({kind:'market-price',className:'ammo_22',price});
for(const className of [undefined,'',null,5,'nonexistent','AMMO_22','x'.repeat(100000)])cases.push({kind:'market-price',className,price:5});
for(const value of [-1,'x',null,1e9,0,75,75.5,Infinity,1e400])cases.push({kind:'market-global-sell',value});
cases.push({kind:'market-price'},{kind:'zone'},{kind:'zone',file:'server-copy/x'},{kind:'trader-position',file:'nope',index:0},{kind:'zzz'},{});
cases.push({kind:'zone',file:'server-copy/mods/DayZ-Expansion-Bundle/traderzones/World.json',radius:-5});
cases.push({kind:'zone',file:'server-copy/mods/DayZ-Expansion-Bundle/traderzones/World.json',position:[1,2]});
cases.push({kind:'zone',file:'../../etc/passwd',radius:5});
cases.push({kind:'market-price',className:'ammo_22',price:5,file:'../../x'});
const out=[];
for(const c of cases){const r=await mk(c);out.push([JSON.stringify(c).slice(0,90),r.s,(r.j?.error?.message||r.j?.message||r.j?.summary||'').slice(0,80)]);}
for(const o of out)console.log(o.join(' | '));
const raw=await call('POST','/api/proposals','{bad json');console.log('badjson',raw.s);
const list=await call('GET','/api/proposals');console.log('created proposals:',list.j.proposals.map(p=>p.id+':'+p.summary).join(' ; '));
