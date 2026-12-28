// Found by our own hunt of 28 December 2026: F-574, the kind of F-570 in other sentences. All data here is SYNTHETIC.
import { describe, expect, it } from 'vitest';
import { CARS, GEAR, studio, type, types } from './m2-loot-rig';

const B = 'server-copy/mods/Bundle', RIFLES = `${B}/Market/Rifles.json`, TOOLS = `${B}/Market/Tools.json`, TRADER = `${B}/Traders/Guns.json`;
const entry = (name: string, variants: string[] = []) => ({ ClassName: name, MaxPriceThreshold: 100, MinPriceThreshold: 100, SellPricePercent: -1, MaxStockThreshold: 100, MinStockThreshold: 1, QuantityPercent: -1, SpawnAttachments: [], Variants: variants });
const market = (...items: object[]) => JSON.stringify({ m_Version: 12, DisplayName: 'x', Icon: 'Deliver', Color: 'FBFCFEFF', IsExchange: 0, InitStockPercent: 75, Items: items }, null, 4);
const trader = JSON.stringify({ m_Version: 13, DisplayName: 'Guns', MinRequiredReputation: 0, MaxRequiredReputation: 0, RequiredFaction: '', RequiredCompletedQuestID: -1, TraderIcon: 'Deliver', Currencies: [], DisplayCurrencyValue: 1, DisplayCurrencyName: '', UseCategoryOrder: 0, Categories: ['Rifles'], Items: {} }, null, 4);
const spoilt = (json: string) => json.replace('"DisplayName"', ',"DisplayName"');

describe('F-574: "none" is not said while a file that could hold one cannot be read', () => {
  it('a price: how many colours have an entry of their own', async () => {
    const s = await studio({ [RIFLES]: market(entry('crowbar', ['log'])), [TOOLS]: spoilt(market(entry('log'))) }, { facts: false });
    const p = await s.ask({ kind: 'market-price', className: 'crowbar', price: 7 }); const said = JSON.stringify([p.preview.notes, p.preview.warnings]);
    expect(p.preview.warnings).toEqual(['Studio cannot read Tools.json. If a variant or colour has its own entry there, it keeps its own price.']); expect(said).toContain('1 variant');
    const chosen = await s.ask({ kind: 'prices-chosen', file: RIFLES, rows: [{ name: 'crowbar', price: 8, from: 'own' }] }); expect(chosen.preview.warnings).toEqual(p.preview.warnings);
  });
  it('Traders: "no entry in any types file"', async () => {
    const s = await studio({ [RIFLES]: market(entry('dg_only')), [GEAR]: types(type('DG_Only')).replace('</types>', '') }, { facts: false });
    const m = (await s.get('/api/market')).body; expect(m.warnings.filter((w: string) => w.includes('no entry in any types file'))).toEqual([]);
    expect(m.warnings).toContain('"dg_only" has no entry in a types file that Studio can read (warning only).'); expect(m.unread).toEqual({ market: [], types: [GEAR] });
  });
  it('a trader: "There is no Market category file named Tools"', async () => {
    const s = await studio({ [RIFLES]: market(entry('crowbar')), [TOOLS]: spoilt(market(entry('log'))), [TRADER]: trader }, { facts: false });
    const e = await s.refused({ kind: 'trader-offer', file: TRADER, changes: [{ op: 'add-category', name: 'Tools' }] }); expect(e.message).toBe('Studio cannot read the Market file Tools.json, so it cannot be added.');
    expect((await s.refused({ kind: 'trader-offer', file: TRADER, changes: [{ op: 'add-category', name: 'Hats' }] })).message).toBe('There is no Market category file named Hats, so it cannot be added.');
  });
  it('a trader: "is not in the Market"', async () => {
    const s = await studio({ [RIFLES]: market(entry('crowbar')), [TOOLS]: spoilt(market(entry('log'))), [TRADER]: trader }, { facts: false });
    expect((await s.get('/api/market')).body.unread).toEqual({ market: [TOOLS], types: [] }); const e = await s.refused({ kind: 'trader-offer', file: TRADER, changes: [{ op: 'add-item', name: 'log', mode: 1 }] }); expect(e.message).toMatch(/Tools\.json/);
  });
  it('a price for a new item: "is in no loot file"', async () => {
    const s = await studio({ [RIFLES]: market(entry('crowbar')), [CARS]: types(type('DC_Wheel')).replace('</types>', '') }, { facts: false });
    const e = await s.refused({ kind: 'prices-chosen', file: RIFLES, rows: [{ name: 'DC_Wheel', price: 5, from: 'own', colours: [] }] }); expect(e.message).toMatch(/cannot (be )?read|types\.xml/);
  });
  it('deleting a zone: whether somebody stands in it', async () => {
    const PORT = `${B}/traderzones/Port.json`, MAP = 'server-copy/mpmissions/demo.island/expansion/traders/traders.map'; const zone = JSON.stringify({ m_Version: 6, m_DisplayName: 'Port', Position: [100, 2, 300], Radius: 150, BuyPricePercent: 100, SellPricePercent: -1, Stock: {} }, null, 4); const line = 'Demo_Al.Boats|100 2 300|0 0 0|\r\n';
    const s = await studio({ [PORT]: zone, [MAP]: `${line}Demo_Al.Odd|100 two 300|0 0 0|\r\n` }, { facts: false }); const says = [`Studio cannot read 1 line of ${MAP}, so it does not know whether a trader on it stands in this zone. That line stays as it is.`];
    for (const removeTraders of [false, true]) expect((await s.ask({ kind: 'zone-delete', path: PORT, removeTraders })).preview.warnings).toEqual(says); s.write(MAP, line); s.commit(); expect((await s.ask({ kind: 'zone-delete', path: PORT })).preview.warnings).toEqual([]);
  });
});
