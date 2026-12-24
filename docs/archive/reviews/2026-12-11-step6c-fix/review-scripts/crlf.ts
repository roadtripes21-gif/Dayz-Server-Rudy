import { readFileSync, readdirSync } from 'node:fs';
import { parseConfigCpp } from '../../../../packages/core/src/index';
let s=77;const r=()=>(s=(Math.imul(s,1664525)+1013904223)>>>0)/2**32;const ri=(n:number)=>Math.floor(r()*n);
const conv=(c:any):any=>({n:c.name,p:c.parent,pr:[...c.props.values()].map((p:any)=>[p.name,p.append,p.value]),k:[...c.children.values()].map(conv)});
const files=readdirSync('/tmp/realfiles/cpp').map(f=>readFileSync('/tmp/realfiles/cpp/'+f,'latin1'));
let same=0,bothErr=0,mismatch=0,slow=0;const ex:string[]=[];
const alpha='{};=[]\\\n#"/*+-(),:';
for(let i=0;i<6000;i++){let t=files[ri(files.length)]!.slice(0,3000);for(let k=0,n=1+ri(6);k<n;k++){const p=ri(t.length);t=ri(3)===0?t.slice(0,p)+t.slice(p+1+ri(5)):t.slice(0,p)+alpha[ri(alpha.length)]+t.slice(p)}
 const run=(x:string)=>{const a=Date.now();try{return JSON.stringify(conv(parseConfigCpp(x).root))}catch(e:any){return 'ERR:'+String(e.message).replace(/line \d+/,'')}finally{if(Date.now()-a>500)slow++}};
 const a=run(t),b=run(t.replace(/\n/g,'\r\n'));
 if(a===b){a.startsWith('ERR')?bothErr++:same++}else{mismatch++;if(ex.length<3)ex.push(...(()=>{let k=0;while(a[k]===b[k])k++;return [a.slice(Math.max(0,k-60),k+60),b.slice(Math.max(0,k-60),k+60)]})())}}
console.log({same,bothErr,mismatch,slow,ex});
