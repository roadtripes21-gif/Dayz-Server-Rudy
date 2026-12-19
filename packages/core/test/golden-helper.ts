// Golden-file helper (Stage 1, tooling D-027). Test-only.
// A golden file holds the expected summary of parsing one existing file. Rules:
//  - a golden file is written ONLY when the explicit command is run on purpose:  node scripts/golden-update.mjs --confirm
//    (that sets STUDIO_GOLDEN_UPDATE=1). A normal test run never writes anything: a missing or different golden file is a test failure.
//  - the only place this helper can write is a `test/golden` folder under packages/. It refuses any other path, and it never touches server-copy/ or reference/.
//  - inputs are read only, from files already in the repo (server-copy/, reference/ and the tests' own fixtures).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
export const UPDATING = process.env.STUDIO_GOLDEN_UPDATE === '1';
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
/** Frozen copies of the server-copy/ files the golden tests use (Stage 1b, F-104). The live working copy is never read. */
export const SNAPSHOTS = join(repoRoot, 'packages', 'core', 'test', 'golden', 'inputs');
/** Reads an input file (read only) and returns its bytes plus the sha256 and size that the golden file records.
 *  A server-copy/ path is read from its frozen snapshot (same path under golden/inputs/), because Studio edits the live files and the owner will replace them;
 *  the golden file still records the original path. A reference/ path is read in place (read-only reference). Any other path is refused. */
export function readInput(rel: string): { buf: Uint8Array; input: { file: string; bytes: number; sha256: string } } {
  if (!rel.startsWith('server-copy/') && !rel.startsWith('reference/')) throw new Error(`golden input outside server-copy/ and reference/: ${rel}`);
  const buf = new Uint8Array(readFileSync(rel.startsWith('server-copy/') ? join(SNAPSHOTS, rel) : join(repoRoot, rel)));
  return { buf, input: { file: rel, bytes: buf.length, sha256: sha256(buf) } };
}
/** Counts the values of a list, sorted by name, as a plain object (stable in JSON). */
export function tally(xs: Iterable<string>): Record<string, number> {
  const m = new Map<string, number>(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return Object.fromEntries([...m].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)));
}
/** Compares `actual` with packages/<pkg>/test/golden/<name>.json (or rewrites it when the explicit update command is running). */
export function expectGolden(pkg: 'core' | 'service', name: string, actual: unknown): void {
  const dir = resolve(repoRoot, 'packages', pkg, 'test', 'golden');
  const file = resolve(dir, `${name}.json`);
  if (!file.startsWith(dir + sep) || !/^[a-z0-9-]+$/.test(name)) throw new Error(`refusing to use golden path ${file}`);
  const text = JSON.stringify(actual, null, 2) + '\n';
  if (UPDATING) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); return; }
  if (!existsSync(file)) throw new Error(`Golden file missing: ${file}. It is never created by a normal test run. To create it on purpose, run: node scripts/golden-update.mjs --confirm`);
  // first: was the input file itself changed (for example server-copy/ replaced by the install files)? Say so plainly, before any diff of the summary
  const stored = JSON.parse(readFileSync(file, 'utf8')) as { input?: { file: string; sha256: string }; inputs?: { file: string; sha256: string }[] };
  const now = actual as typeof stored;
  const pairs = [...(now.input ? [now.input] : []), ...(now.inputs ?? [])];
  const was = [...(stored.input ? [stored.input] : []), ...(stored.inputs ?? [])];
  for (const p of pairs) { const w = was.find((x) => x.file === p.file); if (w && w.sha256 !== p.sha256) throw new Error(`Golden "${name}": the input file changed (${p.file}). It is not a parser fault yet. Look at the new file; if the change is intended, run: node scripts/golden-update.mjs --confirm`); }
  // compare as parsed JSON so a line-ending difference in the stored file cannot matter; the message names the update command
  expect(JSON.parse(text), `golden "${name}" differs. If the change is intended, review it and run: node scripts/golden-update.mjs --confirm`).toEqual(JSON.parse(readFileSync(file, 'utf8')));
}
