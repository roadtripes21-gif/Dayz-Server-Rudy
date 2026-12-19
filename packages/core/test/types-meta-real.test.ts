// Real-file invariants for category, tiers and usages (no hard-coded counts: server-copy/ will be replaced by the install files).
// Read only: nothing here writes.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTypes, parseLimits, checkTypesNames, planTypesChanges, applyEdits } from '../src/index';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const dirs = ['server-copy', 'reference'].map((d) => join(root, d)).filter(existsSync);
const all = dirs.flatMap(walk);
const typesFiles = all.filter((p) => /types[^/\\]*\.xml$/i.test(p) && !/spawnabletypes/i.test(p));
const limitsFiles = all.filter((p) => /cfglimitsdefinition\.xml$/i.test(p));

describe.skipIf(typesFiles.length === 0)('real types files: category, tiers, usages', () => {
  const good = typesFiles.map((p) => ({ p, buf: readFileSync(p) })).map((f) => ({ ...f, doc: parseTypes(f.buf) })).filter((f) => f.doc.ok);
  it('reads at least one real types file', () => expect(good.length).toBeGreaterThan(0));

  it('every entry has a category (or null), and tier and usage lists; nothing is locked because of them', () => {
    for (const { doc } of good) for (const e of doc.entries) {
      expect(e.category === null || typeof e.category === 'string' && e.category !== '').toBe(true);
      expect(Array.isArray(e.tiers) && Array.isArray(e.usages)).toBe(true);
      if (e.nominal && e.min && e.locked) expect(e.locked).not.toBe('odd-structure');
    }
  });
  it('the numbers agree with a plain count of the elements in the file text', () => {
    for (const { buf, doc } of good) {
      const text = new TextDecoder().decode(buf).replace(/<!--[\s\S]*?-->/g, '');
      const count = (re: RegExp) => (text.match(re) ?? []).length;
      const sumNamed = (k: 'usages' | 'tiers') => doc.entries.reduce((n, e) => n + e[k].length, 0);
      expect(sumNamed('usages') + doc.entries.reduce((n, e) => n + e.userUsages.length, 0)).toBe(count(/<usage\s[^>]*(name|user)="[^"]*"/g));
      expect(sumNamed('tiers') + doc.entries.reduce((n, e) => n + e.userTiers.length, 0)).toBe(count(/<value\s[^>]*(name|user)="[^"]*"/g));
      const cats = doc.entries.reduce((n, e) => n + (e.category !== null ? 1 : 0) + e.extraCategories.length + (e.blankCategory ? 1 : 0), 0);
      expect(cats).toBe(count(/<category\s[^>]*name="[^"]*"/g));
    }
  });
  it('writing nominal and min does not disturb category, tiers or usages in any real entry', () => {
    for (const { buf, doc } of good) {
      const target = doc.entries.filter((e) => !e.locked).slice(0, 25);
      if (!target.length) continue;
      const plan = planTypesChanges(doc, target.map((e) => ({ name: e.name, nominal: e.nominal!.value + 1, min: e.min!.value })));
      const after = parseTypes(applyEdits(buf, plan.edits));
      expect(after.ok).toBe(true);
      expect(after.entries.map((e) => [e.name, e.category, e.tiers, e.usages, e.userTiers, e.userUsages]))
        .toEqual(doc.entries.map((e) => [e.name, e.category, e.tiers, e.usages, e.userTiers, e.userUsages]));
    }
  });
  describe.skipIf(limitsFiles.length === 0)('against the real cfglimitsdefinition.xml', () => {
    const def = limitsFiles[0]!;
    const userPath = join(dirname(def), 'cfglimitsdefinitionuser.xml');
    const L = parseLimits(readFileSync(def), existsSync(userPath) ? readFileSync(userPath) : undefined);
    it('reads the defined names', () => {
      expect(L.ok).toBe(true);
      expect(L.categories.size).toBeGreaterThan(0);
      expect(L.usages.size).toBeGreaterThan(0);
      expect(L.values.size).toBeGreaterThan(0);
    });
    it('every warning names something truly missing from the definitions; nothing defined is flagged', () => {
      for (const { doc } of good) for (const w of checkTypesNames(doc, L)) {
        if (w.kind === 'category' && w.name !== '') expect(L.categories.has(w.name)).toBe(false);
        if (w.kind === 'usage') expect(L.usages.has(w.name) || L.userUsages.has(w.name)).toBe(false);
        if (w.kind === 'tier') expect(L.values.has(w.name) || L.userValues.has(w.name)).toBe(false);
      }
    });
  });
});
