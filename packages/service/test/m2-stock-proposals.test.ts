// Goal 4 of milestone 2 through the real service: ticked amounts become a proposal, and what is approved is the item's 100% in Economy. Made-up items (m2-stock-rig.ts).
import { describe, it, expect } from 'vitest';
import { GEAR, numbers, OWN, row, stock, studio, VEST } from './m2-stock-rig';

describe('stock-suggested', () => {
  it('writes nominal and min of the ticked items and not one byte more; the amount is their 100% in Economy; Restore brings all of it back', async () => {
    const s = await studio(); const start = s.text(GEAR); const p = await s.ask(stock(GEAR, row(VEST, 1), row(['DG_Crowbar_Long'], 8, { like: 'Crowbar_Long' })));
    expect(p.summary).toBe('Stock: Demo Gear (5 items)'); expect(p.preview.list).toMatchObject({ title: 'Stock: Demo Gear', change: '5 items, 1 → 12 on the map', suggested: true, added: 0 });
    expect(p.preview.list.rows[0]).toEqual({ item: 'DG_Plate_Vest_Black', note: 'like Plate_Vest_Black', before: '0 (min 0)', after: '1 (min 1)' }); expect(p.preview.list.rows[4]).toEqual({ item: 'DG_Crowbar_Long', note: 'like Crowbar_Long', before: '1 (min 1)', after: '8 (min 8)' });
    const batch = await s.approve(p); let want = start; for (const name of VEST) want = want.replace(new RegExp(`(<type name="${name}">[^]*?<nominal>)0(</nominal>[^]*?<min>)0(</min>)`), '$11$21$3'); want = want.replace(/(<type name="DG_Crowbar_Long">[^]*?<nominal>)1(<\/nominal>[^]*?<min>)1(<\/min>)/, '$18$28$3');
    expect(s.text(GEAR)).toBe(want); expect(await s.economy(GEAR, 'DG_Crowbar_Long')).toMatchObject({ nominal: 8, stock: { nominal: 8, min: 8, first: 1, firstMin: 1 }, own: null });
    await s.save({ kind: 'types-percent', file: GEAR, category: 'tools', percent: 50 }); expect(numbers(s.text(GEAR), 'DG_Crowbar_Long')).toEqual([4, 4]); // Economy counts from it
    await s.restore(batch); expect(s.text(GEAR)).toBe(start); expect(await s.economy(GEAR, 'DG_Crowbar_Long')).toMatchObject({ nominal: 1, stock: { nominal: 1, min: 1, first: 1 }, own: null });
  });
  it('from 0 to 8 the min is 5', async () => { const s = await studio(); await s.save(stock(GEAR, row([VEST[0]!], 8))); expect(numbers(s.text(GEAR), VEST[0]!)).toEqual([8, 5]); });
  it('a stock of 10 in a category at 120% is written as 12, and says so', async () => {
    const s = await studio(); await s.save({ kind: 'types-percent', file: GEAR, category: 'clothes', percent: 120 }); const p = await s.ask(stock(GEAR, row([VEST[0]!], 10)));
    expect(p.preview.list.rows).toEqual([{ item: VEST[0], note: 'like Plate_Vest_Black; its 100% is 10, and clothes is at 120%', before: '0 (min 0)', after: '12 (min 8)' }]); await s.approve(p);
    expect(numbers(s.text(GEAR), VEST[0]!)).toEqual([12, 8]); expect(await s.item(VEST[0]!)).toMatchObject({ nominal: 12, stock: { nominal: 10, min: 6 }, own: null });
    await s.save({ kind: 'types-percent', file: GEAR, category: 'clothes', percent: 100 }); expect(numbers(s.text(GEAR), VEST[0]!)).toEqual([10, 6]);
  });
  it('an item the owner set himself does not move, and an amount he typed here does not make it one', async () => {
    const s = await studio(); await s.save({ kind: 'types', file: GEAR, name: 'DG_Crowbar_Long', nominal: 2 }); const alone = await s.post('/api/proposals', stock(GEAR, row(['DG_Crowbar_Long'], 8))); expect(alone.status).toBe(422); expect(alone.body.error.message).toMatch(/Set by you before, so left alone: DG_Crowbar_Long/);
    const p = await s.ask(stock(GEAR, row(['DG_Crowbar_Long'], 8), row(['DG_Hunting_Rifle'], 7, { typed: true, like: null }))); expect(p.preview.notes).toContain('Set by you before, so left alone: DG_Crowbar_Long.'); expect(p.preview.list).toMatchObject({ suggested: false, rows: [{ item: 'DG_Hunting_Rifle', note: 'typed by you' }] });
    const both = await s.ask(stock(GEAR, row([VEST[0]!], 1), row(['DG_Hunting_Rifle'], 9, { typed: true, like: null }))); expect(both.preview.list.suggested).toBe(false); expect(both.preview.list.made).toContain('and typed 1 of the amounts yourself'); await s.post(`/api/proposals/${both.id}/reject`);
    await s.approve(p); expect(numbers(s.text(GEAR), 'DG_Crowbar_Long')).toEqual([2, 2]); expect(await s.item('DG_Hunting_Rifle')).toMatchObject({ nominal: 7, own: null, stock: { nominal: 7, min: 7 } });
  });
  it('one that something outside Studio changed goes back to being counted from its 100%', async () => {
    const s = await studio(); await s.save(stock(GEAR, row(['DG_Hunting_Rifle'], 5))); s.write(GEAR, s.text(GEAR).replace(/(<type name="DG_Hunting_Rifle">[^]*?<nominal>)5/, '$19')); s.repo.git('commit', '-qam', 'by hand');
    expect(await s.item('DG_Hunting_Rifle')).toMatchObject({ nominal: 9, own: 'outside' }); await s.save(stock(GEAR, row(['DG_Hunting_Rifle'], 6))); expect(await s.item('DG_Hunting_Rifle')).toMatchObject({ nominal: 6, own: null, stock: { nominal: 6 } });
    // also where the min it has outside Studio is already the right one, so that only the nominal is written
    s.write(GEAR, s.text(GEAR).replace(/(<type name="DG_Crowbar_Long">[^]*?<nominal>)1(<\/nominal>[^]*?<min>)1</, '$19$25<')); s.repo.git('commit', '-qam', 'by hand'); expect(await s.item('DG_Crowbar_Long')).toMatchObject({ nominal: 9, min: 5, own: 'outside' });
    await s.save(stock(GEAR, row(['DG_Crowbar_Long'], 5))); expect(await s.item('DG_Crowbar_Long')).toMatchObject({ nominal: 5, min: 5, own: null, stock: { nominal: 5, min: 5 } }); await s.save({ kind: 'types-percent', file: GEAR, category: 'tools', percent: 200 }); expect(numbers(s.text(GEAR), 'DG_Crowbar_Long')).toEqual([10, 10]);
  });
  it('refuses what cannot be: an amount above 999, a name twice, an item that is not there, a file outside the working copy, nothing ticked', async () => {
    const s = await studio(); const no = async (request: object, why: RegExp) => { const r = await s.post('/api/proposals', request); expect(r.status).toBeGreaterThanOrEqual(400); expect(r.body.error.message).toMatch(why); };
    await no(stock(GEAR, row(VEST, 1000)), /whole number from 0 to 999/); await no(stock(GEAR, row(VEST, 1.5)), /whole number/); await no(stock(GEAR, row(VEST, -1)), /whole number/); await no(stock(GEAR, row(VEST, 1), row([VEST[1]!], 2)), /listed twice/); await no(stock(GEAR, row(['Nobody'], 1)), /"Nobody" is not in/);
    await no(stock('../types.xml', row(VEST, 1)), /not a file inside/); await no(stock(GEAR), /Tick at least one/); await no(stock(GEAR, { names: [], amount: 1, like: null }), /needs its items/); await no(stock(GEAR, row(['DG_Hunting_Rifle'], 1)), /would not change anything/);
    await s.save({ kind: 'types-percent', file: GEAR, category: 'clothes', percent: 200 }); await no(stock(GEAR, row(VEST, 600)), /above 999: DG_Plate_Vest_Black \(1,200\)/);
  });
  it('is out of date once the file or what Economy remembers has changed, and cannot be saved together with another percentage or a hand edit', async () => {
    const s = await studio(); const p = await s.ask(stock(GEAR, row(VEST, 5))); const of = async (id: string) => (await s.get(`/api/proposals/${id}`)).body;
    const percent = await s.ask({ kind: 'types-percent', file: GEAR, category: 'clothes', percent: 120 }); expect((await of(p.id)).conflictsWith).toEqual([percent.id]); await s.post(`/api/proposals/${percent.id}/reject`); // it changes no number of an item at 0, and would still make these wrong
    const hand = await s.ask({ kind: 'types', file: GEAR, name: VEST[2], nominal: 3 }); expect((await of(p.id)).conflictsWith).toEqual([hand.id]); await s.post(`/api/proposals/${hand.id}/reject`); expect((await of(p.id))).toMatchObject({ status: 'pending', conflictsWith: [] });
    await s.post(`/api/proposals/${p.id}/reject`); const batch = await s.save({ kind: 'types-percent', file: GEAR, category: 'clothes', percent: 150 }); const at = await s.ask(stock(GEAR, row(VEST, 5))); expect(at.preview.list.rows[0].after).toBe('8 (min 5)');
    await s.restore(batch); expect((await of(at.id)).status).toBe('stale'); // the file is the same, and 5 would now be written as 5
  });
  it('a proposal for another file is saved together with it', async () => {
    const s = await studio(); const a = await s.ask(stock(GEAR, row(VEST, 2))), b = await s.ask(stock(OWN, row(['Crowbar_Long'], 12, { like: null, typed: true }))); expect(b.preview.list.title).toBe('Stock: vanilla items'); await s.approve(a, b); expect(numbers(s.text(GEAR), VEST[3]!)).toEqual([2, 2]); expect(numbers(s.text(OWN), 'Crowbar_Long')).toEqual([12, 6]);
  });
  it('when the category stands at 0% nothing in the file changes, and the new 100% is remembered all the same', async () => {
    const s = await studio(); await s.save({ kind: 'types-percent', file: GEAR, category: 'clothes', percent: 0 }); const before = s.text(GEAR); const p = await s.ask(stock(GEAR, row(VEST, 5))); expect(p.preview.list).toMatchObject({ change: '4 items: no number changes now, only what 100% stands for', writes: 'Nothing in the file changes. Studio only remembers the new amounts.' });
    await s.approve(p); expect(s.text(GEAR)).toBe(before); await s.save({ kind: 'types-percent', file: GEAR, category: 'clothes', percent: 100 }); expect(numbers(s.text(GEAR), VEST[0]!)).toEqual([5, 3]);
  });
});
