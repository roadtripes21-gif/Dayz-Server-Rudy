const {chromium}=require('playwright');
(async()=>{
const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:2560,height:1440}});const p=await ctx.newPage();
const errs=[];p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});p.on('pageerror',e=>errs.push('PAGEERR '+e.message));
let dialogs=[];p.on('dialog',async d=>{dialogs.push(d.type());await d.dismiss()});
await p.goto('http://127.0.0.1:4180/#/traders');await p.waitForSelector('role=tab');
console.log('title',await p.title());
await p.getByRole('tab',{name:'Prices'}).click();await p.waitForSelector('[data-testid^=price-]');
console.log('rows',await p.locator('[data-testid^=price-]').count());
// typing speed
const box=p.getByLabel('New price for ammo_22');
let t0=Date.now();await box.click();await p.keyboard.type('123456',{delay:0});
console.log('typed 6 chars ms',Date.now()-t0, 'val',await box.inputValue());
const meas=await p.evaluate(async()=>{const el=document.querySelector('input[aria-label="New price for ammo_22"]');const t=performance.now();for(let i=0;i<10;i++){const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(el,'1'+i);el.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>requestAnimationFrame(r));}return (performance.now()-t)/10});
console.log('avg ms per keystroke+frame (992 rows)',meas.toFixed(1));
// invalid inputs
for(const v of ['-5','1.5','abc','2147483648','９９','1e3',' 12 ','']){await box.fill(v);const bad=await p.locator('text=Use a whole number from 0 to').count();const btn=await p.getByRole('button',{name:/Send/}).isDisabled();console.log(JSON.stringify(v),'badtext',bad,'sendDisabled',btn)}
await box.fill('88');
// leave via sidebar
await p.getByRole('link',{name:'Economy'}).click();console.log('dialog after sidebar:',await p.getByRole('dialog').count(), await p.getByRole('dialog').innerText().catch(()=>''));
await p.keyboard.press('Escape');console.log('after Esc dialog',await p.getByRole('dialog').count(),'hash',await p.evaluate(()=>location.hash));
// ctrl-click
const [pg]=await Promise.all([ctx.waitForEvent('page',{timeout:3000}).catch(()=>null),p.getByRole('link',{name:'Economy'}).click({modifiers:['Control']})]);
console.log('ctrl-click new page:',!!pg,'dialog now',await p.getByRole('dialog').count(), 'hash',await p.evaluate(()=>location.hash));
if(pg)await pg.close();
await p.keyboard.press('Escape');
// Global sell absurd
await p.getByLabel('Global sell percentage').fill('750');console.log('global 750 send disabled?',await p.getByRole('button',{name:/Send/}).isDisabled(),'jobs text',await p.locator('.selected-line').innerText().catch(()=>''));
await p.getByLabel('Global sell percentage').fill('-1');console.log('global -1 bad text',await p.locator('text=Use a plain number from 0 up').count());
await p.getByLabel('Global sell percentage').fill('7,5');console.log('global 7,5 bad',await p.locator('text=Use a plain number from 0 up').count());
await p.getByLabel('Global sell percentage').fill('75');
// currency
const cur=p.getByLabel('New price for expansionbanknotehryvnia');await cur.scrollIntoViewIfNeeded();await cur.fill('2');
console.log('currency row text:',(await p.locator('[data-testid=price-expansionbanknotehryvnia]').innerText()).replace(/\n+/g,' | '));
// bulk percent
await box.fill('');await cur.fill('');
const pb=p.getByLabel('Price adjustment %');
for(const v of ['120','abc','-5','100000','0','99999']){await pb.fill(v);console.log('bulk',v,'| bad',await p.locator('text=Use a whole number, such as 120').count(),'| cannot summary',(await p.locator('[data-testid=bulk-cannot] summary').innerText().catch(()=>'none')))}
await pb.fill('120');await p.getByRole('button',{name:/Put \d+ new price/}).click();
console.log('after bulk:',await p.locator('.selected-line').innerText(), 'dirty rows',await p.locator('tr.pick').count());
// double click send
const send=p.getByRole('button',{name:/^Send/});
await send.dblclick();await p.waitForTimeout(800);
console.log('banner',await p.locator('[data-testid=sent-banner]').innerText().catch(()=>'none'));
console.log('console errors',errs.slice(0,5),'native dialogs',dialogs);
await b.close();})().catch(e=>{console.error('FAIL',e.message);process.exit(1)});
