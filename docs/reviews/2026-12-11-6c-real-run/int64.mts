import { parseConfigBin } from '/tmp/rv8/packages/core/src/index.ts';
const hdr = [0,0x72,0x61,0x50, 0,0,0,0, 8,0,0,0, 0,0,0,0];
const z = (s:string)=>[...Buffer.from(s,'latin1'),0];
const i64 = (n:bigint)=>[...Buffer.alloc(8).fill(0).map((_,i)=>Number((n>>BigInt(8*i))&0xffn))];
const scalar = Uint8Array.from([...hdr, 0, 1, 1,6,...z('big'),...i64(5000000000n), 0,0,0,0]);
const arr = Uint8Array.from([...hdr, 0, 1, 2,...z('arr'),2, 2,...[7,0,0,0], 6,...i64(1n), 0,0,0,0]);
for (const [n,b] of [['scalar',scalar],['array element',arr]] as const) { try { const r=parseConfigBin(b); console.log(n,'OK',[...r.root.props.values()].map(p=>JSON.stringify(p.value))); } catch(e){ console.log(n,'FAILS:',(e as Error).message);} }
