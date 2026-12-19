// Step 6d mutation check. Run from the project folder: node docs/records/step6d-mutations.mjs
// Each mutation breaks one rule in the reader's source, runs the 6d tests (and the reader tests they sit beside), and expects at least one failure.
// The file is restored after each run, even if the run fails. Needs a clean working tree for the files it touches (it checks).
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const FILES = ['packages/core/src/pbo.ts', 'packages/core/src/config.ts', 'packages/core/src/facts.ts', 'packages/service/src/facts/scan.ts', 'packages/service/src/facts/run.ts'];
const dirty = execFileSync('git', ['status', '--porcelain', '--', ...FILES], { encoding: 'utf8' }).trim();
if (dirty) { console.error('The reader files have uncommitted changes; commit them first.\n' + dirty); process.exit(2); }
const TESTS = ['packages/core/test/step6d.test.ts', 'packages/core/test/pbo.test.ts', 'packages/core/test/config.test.ts', 'packages/service/test/facts-6d.test.ts', 'packages/service/test/facts.test.ts'];

const M = [
  ['M1 stop reading nested configs (only the root config is listed)', 'packages/core/src/pbo.ts', "const dir = parts.join('/').toLowerCase();", "const dir = parts.join('/').toLowerCase(); if (dir !== '') continue;"],
  ['M2 drop the per-PBO config cap', 'packages/service/src/facts/scan.ts', 'const found = pbo.findConfigs(maxConfigs);', 'const found = pbo.findConfigs(1e9);'],
  ['M3 drop the total decoded-bytes cap per PBO', 'packages/service/src/facts/scan.ts', 'if (spent + declared > maxBytes) {', 'if (false) {'],
  ['M4 drop the size guard on decompression (declared size over the cap)', 'packages/core/src/pbo.ts', 'if (originalSize > maxBytes) bad(', 'if (false) bad('],
  ['M5 drop the impossible-size check (declared size far beyond what the input can hold)', 'packages/core/src/pbo.ts', 'if (originalSize > data.length * 9) bad(', 'if (false) bad('],
  ['M6 treat a reference before the start as an error', 'packages/core/src/pbo.ts', 'out[pos] = from >= 0 ? out[from]! : 0x20;', "if (from < 0) bad('reference before the start'); out[pos] = out[from]!;"],
  ['M7 ignore the checksum', 'packages/core/src/pbo.ts', "if (stored !== sum) bad(", 'if (false) bad('],
  ['M8 use the signed checksum', 'packages/core/src/pbo.ts', 'sum = (sum + out[i]!) >>> 0;', 'sum = (sum + (out[i]! << 24 >> 24)) >>> 0;'],
  ['M9 treat subtype 6 as 4 bytes', 'packages/core/src/config.ts', 'this.need(8); const v = this.dv.getBigInt64(this.pos, true); this.pos += 8;', 'this.need(4); const v = BigInt(this.dv.getInt32(this.pos, true)); this.pos += 4;'],
  ['M10 always return a number for subtype 6 (lose precision)', 'packages/core/src/config.ts', 'return v >= -MAX_SAFE_BIG && v <= MAX_SAFE_BIG ? Number(v) : { raw: v.toString() };', 'return Number(v);'],
  ['M11 ignore the value "obfuscated"', 'packages/core/src/pbo.ts', "if (value.trim().toLowerCase() === 'obfuscated') throw", "if (false) throw"],
  ['M12 a long header text is damaged, not protected', 'packages/core/src/pbo.ts', "if (inHeader) throw new PboError('protected', PROTECTED_MESSAGE); throw new PboError('damaged', `A name in the entry table never ends", "throw new PboError('damaged', `A name in the entry table never ends"],
  ['M13 revert the lookup order (no step through other configs of the same PBO)', 'packages/core/src/facts.ts', 'else if (samePbo.length === 1) next = samePbo[0];\n      else if (samePbo.length > 1) amb = [cur.mod];', ''],
  ['M14 guess between several definitions in the same PBO (take the first)', 'packages/core/src/facts.ts', 'else if (samePbo.length > 1) amb = [cur.mod];', 'else if (samePbo.length > 1) next = samePbo[0];'],
  ['M15 config.cpp wins over config.bin in a folder', 'packages/core/src/pbo.ts', "(file === 'config.bin' && !cur.name.toLowerCase().endsWith('config.bin'))", "(file === 'config.cpp' && !cur.name.toLowerCase().endsWith('config.cpp'))"],
  ['M16 summary: always say "in several mods"', 'packages/service/src/facts/run.ts', 'if (f.ambiguousMods?.length === 1) inOne.set', 'if (false) inOne.set'],
  ['M17 compressed entries are read as plain bytes (no decoding)', 'packages/core/src/pbo.ts', 'return lzssDecompress(src.read(entry.offset, entry.size), entry.originalSize,', 'return src.read(entry.offset, entry.size); lzssDecompress(src.read(entry.offset, entry.size), entry.originalSize,'],
];

let missed = 0;
for (const [name, file, from, to] of M) {
  const orig = readFileSync(file, 'utf8'); const crlf = orig.includes('\r\n'); const text = orig.replace(/\r\n/g, '\n');
  if (!text.includes(from)) { console.log(`?? ${name}: the text to break was not found in ${file}`); missed++; continue; }
  writeFileSync(file, (text.replace(from, to)).replace(/\n/g, crlf ? '\r\n' : '\n'));
  let out = '';
  try { execFileSync('npx', ['vitest', 'run', ...TESTS], { encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'pipe'] }); out = 'PASSED'; }
  catch (e) { out = String(e.stdout ?? '') + String(e.stderr ?? ''); }
  finally { writeFileSync(file, orig); }
  const failed = out !== 'PASSED' ? (/Tests\s+(\d+) failed/.exec(out)?.[1] ?? 'some') : 0;
  if (out === 'PASSED') { console.log(`NOT CAUGHT  ${name}`); missed++; } else console.log(`caught (${failed} failed)  ${name}`);
}
console.log(missed ? `\n${missed} mutation(s) not caught` : `\nAll ${M.length} mutations caught`);
process.exit(missed ? 1 : 0);
