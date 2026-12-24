import { readFileSync } from 'node:fs';
import { readPbo, bytesSource, parseConfigBin, parseConfigCpp, ConfigError, PboError } from './packages/core/src/index';
let s = 20261211; const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const ri = (n: number) => Math.floor(r() * n);
const A = '/tmp/realfiles/mods/@nyheim/addons/', O = '/tmp/realfiles/other/';
const cfgOf = (f: string) => { const p = readPbo(bytesSource(new Uint8Array(readFileSync(A + f)))); return p.read(p.findConfig()!); };
const bins: [string, Uint8Array][] = [['CS_Skeleton', cfgOf('CS_Skeleton.pbo')], ['CS_Walls', cfgOf('CS_Walls.pbo')], ['CS_Military', cfgOf('CS_Military.pbo')], ['VenMK2', new Uint8Array(readFileSync(O + 'VenMK2_config.bin'))]];
const pboHead = new Uint8Array(readFileSync(A + 'CS_Skeleton.pbo')).slice(0, 30000);
const cpp = readFileSync(O + 'config.cpp', 'latin1');
const T = { runs: 0, ok: 0, plain: 0, crash: 0, slow: 0 }; const crashes = new Map<string, number>(); let maxMs = 0;
const go = (label: string, fn: () => void, typed: (e: unknown) => boolean) => {
  const t0 = performance.now(); T.runs++;
  try { fn(); T.ok++; } catch (e) { if (typed(e)) T.plain++; else { T.crash++; const k = label + ': ' + String(e).slice(0, 80); crashes.set(k, (crashes.get(k) ?? 0) + 1); } }
  const ms = performance.now() - t0; maxMs = Math.max(maxMs, ms); if (ms > 500) T.slow++;
};
const cfgErr = (e: unknown) => e instanceof ConfigError, pboErr = (e: unknown) => e instanceof PboError || e instanceof ConfigError;
const mutate = (src: Uint8Array): Uint8Array => {
  let b = src.slice(); const m = ri(5);
  if (m === 0) { for (let k = 0, n = 1 + ri(8); k < n; k++) b[ri(b.length)] = ri(256); }
  else if (m === 1) b = b.slice(0, ri(b.length));
  else if (m === 2) { for (let k = 0; k < 4; k++) b[ri(Math.min(b.length, 32))] = ri(256); }               // header
  else if (m === 3) { const p = ri(b.length); const len = ri(40); b.fill(r() < .5 ? 0 : 255, p, p + len); }
  else { const p = ri(b.length); b[p] ^= 1 << ri(8); b = b.slice(0, Math.max(1, b.length - ri(20))); }
  return b;
};
for (const [n, b] of bins) for (let i = 0; i < 900; i++) { const m = mutate(b); go('bin ' + n, () => { parseConfigBin(m); }, cfgErr); }
for (let i = 0; i < 600; i++) { const m = mutate(pboHead); go('pbo header', () => { const p = readPbo(bytesSource(m)); const e = p.findConfig(); if (e) parseConfigBin(p.read(e)); }, pboErr); }
const enc = new TextEncoder();
for (let i = 0; i < 300; i++) { const b = mutate(enc.encode(cpp.slice(0, 20000))); go('cpp', () => { parseConfigCpp(new TextDecoder('latin1').decode(b)); }, cfgErr); }
console.log(JSON.stringify(T), 'maxMs', Math.round(maxMs), [...crashes]);
if (T.crash) process.exit(1);
