import { readFileSync, readdirSync } from 'node:fs';
import { parseConfigCpp } from '../../../../packages/core/src/index';
const D='/tmp/realfiles/cpp/';
const conv=(c:any):any=>({n:c.name,p:c.parent,pr:[...c.props.values()].map((p:any)=>[p.name,p.append,p.value]),k:[...c.children.values()].map(conv)});
const count=(c:any):number=>1+[...c.children.values()].reduce((a:number,k:any)=>a+count(k),0);
let ok=0,fail=0,diff=0,tot=0;
for(const f of readdirSync(D)){
  const t=readFileSync(D+f,'latin1');
  let a:any,b:any;
  try{a=parseConfigCpp(t);ok++;tot+=count(a.root)-1}catch(e:any){fail++;console.log('FAIL',f,String(e.message).slice(0,120));continue}
  try{b=parseConfigCpp(t.replace(/\n/g,'\r\n'))}catch(e:any){diff++;console.log('CRLF FAIL',f,e.message);continue}
  if(JSON.stringify(conv(a.root))!==JSON.stringify(conv(b.root))){diff++;console.log('CRLF DIFF',f)}
  if(a.warnings?.length) console.log('warn',f,a.warnings.length,a.warnings[0])
}
console.log({ok,fail,diff,classes:tot});
