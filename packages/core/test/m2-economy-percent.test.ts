// Milestone 2, goal 3: a percentage for one subcategory of a category. The names and numbers of "Done means" (docs/records/milestone-2.md), SYNTHETIC entries.
import { describe, it, expect } from 'vitest';
import { planCategoryPercent, type PercentEntry } from '../src/index';

const e = (name: string, nominal: number, min: number, group: string | null | undefined, more: Partial<PercentEntry> = {}): PercentEntry => ({ name, category: 'weapons', group, nominal: { value: nominal }, min: { value: min }, ...more });
const doc = { ok: true, entries: [
  e('AKM', 8, 6, 'ar'), e('M4A1', 3, 2, 'ar'), e('Mine', 10, 5, 'ar', { own: true }), e('Off', 0, 0, 'ar'), e('Broken', 4, 4, 'ar', { locked: 'partial-entry' }),
  e('MP5', 20, 10, 'smg'), e('Loose', 6, 3, null), e('Never', 6, 3, undefined), { ...e('Elsewhere', 8, 6, 'ar'), category: 'tools' },
] };

describe('a percentage for one subcategory', () => {
  it('assault rifles at 150%: a stock of 8 becomes 12 and its min of 6 becomes 9; a stock of 3 becomes 5', () => {
    const p = planCategoryPercent(doc, { category: 'weapons', group: 'ar', percent: 150 });
    expect(p.errors).toEqual([]);
    expect(p.changed.map((c) => [c.name, c.newNominal, c.newMin, c.roundedUp])).toEqual([['AKM', 12, 9, false], ['M4A1', 5, 4, true]]);
    expect([p.own, p.zeros, p.locked.map((l) => l.name)]).toEqual([['Mine'], ['Off'], ['Broken']]);
    expect(p.totals).toEqual({ before: 21, after: 27 }); // only the items of this subcategory, and only the ones Studio can edit
  });
  it('null is what is in no subcategory; without a subcategory it is the whole category, as before', () => {
    expect(planCategoryPercent(doc, { category: 'weapons', group: null, percent: 200 }).changed.map((c) => c.name)).toEqual(['Loose', 'Never']);
    expect(planCategoryPercent(doc, { category: 'weapons', percent: 200 }).changed.map((c) => c.name)).toEqual(['AKM', 'M4A1', 'MP5', 'Loose', 'Never']);
  });
  it('a subcategory with no item of this category in the file is said, not passed over', () => {
    expect(planCategoryPercent(doc, { category: 'weapons', group: 'bows', percent: 200 }).errors).toEqual(['No item in this file is in that part of the category "weapons".']);
    expect(planCategoryPercent(doc, { category: 'tools', group: 'smg', percent: 200 }).errors).toHaveLength(1);
    expect(planCategoryPercent(doc, { category: 'food', group: 'smg', percent: 200 }).errors).toEqual(['No item in this file has the category "food".']);
  });
  it('percentages do not stack: 120% and then 110% of a stock of 20 is 22', () => {
    const at = (nominal: number, min: number, percent: number) => planCategoryPercent({ ok: true, entries: [e('AK74', nominal, min, 'ar', { stock: { nominal: 20, min: 10 } })] }, { category: 'weapons', group: 'ar', percent }).changed[0]!;
    const up = at(20, 10, 120); expect(up.newNominal).toBe(24);
    expect(at(up.newNominal, up.newMin, 110).newNominal).toBe(22);
  });
});
