// Goal 4 of milestone 2: the sums behind a suggested stock amount. Made-up items; the owner's own files are in m2-stock-real.test.ts.
import { describe, it, expect } from 'vitest';
import { amountFor, planCategoryPercent, planStock, startPercent, stockMatch, type StockItem } from '../src/index';

const item = (name: string, nominal: number, min: number, o: Partial<StockItem> = {}): StockItem => ({ name, category: 'weapons', locked: null, nominal, min, stock: { nominal, min }, first: { nominal, min }, own: null, ...o });
const plan = (items: StockItem[], amount: number, percent = 100) => planStock(items, new Map(items.map((i) => [i.name, amount])), () => percent);

describe('the amount for each item', () => {
  it('16 vest colours share the 15 of one vest: 1 each; with full stock each it is 15 each', () => {
    expect(amountFor(15, 100, 16)).toEqual({ of: 15, among: 16, each: 1 }); expect(amountFor(15, 100, 1).each).toBe(15);
  });
  it("takes the mod's percentage first and rounds up once, at the end", () => {
    expect(amountFor(8, 25, 1)).toEqual({ of: 2, among: 1, each: 2 }); expect(amountFor(30, 25, 1)).toEqual({ of: 7.5, among: 1, each: 8 }); expect(amountFor(20, 25, 3)).toEqual({ of: 5, among: 3, each: 2 });
    expect(amountFor(15, 100, 3).each).toBe(5); expect(amountFor(7, 100, 7).each).toBe(1); expect(amountFor(5, 30, 3).each).toBe(1); // 1.5 shared by 3, not 2 shared by 3
  });
  it('is never 0 and never above 999, whatever the numbers', () => {
    for (let stock = 1; stock < 1200; stock += 7) for (const percent of [1, 25, 33, 100, 300]) for (const among of [1, 2, 3, 16, 250]) {
      const { each } = amountFor(stock, percent, among); expect(each).toBeGreaterThan(0); expect(each).toBeLessThanOrEqual(999);
      if (each < 999) { expect(each * 100 * among).toBeGreaterThanOrEqual(stock * percent); expect((each - 1) * 100 * among).toBeLessThan(stock * percent); } // exactly rounded up
    }
  });
});

describe('the vanilla item that counts', () => {
  const amounts: Record<string, number> = { A: 10, B: 12, C: 8, D: 40, E: 0, F: 3, G: 15 }; const of = (to: string, sure: 'high' | 'medium' | 'low' | 'unknown', ...names: string[]) => stockMatch({ to, sure, next: { names } }, (n) => amounts[n]);
  it('is the closest one when that is really close, and surest when the next closest have about the same amount', () => {
    expect(of('A', 'medium', 'B', 'C')).toEqual({ to: 'A', stock: 10, by: 'closest', near: [{ name: 'A', stock: 10 }, { name: 'B', stock: 12 }, { name: 'C', stock: 8 }], sure: 'high' });
    expect(of('A', 'high', 'B')?.sure).toBe('medium'); expect(of('A', 'medium', 'B', 'C', 'D')?.sure).toBe('medium'); expect(of('A', 'high', 'D', 'F', 'B')).toMatchObject({ to: 'A', stock: 10, sure: 'low' });
  });
  it('is the one with the middle amount when none is really close', () => {
    expect(of('F', 'low', 'G')).toMatchObject({ to: 'G', stock: 15, by: 'middle', sure: 'low' }); // as for the vest: 3 and 15
    expect(of('F', 'low', 'C', 'A', 'D')).toMatchObject({ to: 'A', stock: 10, by: 'middle', sure: 'low' }); expect(of('F', 'low')).toMatchObject({ to: 'F', stock: 3, by: 'closest', sure: 'low' });
    expect(of('B', 'low', 'A', 'C')).toMatchObject({ to: 'A', sure: 'medium' }); // all three about the same: which of them is closest hardly matters
  });
  it('passes over one without stock, and says nothing when nothing is close or has stock', () => {
    expect(of('E', 'high', 'A', 'B', 'C')).toMatchObject({ to: 'A', stock: 10, by: 'middle', sure: 'medium' }); expect(of('E', 'high', 'A')).toMatchObject({ to: 'A', by: 'middle', near: [{ name: 'A', stock: 10 }], sure: 'low' }); // the closest has no stock, so nothing may call A that
    expect([of('E', 'high'), of('nowhere', 'medium'), of('A', 'unknown', 'B', 'C'), stockMatch(null, () => 5)]).toEqual([null, null, null, null]);
  });
});

describe('where the percentage of a mod starts', () => {
  it('at 25 when the mod would make a category of the map grow by more than half, else at 100', () => {
    expect(startPercent([{ category: 'weapons', adds: 2926, own: 4910 }, { category: 'tools', adds: 10, own: 6000 }])).toEqual({ percent: 25, because: { category: 'weapons', adds: 2926, own: 4910 } });
    expect(startPercent([{ category: 'weapons', adds: 2455, own: 4910 }])).toEqual({ percent: 100, because: null }); expect(startPercent([{ category: 'weapons', adds: 2456, own: 4910 }]).percent).toBe(25); expect(startPercent([])).toEqual({ percent: 100, because: null });
  });
  it('names the category that grows most, and passes over one the map has nothing in', () => {
    expect(startPercent([{ category: 'a', adds: 60, own: 100 }, { category: 'b', adds: 90, own: 100 }]).because?.category).toBe('b'); expect(startPercent([{ category: 'new', adds: 500, own: 0 }]).percent).toBe(100);
  });
});

describe('what an approved amount does', () => {
  it('from 0 to 8 the min is 5: 60% rounded up', () => { expect(plan([item('A', 0, 0)], 8).ends).toEqual([{ name: 'A', category: 'weapons', percent: 100, now: { nominal: 0, min: 0 }, next: { nominal: 8, min: 5 }, was: { nominal: 0, min: 0 }, stock: { nominal: 8, min: 5 }, own: null }]); });
  it('a stock of 10 in a category at 120% is written as 12, and 10 is its 100%', () => { expect(plan([item('A', 0, 0)], 10, 120).ends[0]).toMatchObject({ next: { nominal: 12, min: 8 }, stock: { nominal: 10, min: 6 } }); });
  it('otherwise the min keeps its share of the amount', () => { expect(plan([item('A', 4, 2)], 10).ends[0]).toMatchObject({ next: { nominal: 10, min: 5 } }); expect(plan([item('A', 1, 1)], 3).ends[0]!.next).toEqual({ nominal: 3, min: 3 }); });
  it('an item set by the owner does not move, nor one whose entry cannot be edited', () => {
    expect(plan([item('A', 4, 2, { own: 'hand' }), item('B', 4, 2, { locked: 'duplicate-name', stock: null, first: null }), item('C', 4, 2)], 10)).toMatchObject({ hand: ['A'], locked: ['B'], ends: [{ name: 'C' }] });
  });
  it('one that something outside Studio changed goes back to what the owner approves now', () => { expect(plan([item('A', 7, 3, { stock: { nominal: 4, min: 2 }, first: { nominal: 4, min: 2 }, own: 'outside' })], 4).ends[0]).toMatchObject({ next: { nominal: 4, min: 2 }, own: 'outside' }); });
  it('nothing goes above 999, also not by the percentage of its category', () => {
    expect(plan([item('A', 5, 5)], 999).ends[0]!.next.nominal).toBe(999); expect(plan([item('A', 5, 5)], 900, 120)).toMatchObject({ ends: [], over: [{ name: 'A', wouldBe: 1080 }] });
  });
  it('one that has the amount already is no change; at a percentage that gives the same number only its 100% changes', () => {
    expect(plan([item('A', 4, 2)], 4)).toMatchObject({ ends: [], same: ['A'] }); expect(plan([item('A', 1, 1)], 3, 25).ends[0]).toMatchObject({ now: { nominal: 1, min: 1 }, next: { nominal: 1, min: 1 }, was: { nominal: 1, min: 1 }, stock: { nominal: 3, min: 3 } });
  });
  it('takes only the items that were given an amount, each at the percentage of its own category', () => {
    const items = [item('A', 0, 0), item('B', 0, 0, { category: null }), item('C', 0, 0)]; const p = planStock(items, new Map([['A', 10], ['B', 10]]), (c) => (c === null ? 50 : 200)); expect(p.ends.map((e) => [e.name, e.next.nominal])).toEqual([['A', 20], ['B', 5]]);
  });
  it('gives exactly what Economy would for the same amounts', () => {
    for (let k = 0; k < 400; k++) {
      const n = (k * 7) % 41, first = { nominal: n, min: (k * 3) % (n + 1) }, stock = k % 3 ? first : { nominal: 5, min: 2 }, percent = [0, 25, 80, 100, 120, 300][k % 6]!, amount = (k * 13) % 60; const now = { nominal: (k * 5) % 30, min: 0 };
      const i = item('X', now.nominal, now.min, { stock, first, own: k % 5 ? null : 'outside' }); const e = planCategoryPercent({ ok: true, entries: [{ name: 'X', category: 'weapons', nominal: { value: now.nominal }, min: { value: now.min }, stock, first, own: i.own !== null }] }, { category: 'weapons', percent, follow: ['X'], stock: { X: amount } });
      const mine = plan([i], amount, percent).ends[0]; expect(mine?.next ?? now, `case ${k}`).toEqual(e.changed[0] ? { nominal: e.changed[0].newNominal, min: e.changed[0].newMin } : now);
    }
  });
});
