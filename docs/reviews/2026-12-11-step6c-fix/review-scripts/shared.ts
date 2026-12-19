import { parseConfigBin } from '../../../../packages/core/src/index';
const enc=new TextEncoder(); const u32=(n:number)=>{const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,n,true);return b};
const z=(s:string)=>enc.encode(s+'\0'); const cat=(...p:Uint8Array[])=>{const o=new Uint8Array(p.reduce((a,b)=>a+b.length,0));let k=0;for(const x of p){o.set(x,k);k+=x.length}return o};
const body=(props:[string,number][])=>cat(z(''),new Uint8Array([props.length]),...props.flatMap(([n,v])=>[new Uint8Array([1,2]),z(n),(()=>{const b=new Uint8Array(4);new DataView(b.buffer).setInt32(0,v,true);return b})()]));
const mk=(order:string[])=>{
  const X=body([['v',1]]),Y=body([['w',2]]);
  const entLen=(n:string)=>1+n.length+1+4; const rootLen=1+1+order.reduce((a,n)=>a+entLen(n[0]!),0);
  const offX=16+rootLen, offY=offX+X.length;
  const ents=order.map(o=>cat(new Uint8Array([0]),z(o[0]!),u32(o[1]==='X'?offX:offY)));
  const root=cat(z(''),new Uint8Array([order.length]),...ents);
  return cat(new Uint8Array([0,0x72,0x61,0x50]),u32(0),u32(8),u32(0),root,X,Y);
};
const dump=(c:any)=>JSON.stringify([...c.children.values()].map((k:any)=>[k.name,[...k.props.keys()]]));
for(const o of [['AX','AY','BX'],['AX','BX','AY']]) console.log(o.join(','),dump(parseConfigBin(mk(o)).root));
