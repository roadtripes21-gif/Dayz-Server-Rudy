// Golden-file test (Stage 1, D-027) for the service's facts scan, using only the existing synthetic fixtures (no real mod files).
// Rewritten only by `node scripts/golden-update.mjs --confirm`. See packages/core/test/golden-helper.ts.
import { describe, it, afterAll } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { buildFacts } from '../../core/src';
import { buildPbo, rapify, SAMPLE_CPP, SAMPLE_TREE } from '../../core/test/mod-fixtures';
import { expectGolden, sha256 } from '../../core/test/golden-helper';
import { scanMods } from '../src/facts/scan';

const made: string[] = [];
afterAll(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const put = (root: string, rel: string, data: Uint8Array | string) => { const p = join(root, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data); };

describe('golden: the facts scan over a synthetic mods folder', () => {
  it('two mods (one PBO with config.cpp, one with config.bin) and one loose config', () => {
    const root = mkdtempSync(join(tmpdir(), 'golden-scan-')); made.push(root);
    put(root, '@Alpha/addons/alpha.pbo', buildPbo([{ name: 'config.cpp', data: SAMPLE_CPP }], { prefix: 'Alpha' }));
    put(root, '@Beta/addons/beta.pbo', buildPbo([{ name: 'config.bin', data: rapify(SAMPLE_TREE) }], { prefix: 'Beta' }));
    put(root, '@Gamma/config.cpp', 'class CfgWeapons { class Broken: { };');
    const s = scanMods([root]); const f = buildFacts(s.configs);
    expectGolden('service', 'scan-synthetic-mods', {
      mods: s.mods.map((m) => [m.mod, m.status, m.configFiles, m.reason ? 'has-reason' : null]),
      sources: s.sources.map((x) => [x.mod, x.sourceFile, x.status, x.classes, x.configHash ? sha256(x.configHash).slice(0, 12) : null, x.error ? 'has-error' : null]),
      notices: s.notices.length, droppedLoose: s.droppedLoose, multiConfig: s.multiConfig,
      facts: { items: f.items.length, mergedClasses: f.mergedClasses, chainCounts: f.chainCounts, entryHashes: f.items.map((i) => i.entryHash) },
    });
  });
});
