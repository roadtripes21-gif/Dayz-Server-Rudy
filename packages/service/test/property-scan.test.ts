// Stage 1 property test (fast-check) for the facts scan in the service: whatever bytes a mod's PBO or loose config holds, the scan reports
// them as rows (read, error, no-config) and never throws, and the facts built from what it did read never throw either.
// Tests only; fixed seed, bounded cases, throw-away folders (see packages/core/test/property-helpers.ts).
import { describe, it, expect, afterAll } from 'vitest';
import fc from 'fast-check';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { buildFacts } from '../../core/src';
import { buildPbo, rapify, SAMPLE_CPP, SAMPLE_TREE } from '../../core/test/mod-fixtures';
import { attempt, params } from '../../core/test/property-helpers';
import { scanMods } from '../src/facts/scan';

const made: string[] = [];
afterAll(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const put = (root: string, rel: string, data: Uint8Array | string) => { const p = join(root, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data); };

const bytes = fc.uint8Array({ maxLength: 300 });
const good = {
  pbo: buildPbo([{ name: 'config.cpp', data: SAMPLE_CPP }]),
  pboBin: buildPbo([{ name: 'config.bin', data: rapify(SAMPLE_TREE) }]),
  bin: rapify(SAMPLE_TREE),
};
/** A valid file, a valid file with a few bytes overwritten and cut short, or plain noise. */
const mangle = (valid: Uint8Array) => fc.oneof(
  { weight: 1, arbitrary: bytes },
  { weight: 2, arbitrary: fc.constant(valid) },
  { weight: 3, arbitrary: fc.tuple(fc.array(fc.tuple(fc.nat(valid.length - 1), fc.nat(255)), { maxLength: 4 }), fc.option(fc.nat(valid.length), { nil: undefined })).map(([e, cut]) => { const b = valid.slice(); for (const [i, v] of e) b[i] = v; return cut === undefined ? b : b.slice(0, cut); }) },
);

describe('property: the facts scan never throws on odd mod files', () => {
  it('a PBO, a PBO holding config.bin, a loose config.bin and a loose config.cpp, each arbitrary or damaged', () => {
    const seen = { read: 0, error: 0 };
    fc.assert(fc.property(mangle(good.pbo), mangle(good.pboBin), mangle(good.bin), fc.string({ maxLength: 120, unit: 'binary' }), (a, b, c, text) => {
      const root = mkdtempSync(join(tmpdir(), 'prop-scan-')); made.push(root);
      try {
        put(root, '@One/addons/a.pbo', a); put(root, '@Two/addons/b.pbo', b); put(root, '@Three/config.bin', c); put(root, '@Four/config.cpp', text);
        const r = attempt(() => scanMods([root]), []);
        if (!r.ok) throw r.error;
        for (const s of r.value.sources) { expect(['read', 'error', 'no-config']).toContain(s.status); if (s.status === 'error') { expect(s.error ?? '').not.toBe(''); seen.error++; } else if (s.status === 'read') seen.read++; }
        for (const m of r.value.mods) expect(['read', 'failed']).toContain(m.status);
        expect(attempt(() => buildFacts(r.value.configs), []).ok).toBe(true);
      } finally { rmSync(root, { recursive: true, force: true }); }
    }), params(60));
    expect(seen.read).toBeGreaterThan(10); expect(seen.error).toBeGreaterThan(10); // both outcomes happened
  });
});
