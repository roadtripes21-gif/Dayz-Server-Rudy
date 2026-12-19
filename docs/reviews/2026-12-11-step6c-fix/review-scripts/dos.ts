import { parseConfigBin } from '../../../../packages/core/src/index';
const enc=new TextEncoder();const u32=(n:number)=>{const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,n,true);return b};
const z=(s:string)=>enc.encode(s+'\0');const cat=(...p:Uint8Array[])=>{const o=new Uint8Array(p.reduce((a,b)=>a+b.length,0));let k=0;for(const x of p){o.set(x,k);k+=x.length}return o};
const cint=(n:number)=>{const o:number[]=[];do{let b=n&0x7f;n>>>=7;if(n)b|=0x80;o.push(b)}while(n);return new Uint8Array(o)};
for(const N of [2000,4000,8000]){
 const props=Array.from({length:N},(_,i)=>cat(new Uint8Array([1,2]),z('p'+i),u32(i)));
 const Bb=cat(z(''),cint(N),...props);
 const ents=Array.from({length:N},()=>cat(new Uint8Array([0]),z('b'),u32(0)));
 const Alen=1+cint(N).length+ents.reduce((a,e)=>a+e.length,0);
 const rootLen=1+1+(1+2+4);const aOff=16+rootLen,bOff=aOff+Alen;
 const A=cat(z(''),cint(N),...ents.map(()=>cat(new Uint8Array([0]),z('b'),u32(bOff))));
 const root=cat(z(''),cint(1),new Uint8Array([0,0x41,0]),u32(aOff));
 const buf=cat(new Uint8Array([0,0x72,0x61,0x50]),u32(0),u32(8),u32(0),root,A,Bb);
 const t=Date.now();try{parseConfigBin(buf);console.log(N,buf.length,'bytes',Date.now()-t,'ms')}catch(e:any){console.log(N,'ERR',e.message)}
}
