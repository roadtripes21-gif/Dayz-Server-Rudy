// Run from the repo root on the step 6c build branch (claude/fervent-curie-6e1udt), not main: node --import tsx docs/reviews/2026-12-11-step6c/fuzz.ts
import { parseConfigCpp, parseConfigBin, readPbo, bytesSource, ConfigError, PboError } from '../../../packages/core/src/index';
let s = 20261211; const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const bad: string[] = []; let refused = 0, ok = 0, slow = 0;
const seeds = ['class CfgWeapons { class A: B { x = 1; y[] = {"a",{1,2}}; z[] += {3}; }; class C; };', 'a=1;', ''];
const alpha = 'class{}[]=;:+-"\\#/*\n\r\t 0123456789.eEx_abc$(),';
for (let i = 0; i < 20000; i++) {
  let t = seeds[i % 3]!.split('');
  const n = Math.floor(r() * 6);
  for (let k = 0; k < n; k++) { const p = Math.floor(r() * (t.length + 1)); if (r() < .5) t.splice(p, 1); else t.splice(p, 0, alpha[Math.floor(r() * alpha.length)]!); }
  if (i % 50 === 0) t = (r() < .5 ? 'x'.repeat(100000) : '{'.repeat(5000)).split('');
  const t0 = Date.now();
  try { parseConfigCpp(t.join('')); ok++; } catch (e) { if (e instanceof ConfigError) refused++; else bad.push('cpp:' + String(e).slice(0, 60)); }
  if (Date.now() - t0 > 500) slow++;
}
for (let i = 0; i < 20000; i++) {
  const len = Math.floor(r() * 200); const b = new Uint8Array(len); for (let k = 0; k < len; k++) b[k] = Math.floor(r() * 256);
  if (len > 16 && i % 2) { b.set([0, 0x72, 0x61, 0x50, 0, 0, 0, 0, 8, 0, 0, 0], 0); }
  try { parseConfigBin(b); ok++; } catch (e) { if (e instanceof ConfigError) refused++; else bad.push('bin:' + String(e).slice(0, 60)); }
  try { readPbo(bytesSource(b)); ok++; } catch (e) { if (e instanceof PboError) refused++; else bad.push('pbo:' + String(e).slice(0, 60)); }
}
console.log({ ok, refused, slow, nonTyped: [...new Set(bad)].length, sample: [...new Set(bad)].slice(0, 5) });
if (bad.length) process.exit(1);
