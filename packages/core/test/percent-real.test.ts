// Real-file invariants for the category percentages (no counts written down: server-copy/ will be replaced by the install files). Read only.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyEdits, parseTypes, planCategoryPercent, planTypesChanges, typesCategories } from '../src/index';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const docs = ['server-copy', 'reference'].map((d) => join(root, d)).filter(existsSync).flatMap(walk)
  .filter((p) => /types[^/\\]*\.xml$/i.test(p) && !/spawnabletypes/i.test(p))
  .map((p) => { const buf = new Uint8Array(readFileSync(p)); return { buf, doc: parseTypes(buf) }; }).filter((f) => f.doc.ok);

describe('real types files: category percentages', () => {
  it('reads at least one real types file', () => expect(docs.length).toBeGreaterThan(0));
  it('every entry of a file is in exactly one category row, and every entry of a category is accounted for', () => {
    for (const { doc } of docs) {
      const cats = typesCategories(doc);
      expect(cats.reduce((n, c) => n + c.items, 0)).toBe(doc.entries.length);
      for (const c of cats) {
        const p = planCategoryPercent(doc, { category: c.category, percent: 150, limit: 999 });
        expect(p.errors).toEqual([]);
        expect(p.changed.length + p.unchanged.length + p.zeros.length + p.locked.length + p.excepted.length + p.overLimit.length).toBe(c.items);
        expect(p.totals.before).toBe(c.total);
      }
    }
  });
  it('applied to every category at once, the file read back holds the rounded-up numbers and nothing else moved', () => {
    for (const { buf, doc } of docs) for (const percent of [80, 125]) {
      const changed = typesCategories(doc).flatMap((c) => planCategoryPercent(doc, { category: c.category, percent }).changed);
      const back = parseTypes(applyEdits(buf, planTypesChanges(doc, changed.map((c) => ({ name: c.name, nominal: c.newNominal, min: c.newMin }))).edits));
      const wrong = back.entries.filter((e, i) => {
        const was = doc.entries[i]!;
        if (e.name !== was.name || e.category !== was.category || e.locked !== was.locked) return true;
        if (was.locked) return e.nominal?.value !== was.nominal?.value || e.min?.value !== was.min?.value;
        const n = Math.floor((was.nominal!.value * percent + 99) / 100); // whole-number sums, worked out here on their own
        return e.nominal!.value !== n || (n === was.nominal!.value ? e.min!.value !== was.min!.value : e.min!.value > n);
      });
      expect(wrong.length).toBe(0);
      expect(back.entries.length).toBe(doc.entries.length);
    }
  });
});
