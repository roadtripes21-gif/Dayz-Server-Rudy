import { readFileSync, writeFileSync } from 'node:fs';
import { readPbo, bytesSource, parseConfigBin, parseConfigCpp } from './packages/core/src/index';
const r6 = (v: any): any => typeof v === 'number' ? (Number.isInteger(v) ? v : Math.round(v * 1e6) / 1e6) : Array.isArray(v) ? v.map(r6) : v;
const conv = (c: any): any => {
  const props: any = {}; for (const p of c.props.values()) props[p.name] = p.append ? ['+=', r6(p.value)] : r6(p.value);
  const kids: any[] = [], fwd: string[] = [];
  for (const k of c.children.values()) (k.external ? fwd.push(k.name) : kids.push(conv(k)));
  return { name: c.name, parent: c.parent ?? '', props, kids, fwd };
};
const [, , kind, src, out] = process.argv;
const bytes = new Uint8Array(readFileSync(src!));
let root;
if (kind === 'pbo') { const p = readPbo(bytesSource(bytes)); const e = p.findConfig()!; root = parseConfigBin(p.read(e)).root; }
else if (kind === 'bin') root = parseConfigBin(bytes).root;
else root = parseConfigCpp(new TextDecoder().decode(bytes)).root;
writeFileSync(out!, JSON.stringify(conv(root)));
