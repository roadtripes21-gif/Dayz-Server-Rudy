// Milestone 2, Goal 5, "Done means" lines 4 and 6 without a screen: which price is used for each item, and what is sent. MADE-UP prices.
import { describe, it, expect, vi } from 'vitest';
import type { Proposal } from '../src/api';
import { httpPrices, waitingPrices } from '../src/prices/api';
import { EMPTY, away, awayText, firstRows, forget, heldBy, jobsOf, keyOf, leftOut, pick, pickAll, sentOff, times, type, typedPrice, useOf, wrongTexts } from '../src/prices/model';
import { category, demoPrices, newRow, priceRow } from './m2-prices-fixtures';

const { categories: all } = demoPrices(); const [guns, food, bands] = all as [typeof all[0], typeof all[0], typeof all[0]]; const row = (name: string) => guns.rows.find((r) => r.name === name)!;
const sent = (d: typeof EMPTY, waiting = new Map<string, string>()) => jobsOf(all, d, waiting).map((j) => [j.path.split('/').pop(), (j.request.rows as { name: string; price: number; from: string; guess?: boolean; colours?: string[] }[]).map((r) => `${r.name} ${r.price} ${r.from}${r.guess ? ' guess' : ''}${r.colours ? ` new+${r.colours.length}` : ''}`)]);

describe('which price is used', () => {
  it('nothing is picked beforehand, so nothing is sent', () => expect(sent(EMPTY)).toEqual([]));
  it("brazzblood's for a category: items they do not price get the owner's own one, a new one of those stays out", () =>
    expect(sent(pick(EMPTY, guns.path, 'theirs'))).toEqual([['Demo_Guns.json', ['Demo_Rifle 900 theirs', 'Demo_Carbine 600 theirs', 'Demo_Musket 200 own', 'DG_Rifle 800 theirs new+1', 'DG_Bare 650 theirs new+0']]]));
  it("Studio's own: what costs that already is not sent, nor are guesses, items that do not spawn, and items it has no price for", () =>
    expect(sent(pick(EMPTY, guns.path, 'own'))).toEqual([['Demo_Guns.json', ['Demo_Rifle 200 own', 'Demo_Musket 200 own', 'DG_Rifle 300 own new+1']]]));
  it('those left out come along when he asks for them', () => {
    expect(guns.rows.map((r) => leftOut(r, 'own')).filter(Boolean)).toEqual(['guess', 'stock']); expect(leftOut(row('DG_Unseen'), 'theirs')).toBe('stock');
    expect(sent({ ...pick(EMPTY, guns.path, 'own'), extra: new Set([guns.path]) })[0]![1]).toEqual(['Demo_Rifle 200 own', 'Demo_Musket 200 own', 'DG_Rifle 300 own new+1', 'DG_Odd 250 own guess new+0', 'DG_Unseen 260 own new+0']);
  });
  it('a typed price wins, also in a category that is left as it is; an emptied box leaves that item out', () => {
    let d = type(EMPTY, keyOf(guns, row('DG_Bare')), '1,250'); expect(sent(d)).toEqual([['Demo_Guns.json', ['DG_Bare 1250 typed new+0']]]);
    d = type(type(pick(EMPTY, guns.path, 'theirs'), keyOf(guns, row('Demo_Rifle')), ''), keyOf(guns, row('Demo_Carbine')), '500'); // it costs 500 already
    expect(sent(d)[0]![1]).toEqual(['Demo_Musket 200 own', 'DG_Rifle 800 theirs new+1', 'DG_Bare 650 theirs new+0']);
  });
  it('only whole numbers the game can hold are a price', () => {
    expect(['5', '0', ' 12 ', '1,250', '1 250 000', '2147483647'].map(typedPrice)).toEqual([5, 0, 12, 1250, 1250000, 2147483647]);
    expect(['', '-5', '1.5', '1,5', '12,50', '1e3', 'ten', '2147483648', '0x10'].map(typedPrice)).toEqual(Array(9).fill(null));
    expect(wrongTexts(all, type(type(EMPTY, keyOf(guns, row('DG_Bare')), '1,5'), keyOf(guns, row('Demo_Rifle')), ''), null)).toBe(1);
  });
  it('an item that Studio does not edit, or that waits in Proposals under any of its colours, is never sent', () => {
    expect(sent(pick(EMPTY, food.path, 'theirs'))).toEqual([['Demo_Food.json', ['Demo_Bean 300 theirs']]]); expect(useOf(food, food.rows[1]!, type(EMPTY, keyOf(food, food.rows[1]!), '5'))).toBeNull();
    const w = waitingPrices([{ id: 'P-1', kind: 'prices-chosen', status: 'pending', request: { rows: [{ name: 'dg_rifle_tan', colours: [] }] } }, { id: 'P-2', kind: 'market-price', status: 'approved', request: { className: 'Demo_Rifle' } }, { id: 'P-3', kind: 'market-price', status: 'rejected', request: { className: 'Demo_Musket' } }] as unknown as Proposal[]);
    expect(sent(pick(EMPTY, guns.path, 'own'), w as Map<string, string>)).toEqual([['Demo_Guns.json', ['Demo_Musket 200 own']]]);
  });
  it('while new items of a category wait, its other new items do too: both would change the same file', () => {
    expect(heldBy(new Map([['dg_bare', 'P-9']]), guns, row('DG_Rifle'))).toEqual({ id: 'P-9', own: false }); expect(heldBy(new Map([['dg_bare', 'P-9']]), guns, row('DG_Bare'))).toEqual({ id: 'P-9', own: true });
    expect(sent(pick(EMPTY, guns.path, 'theirs'), new Map([['dg_bare', 'P-9']]))).toEqual([['Demo_Guns.json', ['Demo_Rifle 900 theirs', 'Demo_Carbine 600 theirs', 'Demo_Musket 200 own']]]); expect(heldBy(new Map([['demo_rifle', 'P-9']]), guns, row('DG_Rifle'))).toBeNull();
  });
  it('one for every category leaves those alone that have none; leaving them keeps what he typed', () => {
    const d = pickAll(pick(EMPTY, bands.path, 'own'), all, 'theirs'); expect(Object.keys(d.picks)).toEqual([guns.path, food.path]);
    expect(Object.keys(pickAll(d, all, 'own').picks)).toHaveLength(3); const typed = type(d, keyOf(guns, guns.rows[0]!), '5'); expect(pickAll(typed, all, null)).toEqual({ ...typed, picks: {} });
    expect(pick(typed, guns.path, null)).toEqual({ ...typed, picks: { [food.path]: 'theirs' } }); expect(sent(pick(typed, guns.path, null))[0]).toEqual(['Demo_Guns.json', ['Demo_Rifle 5 typed']]); expect(sentOff(typed, guns.path, [keyOf(guns, guns.rows[0]!)])).toEqual({ ...EMPTY, picks: { [food.path]: 'theirs' } }); expect(sentOff(d, food.path, []).picks).toEqual({ [guns.path]: 'theirs' });
  });
  it('a sent category forgets what he typed for the items it decides; not for one in another proposal, and not for one that is hidden now', () => {
    const key = (n: string) => keyOf(guns, row(n)); const d = ['Demo_Rifle', 'Demo_Carbine', 'DG_Rifle'].reduce((x, n) => type(x, key(n), '77'), pick(EMPTY, guns.path, 'own')); const shown = [{ ...guns, rows: guns.rows.filter((r) => r.name !== 'DG_Rifle') }];
    const [job] = jobsOf(shown, d, new Map([['demo_carbine', 'P-9']])); expect(job!.done).toContain(key('Demo_Rifle')); expect(sentOff(d, guns.path, job!.done)).toEqual({ ...EMPTY, typed: { [key('Demo_Carbine')]: '77', [key('DG_Rifle')]: '77' } });
  });
  it('an emptied box is forgotten when its category goes back to Leave, alone or with all; a price he typed is not', () => {
    const a = keyOf(guns, row('Demo_Rifle')), b = keyOf(guns, row('Demo_Carbine')); const d = type(type(pick(EMPTY, guns.path, 'theirs'), a, ''), b, '5'); expect(pick(d, guns.path, 'own').typed).toEqual({ [a]: '', [b]: '5' });
    expect(pick(d, guns.path, null)).toEqual({ ...EMPTY, typed: { [b]: '5' } }); expect(pickAll(d, all, null)).toEqual({ ...EMPTY, typed: { [b]: '5' } }); expect(pick(d, food.path, null).typed).toEqual(d.typed);
  });
  it('a price for an item that is locked now stops nothing, and is named', () => {
    const d = type(EMPTY, keyOf(guns, row('Demo_Rifle')), '12.5'); const now = [{ ...guns, rows: guns.rows.map((r) => (r.name === 'Demo_Rifle' ? { ...r, locked: true } : r)) }]; expect(wrongTexts([guns], d, null)).toBe(1); expect(wrongTexts(now, d, null)).toBe(0); expect(jobsOf(now, d, null)).toEqual([]); expect(awayText(d, away(d, now))).toBe('your price for Demo_Rifle');
    const both = type(d, keyOf(guns, row('Demo_Carbine')), '7'); const [job] = jobsOf(now, both, null); expect(sentOff(both, guns.path, job!.done).typed).toEqual(d.typed);
  });
  it('an emptied box is forgotten too when all get a price that its category has none of, and when its category was sent while it was hidden', () => {
    const band = keyOf(bands, bands.rows[0]!); const d = type(pickAll(EMPTY, all, 'own'), band, ''); expect(d.typed).toEqual({ [band]: '' }); expect(pickAll(d, all, 'theirs').typed).toEqual({}); expect(sentOff(d, bands.path, []).typed).toEqual({});
    expect(type(EMPTY, band, '')).toEqual(EMPTY);
  });
  it('what is not on the page after reading again is kept and named, until he forgets it', () => {
    const d = type(pickAll(EMPTY, all, 'own'), keyOf(guns, guns.rows[0]!), '5'); expect(away(d, all)).toEqual({ picks: [], typed: [] }); expect(awayText(d, away(d, all))).toBe('');
    const now = [{ ...guns, rows: guns.rows.slice(1) }]; expect(awayText(d, away(d, now))).toBe('your price for Demo_Rifle, your choice for Demo_Food, your choice for Demo_Bands'); expect(forget(d, away(d, now))).toMatchObject({ picks: { [guns.path]: 'own' }, typed: {} }); expect(forget({ ...d, extra: new Set([food.path, guns.path]) }, away(d, now)).extra).toEqual(new Set([guns.path]));
    expect(awayText(d, { ...away(d, now), picks: [food.path, bands.path, 'x/A.json', 'x/B.json'] })).toMatch(/ and 2 more$/);
  });
  it('an open category shows a few items first, new ones among them, and says small gaps so they are not nothing', () => {
    const many = category('Many', [...Array.from({ length: 9 }, (_, i) => priceRow(`Old_${i}`)), ...Array.from({ length: 4 }, (_, i) => newRow(`New_${i}`, 5))]);
    expect(firstRows(many).map((r) => r.name)).toEqual(['Old_0', 'Old_1', 'Old_2', 'Old_3', 'New_0', 'New_1']); expect(firstRows(food)).toHaveLength(2); expect(firstRows(category('New', many.rows.slice(9)))).toHaveLength(4);
    expect([7200.4, 7.06, 0.5, 0.027].map(times)).toEqual(['7,200×', '7.1×', '0.5×', '0.03×']);
  });
});

describe('asking the service', () => {
  it('a reason why there are no prices is a failure with that reason, not a page without items', async () => {
    const answer = (body: unknown) => vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }));
    try { answer({ cannot: 'No map yet.' }); await expect(httpPrices.get()).rejects.toThrow(/^No map yet\.$/); answer(demoPrices()); expect((await httpPrices.get()).categories).toHaveLength(demoPrices().categories.length); } finally { vi.unstubAllGlobals(); }
  });
});
