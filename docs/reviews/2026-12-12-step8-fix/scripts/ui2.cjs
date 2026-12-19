const {chromium}=require('playwright');
(async()=>{
const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:2560,height:1440}});const p=await ctx.newPage();
const errs=[];p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});p.on('pageerror',e=>errs.push('PAGEERR '+e.message));
await p.goto('http://127.0.0.1:4180/#/traders');await p.waitForSelector('role=tab');
await p.getByRole('tab',{name:'Prices'}).click();await p.waitForSelector('[data-testid^=price-]');
const pb=p.getByLabel('Price adjustment %');
const row=async(n)=>(await p.locator(`[data-testid=price-${n}]`).innerText()).replace(/\s+/g,' ');
for(const v of ['110','100','0','1','99999']){await pb.fill(v);await p.waitForTimeout(300);
 console.log('PCT',v,'| button:',await p.getByRole('button',{name:/Put/}).innerText(),'| cannot:',await p.locator('[data-testid=bulk-cannot] summary').innerText().catch(()=>'none'));
 if(v==='110'){for(const n of ['ammo_22','fal','expansionbanknotehryvnia','expansion_ammo_taser'])console.log('  ',await row(n));}
 if(v==='0'||v==='99999')console.log('  ',await row('ammo_22'));
}
await pb.fill('110');await p.getByRole('button',{name:/Put/}).click();
console.log('after apply:',await p.locator('.selected-line').innerText(),'| ammo_22 box',await p.getByLabel('New price for ammo_22',{exact:true}).inputValue(),'| fal box',await p.getByLabel('New price for fal',{exact:true}).inputValue());
// banknote typed
const cur=p.getByLabel('New price for expansionbanknotehryvnia');await cur.scrollIntoViewIfNeeded();await cur.fill('3');console.log('currency row:',await row('expansionbanknotehryvnia'));
// global sell
const g=p.getByLabel('Global sell percentage');for(const v of ['100','100.5','101','65']){await g.fill(v);console.log('global',v,'warn',await p.locator('text=Above 100 pays players').count())}
await g.fill('101');
// clear and send just currency+global to see notes in proposals
await p.getByLabel('New price for ammo_22',{exact:true}).fill('');
await b.close();
console.log('console errors',errs.slice(0,3));})().catch(e=>{console.error('FAIL',e.message);process.exit(1)});
