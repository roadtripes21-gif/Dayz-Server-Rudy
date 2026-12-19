import { readPbo, bytesSource } from '/tmp/rv8/packages/core/src/index.ts';
const z = (s:string)=>[...Buffer.from(s,'latin1'),0];
const u32=(n:number)=>[n&255,(n>>8)&255,(n>>16)&255,(n>>>24)&255];
const mk=(val:string)=>Uint8Array.from([0, ...u32(0x56657273),...u32(0),...u32(0),...u32(0),...u32(0), ...z('prefix'),...z(val), 0, 0, ...u32(0),...u32(0),...u32(0),...u32(0),...u32(0)]);
for (const n of [100,1000,1100,5000]) { try { const p=readPbo(bytesSource(mk('x'.repeat(n)))); console.log('value length',n,'OK prefix len',p.prefix?.length);} catch(e){ console.log('value length',n,'FAILS:',(e as Error).message);} }
