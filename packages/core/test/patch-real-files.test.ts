// Patchers against the real files, read-only, in memory (nothing is ever written to disk).
// Assertions are invariants, never counts (the owner will swap server-copy/ for the install files).
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseTypes, planTypesChanges, proposeNominal, applyEdits, verifyEdits, tokenizeXml, parseMarketCategory, planFixedPrice,
  parseJson, jsonNodeToValue, parseTradersMap, planTraderPosition, parseMarketSettings, planGlobalSellPercent, ceilDiv,
} from '../src/index';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const walk = (d: string, o: string[] = []): string[] => {
  for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p, o); else o.push(p); }
  return o;
};
const all = [...walk(join(root, 'server-copy')), ...walk(join(root, 'reference'))];
const read = (f: string) => new Uint8Array(readFileSync(f));
const executed = { types: 0, market: 0, settings: 0, map: 0 }; // guards against vacuous passes
const typesFiles = all.filter((f) => /types[^/]*\.xml$/i.test(f) && !/spawnabletypes/i.test(f));

describe('types.xml and mod types files (real, in memory)', () => {
  for (const f of typesFiles) {
    it(relative(root, f), () => {
      const buf = read(f);
      const d = parseTypes(buf);
      if (!d.ok) { expect(d.issues.length).toBeGreaterThan(0); return; }
      const names = new Map<string, number>();
      for (const e of d.entries) names.set(e.name, (names.get(e.name) ?? 0) + 1);
      for (const e of d.entries) if ((names.get(e.name) ?? 0) > 1) expect(e.locked).toBe('duplicate-name'); // lock the entry, not the file
      const editable = d.entries.filter((e) => !e.locked);
      for (const e of editable) {
        expect(Number.isInteger(e.nominal!.value) && Number.isInteger(e.min!.value)).toBe(true);
      }
      // minimum rule invariants for several new nominals, over all editable entries (including min > nominal cases)
      for (const e of editable) {
        for (const nn of [0, 1, 7, 100, 999]) {
          const p = proposeNominal(e, nn);
          expect(p.newMin).toBeGreaterThanOrEqual(0);
          expect(p.newMin).toBeLessThanOrEqual(nn);
          if (e.nominal!.value > 0 && nn > 0 && e.min!.value <= e.nominal!.value) {
            // exact cross-multiplication property of "keep the ratio, round up"
            const lhs = BigInt(p.newMin) * BigInt(e.nominal!.value);
            const rhs = BigInt(e.min!.value) * BigInt(nn);
            expect(lhs >= rhs).toBe(true);
            if (p.newMin > 0) expect((BigInt(p.newMin) - 1n) * BigInt(e.nominal!.value) < rhs).toBe(true);
          }
        }
      }
      // one real edit in memory: only that entry's two numbers change, all other bytes identical
      const target = editable.find((e) => e.nominal!.value > 0);
      if (!target) return;
      const p = proposeNominal(target, target.nominal!.value + 3);
      const plan = planTypesChanges(d, [{ name: target.name, nominal: p.newNominal, min: p.newMin }]);
      expect(plan.errors).toEqual([]);
      const out = applyEdits(buf, plan.edits);
      expect(verifyEdits(buf, out, plan.edits)).toBeNull();
      expect(tokenizeXml(out).ok).toBe(true);
      executed.types++;
      const after = parseTypes(out);
      expect(after.entries.length).toBe(d.entries.length);
      for (let i = 0; i < d.entries.length; i++) {
        const a = d.entries[i]!; const b = after.entries[i]!;
        expect(b.name).toBe(a.name);
        if (a.name === target.name && a === target) {
          expect(b.nominal!.value).toBe(p.newNominal);
          expect(b.min!.value).toBe(p.newMin);
        } else {
          expect(b.nominal?.value).toBe(a.nominal?.value);
          expect(b.min?.value).toBe(a.min?.value);
        }
      }
      expect(out[0] === buf[0]).toBe(true); // BOM/first byte preserved
    });
  }
  it('ceilDiv is used consistently (sanity)', () => expect(ceilDiv(10n, 3n)).toBe(4n));
});

describe('Expansion market category files (real, in memory)', () => {
  const jsonFiles = all.filter((f) => f.endsWith('.json') && /[/\\]Market[/\\]/.test(f));
  for (const f of jsonFiles) {
    it(relative(root, f), () => {
      const buf = read(f);
      const d = parseMarketCategory(buf);
      if (!d.ok) { expect(d.issues.length).toBeGreaterThan(0); return; }
      const editable = d.items.filter((i) => !i.locked);
      if (editable.length === 0) return;
      const t = editable[0]!;
      const plan = planFixedPrice([d], t.className, 12345);
      expect(plan.errors).toEqual([]);
      const out = applyEdits(buf, plan.edits[0]?.edits ?? []);
      expect(verifyEdits(buf, out, plan.edits[0]?.edits ?? [])).toBeNull();
      const before = jsonNodeToValue(buf, parseJson(buf).root!) as any;
      const after = jsonNodeToValue(out, parseJson(out).root!) as any;
      const idx = before.Items.findIndex((i: any) => i.ClassName === t.className);
      expect(after.Items[idx].MinPriceThreshold).toBe(12345);
      expect(after.Items[idx].MaxPriceThreshold).toBe(12345);
      after.Items[idx].MinPriceThreshold = before.Items[idx].MinPriceThreshold;
      after.Items[idx].MaxPriceThreshold = before.Items[idx].MaxPriceThreshold;
      expect(after).toEqual(before);
      executed.market++;
    });
  }
  it('MarketSettings global sell percentage edits only that number (real file, in memory)', () => {
    const f = all.find((x) => /MarketSettings\.json$/.test(x) && /server-copy/.test(x));
    if (!f) return;
    const buf = read(f);
    const d = parseMarketSettings(buf);
    if (!d.ok) { expect(d.issues.length).toBeGreaterThan(0); return; }
    const plan = planGlobalSellPercent(d, 65);
    const out = applyEdits(buf, plan.edits);
    expect(verifyEdits(buf, out, plan.edits)).toBeNull();
    const a = jsonNodeToValue(buf, parseJson(buf).root!) as any;
    const b = jsonNodeToValue(out, parseJson(out).root!) as any;
    expect(b.SellPricePercent).toBe(65);
    b.SellPricePercent = a.SellPricePercent;
    expect(b).toEqual(a);
    executed.settings++;
  });
});

describe('traders.map (real reference file, in memory)', () => {
  const f = join(root, 'reference/expansion-deerisle/mpmissions/Expansion.deerisle/expansion/traders/traders.map');
  it('parses and an edit changes only one position', () => {
    if (!existsSync(f)) return;
    const buf = read(f);
    const d = parseTradersMap(buf);
    expect(d.ok).toBe(true);
    const i = d.entries.findIndex((e) => !e.locked);
    expect(i).toBeGreaterThanOrEqual(0);
    const plan = planTraderPosition(d, i, [100.5, 20, 300]);
    expect(plan.errors).toEqual([]);
    const out = applyEdits(buf, plan.edits);
    expect(verifyEdits(buf, out, plan.edits)).toBeNull();
    const after = parseTradersMap(out);
    expect(after.entries[i]!.position).toEqual([100.5, 20, 300]);
    for (let k = 0; k < d.entries.length; k++) if (k !== i) expect(after.entries[k]!.position).toEqual(d.entries[k]!.position);
    executed.map++;
  });
});

describe('non-vacuity: real in-memory edits really ran', () => {
  it('edited at least one real types file, market category, MarketSettings and traders.map', () => {
    expect(executed.types).toBeGreaterThan(0);
    expect(executed.market).toBeGreaterThan(0);
    expect(executed.settings).toBeGreaterThan(0);
    expect(executed.map).toBeGreaterThan(0);
  });
});
