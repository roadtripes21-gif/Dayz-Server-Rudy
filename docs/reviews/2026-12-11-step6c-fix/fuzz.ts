// Step 6c-fix fuzz (seed 20261211). Run from the repo root: node --import tsx docs/reviews/2026-12-11-step6c-fix/fuzz.ts
// Inputs are SYNTHETIC. Checks: no crash that is not a plain ConfigError/PboError, nothing slower than 0.5 s.
import { parseConfigCpp, parseConfigBin, readPbo, bytesSource, ConfigError, PboError } from '../../../packages/core/src/index';
import { rapify, sharedBodyBin, doublingChainBin, sharedLeakBin, sharedChildBin, mergeBombBin, buildPbo, SAMPLE_CPP, SAMPLE_TREE } from '../../../packages/core/test/mod-fixtures';
let s = Number(process.env.FUZZ_SEED ?? 20261211); const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32; const ri = (n: number) => Math.floor(r() * n);
const T = { runs: 0, ok: 0, refused: 0, crash: 0, slow: 0 }; const bad = new Set<string>(); let maxMs = 0;
const go = (label: string, fn: () => void) => {
  const t0 = performance.now(); T.runs++;
  try { fn(); T.ok++; } catch (e) { if (e instanceof ConfigError || e instanceof PboError) { T.refused++; if (!e.message || /undefined|\[object/.test(e.message)) bad.add(label + ' unplain: ' + e.message); } else { T.crash++; bad.add(label + ': ' + String(e).slice(0, 80)); } }
  const ms = performance.now() - t0; maxMs = Math.max(maxMs, ms); if (ms > 500) { T.slow++; bad.add(label + ' slow ' + Math.round(ms)); }
};
const cppSeeds = [
  SAMPLE_CPP,
  'class CfgWeapons {\r\n  class A: B {\r\n    x = 1;\r\n    y[] = {"a",{1,2}};\r\n    z[] += {3};\r\n    w[] -= {4};\r\n  };\r\n  class C;\r\n};\r\n',
  '#define M(x) \\\r\n class Junk { };\r\nM(Foo)\r\nclass CfgVehicles { class V { a = 1; }; M(Bar) { x = 1; }; };\n',
  'class A { v[] = {{{{{{{{{{{{{{{{1}}}}}}}}}}}}}}}}; w[] -= {1}; };',
];
const alpha = 'class{}[]=;:+-"\\#/*\n\r\t 0123456789.eEx_abc$(),';
for (let i = 0; i < 15000; i++) {
  let t = cppSeeds[i % cppSeeds.length]!.split(''); const n = ri(8);
  for (let k = 0; k < n; k++) { const p = ri(t.length + 1); const m = r(); if (m < .4) t.splice(p, 1); else if (m < .8) t.splice(p, 0, alpha[ri(alpha.length)]!); else t.splice(p, 0, ...(['\r\n', '\\\r\n', '[]-=', 'M(', '{{{{', '}}}}'][ri(6)]!).split('')); }
  if (i % 50 === 0) t = (['x'.repeat(100000), '{'.repeat(5000), 'a[]={'.repeat(3000), '\\\n'.repeat(20000), 'class A{'.repeat(3000)][ri(5)]!).split('');
  const txt = t.join(''); go('cpp', () => { parseConfigCpp(txt); });
}
const binSeeds: Uint8Array[] = [rapify(SAMPLE_TREE), sharedBodyBin(5, 20), sharedBodyBin(60, 60), doublingChainBin(12), sharedLeakBin(['AX', 'AY', 'BX']), sharedChildBin(['AX', 'BX', 'AY']), mergeBombBin(300)];
const mutate = (src: Uint8Array): Uint8Array => { let b = src.slice(); const m = ri(5);
  if (m === 0) { for (let k = 0, n = 1 + ri(8); k < n; k++) b[ri(b.length)] = ri(256); } else if (m === 1) b = b.slice(0, ri(b.length));
  else if (m === 2) { for (let k = 0; k < 4; k++) b[ri(Math.min(b.length, 32))] = ri(256); } else if (m === 3) { const p = ri(b.length); b.fill(r() < .5 ? 0 : 255, p, p + ri(40)); }
  else { const p = ri(b.length); b[p] ^= 1 << ri(8); b = b.slice(0, Math.max(1, b.length - ri(20))); } return b; };
for (let i = 0; i < 8000; i++) { const m = mutate(binSeeds[i % binSeeds.length]!); go('bin', () => { parseConfigBin(m); }); }
for (let i = 0; i < 4000; i++) { const raw = new Uint8Array(ri(200)).map(() => ri(256)); if (raw.length > 16 && i % 2) raw.set([0, 0x72, 0x61, 0x50, 0, 0, 0, 0, 8, 0, 0, 0], 0); go('bin-random', () => { parseConfigBin(raw); }); }
const pboSeeds = [buildPbo([{ name: 'config.cpp', data: SAMPLE_CPP }], { prefix: 'x\\y', props: [['a', 'b'], ['c', 'd']] }), buildPbo([{ name: 'config.bin', data: rapify(SAMPLE_TREE) }, { name: 'a.paa', data: 'zz' }], { checksum: true })];
for (let i = 0; i < 6000; i++) { const m = mutate(pboSeeds[i % 2]!); go('pbo', () => { const p = readPbo(bytesSource(m)); const e = p.findConfig(); if (e) { const d = p.read(e); if (e.name.toLowerCase().endsWith('.bin')) parseConfigBin(d); else parseConfigCpp(new TextDecoder().decode(d)); } }); }
console.log(JSON.stringify(T), 'maxMs', Math.round(maxMs), [...bad].slice(0, 8));
if (T.crash || T.slow || bad.size) process.exit(1);
