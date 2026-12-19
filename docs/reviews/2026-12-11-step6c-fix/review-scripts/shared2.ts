import { parseConfigBin } from '../../../../packages/core/src/index';
const enc=new TextEncoder(); const u32=(n:number)=>{const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,n,true);return b};
const z=(s:string)=>enc.encode(s+'\0'); const cat=(...p:Uint8Array[])=>{const o=new Uint8Array(p.reduce((a,b)=>a+b.length,0));let k=0;for(const x of p){o.set(x,k);k+=x.length}return o};
const i32=(v:number)=>{const b=new Uint8Array(4);new DataView(b.buffer).setInt32(0,v,true);return b};
const propBody=(n:string,v:number)=>cat(z(''),new Uint8Array([1]),new Uint8Array([1,2]),z(n),i32(v));
const clsBody=(child:string,off:number)=>cat(z(''),new Uint8Array([1]),new Uint8Array([0]),z(child),u32(off));
// layout: header16 | root | X | Cv | Y | Cw
const order=['AX','BX','AY'];
const rootLen=1+1+order.length*(1+1+1+4);
const X_len=1+1+1+2+4, Cv_len=propBody('v',1).length, Y_len=X_len;
const offX=16+rootLen, offCv=offX+X_len, offY=offCv+Cv_len, offCw=offY+Y_len;
const ents=order.map(o=>cat(new Uint8Array([0]),z(o[0]!),u32(o[1]==='X'?offX:offY)));
const buf=cat(new Uint8Array([0,0x72,0x61,0x50]),u32(0),u32(8),u32(0),z(''),new Uint8Array([order.length]),...ents,clsBody('C',offCv),propBody('v',1),clsBody('C',offCw),propBody('w',2));
const r=parseConfigBin(buf).root;
for(const k of r.children.values()) console.log(k.name,[...k.children.values()].map((c:any)=>[c.name,[...c.props.keys()]]));
