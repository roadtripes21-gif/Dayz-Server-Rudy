// Real-file invariants (no hard-coded counts: the owner will replace server-copy/ with the install files).
// These tests read server-copy/ and reference/ in place, read-only. They never write.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectFormat, profileBytes, tokenizeXml, parseJson, tokenizeLines, jsonNodeToValue } from '../src/index';
import { expectTiles } from './helpers';

const root = fileURLToPath(new URL('../../../', import.meta.url));
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const files = [...walk(join(root, 'server-copy')), ...walk(join(root, 'reference'))];

describe('real files: every file ends in a byte-identical round trip OR is flagged unsafe', () => {
  it('finds files to test', () => expect(files.length).toBeGreaterThan(0));

  const summary = { xmlOk: 0, xmlUnsafe: 0, jsonOk: 0, jsonUnsafe: 0, linesOk: 0, linesUnsafe: 0, other: 0 };
  for (const f of files) {
    const rel = relative(root, f);
    it(rel, () => {
      const buf = new Uint8Array(readFileSync(f));
      const prof = profileBytes(buf);
      expect(prof.byteLength).toBe(buf.length);
      const fmt = detectFormat(buf);
      if (fmt === 'xml') {
        const r = tokenizeXml(buf);
        if (r.ok) {
          expect(expectTiles(buf, r.tokens)).toBeNull(); // byte-identical tiling
          summary.xmlOk++;
        } else {
          expect(r.issues.length).toBeGreaterThan(0); // never "not ok" without a reason
          summary.xmlUnsafe++;
        }
      } else if (fmt === 'json') {
        const r = parseJson(buf);
        let oracle: unknown;
        let oracleOk = true;
        try {
          const text = new TextDecoder('utf-8', { fatal: true }).decode(buf); // strips a leading BOM
          oracle = JSON.parse(text);
        } catch {
          oracleOk = false;
        }
        if (r.ok) {
          expect(oracleOk).toBe(true); // we never accept what a real JSON parser rejects
          expect(expectTiles(buf, r.tokens)).toBeNull();
          expect(jsonNodeToValue(buf, r.root!)).toEqual(oracle);
          summary.jsonOk++;
        } else {
          expect(r.issues.length).toBeGreaterThan(0);
          summary.jsonUnsafe++;
        }
        if (!oracleOk) expect(r.ok).toBe(false);
      } else if (fmt === 'pipe-lines') {
        const r = tokenizeLines(buf);
        if (r.ok) {
          expect(expectTiles(buf, r.tokens)).toBeNull();
          summary.linesOk++;
        } else {
          expect(r.issues.length).toBeGreaterThan(0);
          summary.linesUnsafe++;
        }
      } else {
        summary.other++; // profile + hash only
      }
    });
  }
  it('prints a summary (information only)', () => {
    console.log('real-file tokenizer summary', JSON.stringify(summary));
  });
});
