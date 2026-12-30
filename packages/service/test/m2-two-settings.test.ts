// F-623, found by our own hunt of 28 December 2026, and Codex on the plan for it: a mod can bring an example of MarketSettings.json, beside the server's own or without it. All data here is SYNTHETIC.
import { describe, expect, it } from 'vitest';
import { rmSync } from 'node:fs';
import { settingsJson, zoneJson } from './api-helpers';
import { M, studio } from './m2-loot-rig';

const REAL = 'server-copy/mods/Bundle/settings/MarketSettings.json', ZONE = 'server-copy/mods/Bundle/TraderZones/Port.json', EXAMPLE = 'server-copy/mods/A pack/example/marketsettings.json', LATER = 'server-copy/mods/Z pack/MarketSettings.json';
const sixty = { kind: 'market-global-sell', value: 60 }; const example = settingsJson().replace(/("SellPricePercent"\s*:\s*)[\d.]+/, '$177.0');

describe('F-623: with more than one MarketSettings.json none is picked', () => {
  it.each([['before', [EXAMPLE]], ['after', [LATER]], ['on both sides of', [EXAMPLE, LATER]]])('an example %s the real one in the alphabet: no percentage is shown, a change is refused, and both files stay as they were', async (_, examples) => {
    const s = await studio({ [ZONE]: zoneJson(), [REAL]: settingsJson(), ...Object.fromEntries(examples.map((p) => [p, example])) }, { facts: false }); const all = [REAL, ...examples].sort();
    const { body } = await s.get('/api/market'); expect(body).toMatchObject({ globalSellPercent: null, settingsOk: null, settingsUnsure: all }); expect(body.settingsPath).toBeUndefined();
    const no = await s.refused(sixty); expect(no.code).toBe('settings-unsure'); expect(no.message).toBe(`MarketSettings.json is in the working copy ${all.length === 2 ? 'twice' : '3 times'} (${all.join(', ')}). Studio does not know which one your server reads, so it changes none of them. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.`);
    expect(s.text(REAL)).toBe(settingsJson()); for (const p of examples) expect(s.text(p)).toBe(example);
  });
  it('one alone is read and changed as before; when an example comes, an open proposal is out of date, and it is not saved', async () => {
    const s = await studio({ [ZONE]: zoneJson(), [REAL]: settingsJson() }, { facts: false }); const { body } = await s.get('/api/market'); expect(body.globalSellPercent).toBe(75); expect(body.settingsPath).toBe(REAL); expect(body.settingsUnsure).toBeUndefined();
    const p = await s.ask(sixty); expect(p.preview.fields).toEqual([expect.objectContaining({ path: REAL, before: 75, after: 60 })]); s.repo.write(EXAMPLE, example); expect(await s.status(p.id)).toBe('stale');
    const a = await s.post(`/api/proposals/${p.id}/approve`, { revision: p.revision }); expect(a.status).toBeGreaterThanOrEqual(400); expect(s.text(REAL)).toBe(settingsJson()); expect(s.text(EXAMPLE)).toBe(example);
  });
  it.each([['an example in a folder of its own', EXAMPLE], ['one in a settings folder with no traders beside it', 'server-copy/mods/A pack/settings/MarketSettings.json'], ['one lying beside the traders, not in settings', 'server-copy/mods/Bundle/MarketSettings.json']])('the only one is %s: it is not taken for the server\'s own', async (_, path) => {
    const s = await studio({ [ZONE]: zoneJson(), [path]: example }, { facts: false }); expect((await s.get('/api/market')).body).toMatchObject({ globalSellPercent: null, settingsUnsure: [path] });
    const no = await s.refused(sixty); expect(no.code).toBe('settings-unsure'); expect(no.message).toBe(`The only MarketSettings.json in the working copy is ${path}. A server keeps its own in the settings folder beside the traders and traderzones folders, so this one can be an example that came with a mod. Studio does not change it. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.`); expect(s.text(path)).toBe(example);
  });
  it('the real one lies beside the traders in the mission folder too, as on the reference server, in any capitals', async () => {
    const path = `${M}/expansion/Settings/MarketSettings.json`; const s = await studio({ [`${M}/expansion/traders/Guns.json`]: '{ "m_Version": 13 }', [path]: settingsJson() }, { facts: false }); expect((await s.get('/api/market')).body).toMatchObject({ globalSellPercent: 75, settingsPath: path });
  });
  it('a change belongs to the file that was shown: with another in its place nothing is made, and an open proposal is out of date', async () => {
    const OTHER = 'server-copy/mods/Other/settings/MarketSettings.json'; const s = await studio({ [ZONE]: zoneJson(), [REAL]: settingsJson() }, { facts: false }); const p = await s.ask({ ...sixty, file: REAL }); const old = await s.ask({ ...sixty, value: 55 }); expect(old.request.file).toBe(REAL);
    s.write('server-copy/mods/Other/traderzones/Port.json', zoneJson()); s.write(OTHER, example); rmSync(s.full(REAL)); expect((await s.get('/api/market')).body).toMatchObject({ globalSellPercent: 77, settingsPath: OTHER });
    for (const x of [p, old]) { expect(await s.status(x.id)).toBe('stale'); const no = await s.refused(x.request); expect(no.code).toBe('settings-changed'); expect(no.message).toBe(`The percentage you saw came from ${REAL}, and Studio now reads ${OTHER}, so no proposal was made. Open Traders again to see how it is now.`); } expect(s.text(OTHER)).toBe(example);
  });
});
