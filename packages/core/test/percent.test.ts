import { describe, it, expect } from 'vitest';
import { applyEdits, parseTypes, planTypesChanges, planCategoryPercent, typesCategories } from '../src/index';
import { withBom, dec } from './helpers';

// SYNTHETIC types.xml; category names are made up on purpose: nothing about them is built in (D-016).
const t = (name: string, nominal: number | string, min: number | string, category?: string | null) =>
  `  <type name="${name}">\r\n    <nominal>${nominal}</nominal>\r\n    <min>${min}</min>\r\n${category === undefined ? '' : `    <category name="${category ?? ''}"/>\r\n`}  </type>\r\n`;
const file = (...e: string[]) => withBom('<?xml version="1.0"?>\r\n<types>\r\n' + e.join('') + '</types>');
const buf = file(
  t('Common', 20, 10, 'alpha'), t('Rare', 1, 1, 'alpha'), t('Off', 0, 0, 'alpha'), t('OffWithMin', 0, 3, 'alpha'), t('Odd', '1.5', 1, 'alpha'),
  t('Other', 40, 20, 'beta'), t('Cased', 7, 7, 'Alpha'), t('Loose', 9, 4), t('Blank', 3, 1, null),
  t('Dup', 5, 3, 'beta'), t('Dup', 6, 3, 'beta'), t('MinAbove', 10, 30, 'gamma'), t('Huge', 900, 100, 'gamma'),
);
const doc = parseTypes(buf);
const plan = (category: string | null, percent: number | string, o = {}) => planCategoryPercent(doc, { category, percent, ...o });

describe('typesCategories (synthetic)', () => {
  it('lists every category name in the file, in the order first met, with no category last, and never merges names that differ by case', () => {
    expect(typesCategories(doc)).toEqual([
      { category: 'alpha', items: 5, locked: 1, zeros: 2, total: 21 },
      { category: 'beta', items: 3, locked: 2, zeros: 0, total: 40 },
      { category: 'Alpha', items: 1, locked: 0, zeros: 0, total: 7 },
      { category: 'gamma', items: 2, locked: 0, zeros: 0, total: 910 },
      { category: null, items: 2, locked: 0, zeros: 0, total: 12 },
    ]);
  });
});

describe('planCategoryPercent (synthetic)', () => {
  it('raises only the items of that category, rounded up, with min keeping its ratio', () => {
    const p = plan('alpha', 125);
    expect(p.errors).toEqual([]);
    expect(p.changed).toEqual([
      { name: 'Common', oldNominal: 20, oldMin: 10, newNominal: 25, newMin: 13, stock: 20, rule: 'keep-ratio', roundedUp: false },
      { name: 'Rare', oldNominal: 1, oldMin: 1, newNominal: 2, newMin: 2, stock: 1, rule: 'keep-ratio', roundedUp: true },
    ]);
    expect(p.zeros).toEqual(['Off', 'OffWithMin']);
    expect(p.locked).toEqual([{ name: 'Odd', reason: 'unparseable-value' }]);
    expect(p.totals).toEqual({ before: 21, after: 27 });
  });
  it('100% changes nothing at all, not even a min that is above its nominal', () => {
    const p = plan('gamma', 100);
    expect(p.changed).toEqual([]);
    expect(p.unchanged).toEqual(['MinAbove', 'Huge']);
    expect(p.totals).toEqual({ before: 910, after: 910 });
  });
  it('an item whose rounded-up nominal is the same keeps its min too, and is listed as unchanged', () => {
    const p = plan('alpha', 99);
    expect(p.unchanged).toEqual(['Common', 'Rare']); // 19.8 and 0.99 both round back up
    expect(p.changed).toEqual([]);
  });
  it('0% sets every item to 0 with min 0', () => {
    expect(plan('alpha', 0).changed.map((c) => [c.name, c.newNominal, c.newMin])).toEqual([['Common', 0, 0], ['Rare', 0, 0]]);
  });
  it('is exact: no floating point drift, and decimals are allowed', () => {
    const d = parseTypes(file(t('A', 100, 50, 'x'), t('B', 200, 100, 'x')));
    expect(planCategoryPercent(d, { category: 'x', percent: '110' }).changed.map((c) => c.newNominal)).toEqual([110, 220]); // 100 * 1.1 is 110.00000000000001 in floating point
    expect(planCategoryPercent(d, { category: 'x', percent: '33.3' }).changed.map((c) => c.newNominal)).toEqual([34, 67]);
  });
  it('says "rounded up" for the smallest fraction, and not for a whole answer', () => {
    const d = parseTypes(file(t('A', 3, 1, 'x'), t('B', 100000, 1, 'x')));
    expect(planCategoryPercent(d, { category: 'x', percent: '33.333' }).changed.map((c) => [c.newNominal, c.roundedUp])).toEqual([[1, true], [33333, false]]);
  });
  it('leaves out items the caller names, and results above the limit, and says which', () => {
    const p = plan('gamma', 150, { except: ['MinAbove'], limit: 999 });
    expect(p.changed).toEqual([]);
    expect(p.excepted).toEqual(['MinAbove']);
    expect(p.overLimit).toEqual([{ name: 'Huge', wouldBe: 1350 }]);
    expect(p.totals).toEqual({ before: 910, after: 910 }); // left-out items keep what they have
  });
  it('a min that was above its nominal is brought down to the new nominal, and says so', () => {
    expect(plan('gamma', 50).changed[0]).toEqual({ name: 'MinAbove', oldNominal: 10, oldMin: 30, newNominal: 5, newMin: 5, stock: 10, rule: 'keep-ratio-clipped', roundedUp: false });
  });
  it('back at the stock nominal the min is never above it, also when it came in that way; an item that still has both numbers it came in with is left alone (Codex X-12 of 23 Dec)', () => {
    const e = (name: string, nominal: number, min: number) => ({ ...doc.entries.find((x) => x.name === 'MinAbove')!, name, nominal: { value: nominal }, min: { value: min }, stock: { nominal: 10, min: 30 } });
    const p = planCategoryPercent({ ok: true, entries: [e('Raised', 12, 12), e('AsItCame', 10, 30)] } as Parameters<typeof planCategoryPercent>[0], { category: 'gamma', percent: 100 });
    expect(p.changed).toEqual([{ name: 'Raised', oldNominal: 12, oldMin: 12, newNominal: 10, newMin: 10, stock: 10, rule: 'keep-ratio-clipped', roundedUp: false }]);
    expect(p.unchanged).toEqual(['AsItCame']);
  });
  it('null means no category: a missing one or an empty name', () => {
    expect(plan(null, 200).changed.map((c) => c.name)).toEqual(['Loose', 'Blank']);
  });
  it('refuses an unknown category, a percentage that is not a plain number from 0 up, and an unreadable file', () => {
    expect(plan('nope', 50).errors).toEqual(['No item in this file has the category "nope".']);
    for (const bad of [-1, NaN, Infinity, '1e2', '', 'abc', 1e21]) expect(plan('alpha', bad).errors, String(bad)).toEqual(['The percentage must be a plain number from 0 up.']);
    const broken = planCategoryPercent(parseTypes(withBom('<economy></economy>')), { category: 'alpha', percent: 50 });
    expect(broken.errors).toEqual(['This file is read-only (unsafe or not a types file).']);
    expect(broken.changed).toEqual([]);
  });
  it('the changes go through the ordinary planner: only nominal and min of those items change', () => {
    const p = plan('alpha', 125);
    const out = applyEdits(buf, planTypesChanges(doc, p.changed.map((c) => ({ name: c.name, nominal: c.newNominal, min: c.newMin }))).edits);
    const expected = dec(buf)
      .replace('<nominal>20</nominal>\r\n    <min>10</min>', '<nominal>25</nominal>\r\n    <min>13</min>')
      .replace('<nominal>1</nominal>\r\n    <min>1</min>', '<nominal>2</nominal>\r\n    <min>2</min>');
    expect(dec(out)).toBe(expected);
  });
});

describe('planTypesChanges with many changes', () => {
  it('plans 20,000 items without searching the whole file for each one', () => {
    const n = 20_000;
    const d = parseTypes(file(...Array.from({ length: n }, (_, i) => t(`Item${i}`, 10, 5, 'x'))));
    const changes = planCategoryPercent(d, { category: 'x', percent: 200 }).changed.map((c) => ({ name: c.name, nominal: c.newNominal, min: c.newMin }));
    let looks = 0;
    const counted = { ...d, entries: new Proxy(d.entries, { get(a, k, r) { if (typeof k === 'string' && /^\d+$/.test(k)) looks++; return Reflect.get(a, k, r) as unknown; } }) };
    expect(planTypesChanges(counted, changes).edits).toHaveLength(2 * n);
    expect(looks).toBeLessThanOrEqual(3 * n);
  });
});
