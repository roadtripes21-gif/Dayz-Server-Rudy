// Found by our own hunt of 28 December 2026: F-570 and F-571. All data here is SYNTHETIC.
import { describe, expect, it } from 'vitest';
import { GEAR, OWN, studio, type, types } from './m2-loot-rig';

const B = 'server-copy/mods/Bundle', RIFLES = `${B}/Market/Rifles.json`, TRADER = `${B}/Traders/Guns.json`;
const entry = (name: string, price: number) => ({ ClassName: name, MaxPriceThreshold: price, MinPriceThreshold: price, SellPricePercent: -1, MaxStockThreshold: 100, MinStockThreshold: 1, QuantityPercent: -1, SpawnAttachments: [], Variants: [] });
const market = (...items: object[]) => JSON.stringify({ m_Version: 12, DisplayName: 'x', Icon: 'Deliver', Color: 'FBFCFEFF', IsExchange: 0, InitStockPercent: 75, Items: items }, null, 4);
const trader = (...categories: string[]) => JSON.stringify({ m_Version: 13, DisplayName: 'Guns', MinRequiredReputation: 0, MaxRequiredReputation: 0, RequiredFaction: '', RequiredCompletedQuestID: -1, TraderIcon: 'Deliver', Currencies: [], DisplayCurrencyValue: 1, DisplayCurrencyName: '', UseCategoryOrder: 0, Categories: categories, Items: {} }, null, 4);

describe('F-570: a trader file Studio cannot read is not a trader that offers nothing', () => {
  it.each([
    ['a comma too many', (t: string) => t.replace('"Rifles_Mods"', '"Rifles_Mods",')],
    ['a newer version of the file', (t: string) => t.replace('"m_Version": 13', '"m_Version": 14')],
  ])('%s', async (_, spoil) => {
    const s = await studio({ [RIFLES]: market(entry('crowbar', 100)), [`${B}/Market/Rifles_Mods.json`]: market(entry('other', 1)), [GEAR]: types(type('DG_Crowbar')), [TRADER]: spoil(trader('Rifles_Mods')) }, { facts: false });
    const p = await s.ask({ kind: 'prices-chosen', file: RIFLES, rows: [{ name: 'DG_Crowbar', price: 5, from: 'own', colours: [] }] });
    expect(JSON.stringify([p.preview.notes, p.preview.warnings])).not.toContain('No trader offers that file');
  });
});

describe('F-571: the number of a subcategory that a restore took away is given to another one', () => {
  const row = (name: string, group: string) => ({ kind: 'sorting-items', file: OWN, rows: [{ names: [name], category: 'tools', group, tiers: null, own: true }] });
  it.each<[string, (group: string) => object]>([
    ['put an item in it', (g) => row('Hacksaw', g)],
    ['give it a share of the stock', (g) => ({ kind: 'types-percent', file: OWN, category: 'tools', group: g, percent: 50 })],
    ['remove it', (g) => ({ kind: 'sorting-list', change: { do: 'remove', group: g } })],
    ['rename it', (g) => ({ kind: 'sorting-list', change: { do: 'rename', group: g, name: 'Long guns' } })],
    ['move an item to it', (g) => ({ kind: 'sorting-list', items: [{ file: OWN, names: ['Log'], category: 'tools' }], to: g })],
  ])('an older request to %s does not reach the new one', async (_, request) => {
    const s = await studio({}, { facts: false }); const add = (name: string) => s.save({ kind: 'sorting-list', change: { do: 'add', category: 'tools', name } });
    const idOf = async (name: string): Promise<string> => (await s.get('/api/sorting')).body.groups.find((g: any) => g.name === name).id;
    const before = await add('Loud things'); const loud = await idOf('Loud things'); await s.save(row('Crowbar', loud)); const old = await s.ask(request(loud));
    await s.restore(before); await add('Quiet things'); await s.save(row('Crowbar', await idOf('Quiet things')));
    expect(await s.status(old.id)).toBe('stale');
    const again = await s.post('/api/proposals', old.request); expect(again.status, again.body.summary).not.toBe(201);
  });
});
