// Run from the repo root on the step 6c build branch (claude/fervent-curie-6e1udt), not main: node --import tsx docs/reviews/2026-12-11-step6c/second-reviewer-t2-slow-bin.ts
import { parseConfigBin } from '../../../packages/core/src/index';
const enc = new TextEncoder();
const u32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; };
const cat = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((a, x) => a + x.length, 0)); let k = 0; for (const x of p) { o.set(x, k); k += x.length; } return o; };
const cint = (n: number) => { const o: number[] = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return new Uint8Array(o); };
function build(M: number, N: number) {
  // B: M string props; A: N class entries all pointing to B
  const props: Uint8Array[] = []; for (let i = 0; i < M; i++) props.push(new Uint8Array([1, 0, 0x61, 0, 0]));
  const Bbody = cat(new Uint8Array([0]), cint(M), ...props);
  const headLen = 1 + cint(N).length + N * (1 + 2 + 4); // root: parent, count, 1 class entry "A"
  const rootLen = 1 + 1 + (1 + 2 + 4);
  const aOff = 16 + rootLen; const aLen = 1 + cint(N).length + N * (1 + 2 + 4);
  const bOff = aOff + aLen;
  const A = cat(new Uint8Array([0]), cint(N), ...Array.from({ length: N }, () => cat(new Uint8Array([0, 0x62, 0]), u32(bOff))));
  const root = cat(new Uint8Array([0]), cint(1), new Uint8Array([0, 0x41, 0]), u32(aOff));
  return cat(new Uint8Array([0, 0x72, 0x61, 0x50]), u32(0), u32(8), u32(0), root, A, Bbody);
}
for (const [M, N] of [[1000, 1000], [2000, 2000], [4000, 4000]]) {
  const b = build(M, N); const t = Date.now();
  let ok = true; try { parseConfigBin(b); } catch (e) { ok = false; console.log('FAILED, timing not valid:', (e as Error).message); }
  console.log(`${ok ? '' : 'FAILED '}M=${M} N=${N} bytes=${b.length} ms=${Date.now() - t}`);
}
