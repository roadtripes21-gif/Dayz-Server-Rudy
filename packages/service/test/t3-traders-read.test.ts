// T3 (Traders main screen): two read-only additions the screen needs. GET /api/traders gives what each trader file asks
// of players ("This trader today"), and GET /api/market gives, for each Market item, the first types file that lists it
// (the screen's "Mod" column comes from that file's folder; owner question 3 of block 2). SYNTHETIC files in a
// throw-away Git repo; nothing is written.
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import { makeRig, type Rig } from './api-helpers';

const BUNDLE = 'server-copy/mods/DayZ-Expansion-Bundle';
const MODTYPES = 'server-copy/mods/Demo Mod/demo_types.xml';
const typesOf = (names: string[]) => `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>\n<types>\n${names.map((n) => `    <type name="${n}">\n        <nominal>1</nominal>\n        <min>1</min>\n    </type>\n`).join('')}</types>\n`;

describe('T3: GET /api/traders and GET /api/market carry what the new screen shows', () => {
  let rig: Rig;
  beforeAll(async () => {
    rig = await makeRig();
    rig.repo.write(`${BUNDLE}/traders/Demo.json`, '{"m_Version": 13, "DisplayName": "Demo", "MinRequiredReputation": 5, "MaxRequiredReputation": 100, "RequiredFaction": "West", "RequiredCompletedQuestID": 12, "Currencies": ["expansionbanknotehryvnia", "expansiongoldbar"], "Categories": [], "Items": {}}');
    rig.repo.write(`${BUNDLE}/traders/Bare.json`, '{"m_Version": 13, "DisplayName": "Bare", "Categories": [], "Items": {}}');
    rig.repo.write(MODTYPES, typesOf(['Demo_Modded']));
    rig.repo.write(`${BUNDLE}/Market/Modded.json`, '{"m_Version": 12, "DisplayName": "Modded", "Items": [{"ClassName": "demo_modded", "MaxPriceThreshold": 5, "MinPriceThreshold": 5, "SellPricePercent": -1, "Variants": []}, {"ClassName": "nowhere_item", "MaxPriceThreshold": 5, "MinPriceThreshold": 5, "SellPricePercent": -1, "Variants": []}]}');
    rig.repo.git('add', '-A'); rig.repo.git('commit', '-qm', 'demo');
  });
  afterAll(async () => { await rig.cleanup(); });

  it('each trader file says its currencies, reputation range, faction and quest (null when the file does not say)', async () => {
    const r = await rig.get('/api/traders');
    expect(r.status).toBe(200);
    const demo = r.body.traders.find((t: any) => t.file === 'Demo');
    expect(demo.today).toEqual({ currencies: ['expansionbanknotehryvnia', 'expansiongoldbar'], minReputation: 5, maxReputation: 100, faction: 'West', questId: 12 });
    const bare = r.body.traders.find((t: any) => t.file === 'Bare');
    expect(bare.today).toEqual({ currencies: null, minReputation: null, maxReputation: null, faction: null, questId: null });
  });
  it('each Market item names the types file that lists it (compared without regard to letter case), or null', async () => {
    const r = await rig.get('/api/market');
    expect(r.status).toBe(200);
    const byName = new Map(r.body.items.map((i: any) => [i.className, i]));
    expect((byName.get('demo_modded') as any).typesFile).toBe(MODTYPES);
    expect((byName.get('nowhere_item') as any).typesFile).toBeNull();
    for (const i of r.body.items) expect(i.typesMatch).toBe(i.typesFile !== null);
  });
  it('nothing was written', async () => {
    expect(rig.repo.git('status', '--porcelain').trim()).toBe('');
  });
});
