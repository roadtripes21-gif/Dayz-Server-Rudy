// Does following Studio's instructions leave the server right? Export is followed to the letter on a pretend server, after several changes and restores, and the whole server is then compared byte for byte
// with a book that the test keeps itself (pretend-server.ts). Part 11 of Codex's plan of 29 Dec 2026, which found that Export told the owner to delete files that were still needed (X-1, X-3) and copied
// files the running server keeps for itself (X-2).
// A longer random run, for a hunt: PROPERTY_SEED=<number> PROPERTY_RUNS=<runs> npx vitest run packages/service/test/m2-pretend-server.test.ts
// On Windows such a longer run can stop at a save that Studio refuses on purpose, after a name got other capitals and Git was not told (F-281).
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { params } from '../../core/test/property-helpers';
import { CARS, DEEP, GEAR, pretendServer, SECOND, type Copy, type Pretend } from './pretend-server';
import { runTogether, type, types } from './m2-loot-rig';

runTogether();
/** The path with its last part, or the part `up` from the end, in capitals. */
const upper = (p: string, up = 0) => p.split('/').map((x, i, all) => (i === all.length - 1 - up ? x.toUpperCase() : x)).join('/');
const MAP = 'mpmissions/demo.island';
/** The map lies beside mpmissions: Studio does not support that (docs/records/what-studio-supports.md), so whatever the owner does, no folder is made and the server stays as it was. */
const BESIDE = 'map', IN = 'in mpmissions', OUT = 'beside mpmissions';
async function refused(p: Pretend, was: Map<string, { bytes: Buffer }>) {
  expect(await p.export(), p.said('A folder was made')).toBe(false); const now = await p.look(); expect(now.blocked).toBe(true); expect(now.checks.map((c: any) => c.id)).toEqual(['one-map']); expect(now.checks[0].items[0].path).toBe('server-copy/mpmissions'); expect(now.files).toEqual([]);
  expect((await p.s.post('/api/export', { token: now.token })).status).toBe(409); expect([...p.server.all()].map(([f, { bytes }]) => [f, bytes.toString('hex')])).toEqual([...was].map(([f, { bytes }]) => [f, bytes.toString('hex')]));
}

describe.concurrent('the server is right after Export was followed to the letter', () => {
  it('ordinary evenings: loot files, stock, a folder copied in part, not at all, or told later, and a restore', async () => {
    const p = await pretendServer(); await p.stock(GEAR, 31); await p.export('part', 1); await p.load(GEAR); await p.export();
    p.put(GEAR, types(type('DG_Crowbar', 9, 3))); await p.export('said later'); await p.stock(GEAR, 5); await p.export('none'); await p.stop(GEAR); await p.export(); await p.restore(p.saves()[2]!); await p.finish();
  });
  it('a price, a trader and a restore: files of the first folder reach the server half, and are then undone', async () => {
    const p = await pretendServer(); await p.price(7); await p.export('none'); await p.trader(1234.5); await p.export('part', 1); await p.restore(p.saves()[0]!); await p.export(); await p.trader(99); await p.finish();
  });
  it('mods whose loot files have the same name, one with another folder name later, and one that is taken away', async () => {
    const p = await pretendServer(); await p.load(CARS); await p.load(SECOND); await p.export(); p.rename('mods/Second', 'mods/Second New'); await p.export(); await p.stop(SECOND); await p.load('mods/Second New/types.xml'); await p.export();
    p.remove(CARS); await p.export(); await p.finish();
  });
  it('a mod may call its own folders battleye and storage_1, and a new version of it that Git does not have yet is not passed over', async () => {
    const own = 'mods/Demo Gear/battleye/notes.xml'; const p = await pretendServer({ files: { [own]: '<a/>' } }); p.put(own, '<b/>'); p.put('mods/Demo Gear/storage_1/a.xml', '<b/>'); await p.export();
    await p.load(GEAR); p.onDisk(GEAR, types(type('DG_Crowbar', 9, 3))); await p.export(); p.byHand('in Git: the new version'); await p.finish();
  });

  it('a mod that only got other capitals, after its file was copied to the server', async () => {
    const p = await pretendServer(); await p.stock(GEAR, 31); await p.stock(CARS, 7); await p.export(); await p.load(GEAR); await p.load(CARS); await p.export();
    p.rename(GEAR, upper(GEAR)); await p.export(); p.rename('mods/Demo Cars', 'mods/DEMO CARS', 'as Git sees it'); await p.export(); await p.stock(GEAR, 12); await p.stop(CARS); await p.finish();
  });
  it('folders of the map that only got other capitals', async () => {
    const p = await pretendServer(); await p.load(GEAR); await p.export(); p.rename(`${p.map}/custom`, `${p.map}/Custom`); await p.export(); p.rename(p.map, upper(p.map)); await p.stock(GEAR, 5); await p.finish();
  });

  {
    it(`what the running server keeps is never copied, replaced or deleted: a map ${IN}`, async () => {
      const p = await pretendServer({ kept: true }); const storage = `${MAP}/storage_1`; await p.stock(p.OWN, 20); await p.export();
      p.put(`${storage}/types.xml`, types(type('Old_One', 2, 1))); p.put(`${storage}/data/players.bin`, 'half'); p.put('battleye/bans.txt', ''); await p.export(); p.rename(storage, upper(storage)); await p.export(); p.remove(storage); p.remove('battleye'); await p.finish();
    });
    for (const [name, file] of [['cfgeconomycore.xml', 'CORE'], ['cfglimitsdefinition.xml', 'LIMITS']] as const) it(`${name} of the map goes missing and comes back: a map ${IN}`, async () => {
      const p = await pretendServer(); await p.load(GEAR); await p.load(CARS); await p.export(); p.takeAway(p[file]); await p.export(); p.putBack(); await p.stop(CARS); p.rename(p[file], upper(p[file])); await p.finish();
    });
    it(`what the running server keeps is never copied, replaced or deleted: a map ${OUT}`, async () => {
      const p = await pretendServer({ map: BESIDE, kept: true }); const was = p.server.all(); const storage = `${BESIDE}/storage_1`; await p.stock(p.OWN, 20); await refused(p, was);
      p.put(`${storage}/types.xml`, types(type('Old_One', 2, 1))); p.put('battleye/bans.txt', ''); await refused(p, was); p.rename(storage, upper(storage)); await refused(p, was); p.remove(storage); p.remove('battleye'); await refused(p, was);
    });
    for (const [name, file] of [['cfgeconomycore.xml', 'CORE'], ['cfglimitsdefinition.xml', 'LIMITS']] as const) it(`${name} of the map goes missing and comes back: a map ${OUT}`, async () => {
      const p = await pretendServer({ map: BESIDE }); const was = p.server.all(); await p.load(GEAR); await p.load(CARS); await refused(p, was); p.takeAway(p[file]); expect((await p.look()).blocked).toBe(true); expect(await p.export()).toBe(false); p.putBack(); await p.stop(CARS); p.rename(p[file], upper(p[file])); await refused(p, was);
    });
  }

  it('two lines of work in Git that are joined, and a restore to before one of the steps', async () => {
    const p = await pretendServer(); await p.load(GEAR); await p.export();
    await p.joined(async () => { await p.load(CARS); p.rename('mods/Demo Gear', 'mods/DEMO GEAR'); }, async () => { await p.stock(p.OWN, 20); await p.price(9); }); await p.export(); await p.stock(GEAR, 6); await p.export(); await p.restore(p.saves()[2]!); await p.finish();
  });

  it('a save that fails because Git is locked, and works at the second try', async () => {
    const p = await pretendServer(); await p.load(GEAR); await p.export(); await p.stock(GEAR, 9, true); await p.export('part', 0); await p.stock(p.OWN, 11, true); await p.finish();
  });
});

type Step = { do: 'load' | 'stop' | 'update' | 'gone'; file: string; to: number } | { do: 'stock'; file: string; to: number } | { do: 'price' | 'trader'; to: number } | { do: 'capitals'; file: string; part: number; told: boolean }
  | { do: 'away'; what: 'CORE' | 'LIMITS' } | { do: 'back' } | { do: 'restore'; point: number } | { do: 'kept'; to: number } | { do: 'export'; how: Copy; after: number };
const file = fc.constantFrom(GEAR, CARS, DEEP); const to = fc.integer({ min: 1, max: 40 }); const on = <T extends string>(...what: T[]) => fc.constantFrom(...what);
const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ do: on('load'), file, to }) }, { weight: 2, arbitrary: fc.record({ do: on('stop'), file, to }) }, { weight: 3, arbitrary: fc.record({ do: on('stock'), file, to }) },
  { weight: 2, arbitrary: fc.record({ do: on('price', 'trader'), to }) }, { weight: 2, arbitrary: fc.record({ do: on('update'), file, to }) }, { weight: 1, arbitrary: fc.record({ do: on('gone'), file, to }) },
  { weight: 3, arbitrary: fc.record({ do: on('capitals'), file, part: fc.integer({ min: 1, max: 3 }), told: fc.boolean() }) }, { weight: 1, arbitrary: fc.record({ do: on('away'), what: on('CORE', 'LIMITS') }) },
  { weight: 2, arbitrary: fc.record({ do: on('back') }) }, { weight: 2, arbitrary: fc.record({ do: on('restore'), point: fc.nat() }) }, { weight: 1, arbitrary: fc.record({ do: on('kept'), to }) },
  { weight: 7, arbitrary: fc.record({ do: on('export'), how: on<Copy>('all', 'all', 'all', 'part', 'none', 'said later'), after: fc.nat() }) },
);
const RUNS = 1; const did = new Map<string, number>();

async function play(map: string, steps: Step[]): Promise<void> {
  const p = await pretendServer({ map, kept: true }); const was = p.server.all(); const beside = map === BESIDE;
  for (const t of steps) {
    const has = 'file' in t && !!p.inWork(t.file); const odd = p.mayStop().filter((f) => f !== 'mpmissions').length > 0; // while something of the map or a mod is missing, the owner puts that right first
    if (t.do === 'export') { const made = await p.export(t.how, t.after); if (beside) expect(made, p.said('A folder was made')).toBe(false); continue; }
    if (t.do === 'back') { if (p.isAway().length) p.putBack(); continue; }
    if (t.do === 'restore') { const ids = p.saves(); const id = ids[t.point % ids.length]; if (id && !odd && !p.isAt(id)) await p.restore(id); continue; }
    if (t.do === 'update') { p.put(t.file, types(type(t.file === GEAR ? 'DG_Crowbar' : t.file === CARS ? 'DC_Wheel' : 'DP_One', t.to, 1))); continue; }
    if (t.do === 'capitals') { if (has) { const at = p.inWork(t.file)!; const parts = at.split('/'); const k = Math.min(t.part, parts.length - 1); const name = parts[k]!; const next = name === name.toUpperCase() ? name.toLowerCase() : name.toUpperCase(); p.rename(parts.slice(0, k + 1).join('/'), [...parts.slice(0, k), next].join('/'), t.told ? 'told' : 'as Git sees it'); } continue; }
    if (odd) continue;
    if (t.do === 'load') { if (has && !p.isLoaded(t.file)) await p.load(t.file); } else if (t.do === 'stop') { if (p.isLoaded(t.file)) await p.stop(t.file); }
    else if (t.do === 'stock') { if (has && !p.bytes(t.file).includes(`<nominal>${t.to}<`)) await p.stock(t.file, t.to); } else if (t.do === 'price') { if (!p.bytes('mods/Bundle/Market/Rifles.json').includes(`"MaxPriceThreshold": ${t.to},`)) await p.price(t.to); }
    else if (t.do === 'trader') { if (!p.bytes(p.TRADERS).includes(`|${t.to}.000000 `)) await p.trader(t.to); }
    else if (t.do === 'gone') { if (has) p.remove(t.file); } else if (t.do === 'away') p.takeAway(p[t.what]); else if (t.do === 'kept') p.put(`${map}/storage_1/types.xml`, types(type('Old_One', t.to, 1)));
  }
  if (beside) { if (p.isAway().length) p.putBack(); await refused(p, was); } else await p.finish();
  for (const [k, n] of p.did) did.set(k, (did.get(k) ?? 0) + n);
}

describe('the server is right after random evenings', () => {
  it('whatever the owner did, and in whatever order', async () => {
    // 9: an evening that went wrong before the repairs of 29 December, so that the one of a normal run is not an easy one
    const run = params(RUNS); const random = fc.array(step, { minLength: 9, maxLength: 12 }).map((more): Step[] => [{ do: 'load', file: GEAR, to: 1 }, { do: 'export', how: 'all', after: 0 }, ...more]);
    await fc.assert(fc.asyncProperty(on(MAP, BESIDE), random, play), { seed: process.env.PROPERTY_SEED ? run.seed : 9, numRuns: run.numRuns, endOnFailure: true });
    if (process.env.PROPERTY_SEED || process.env.PROPERTY_RUNS) console.log(JSON.stringify([...did].sort()));
  }, 180_000 * (params(RUNS).numRuns! + 2));
});
