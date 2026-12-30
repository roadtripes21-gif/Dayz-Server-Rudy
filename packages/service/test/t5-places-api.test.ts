// Step T5 (21 Dec 2026): the 'zone-new' and 'trader-place' proposals through the real HTTP service, with approve, apply, the snapshot check and
// rollback, in throw-away Git repos holding SYNTHETIC files. The real server-copy/ is never written.
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { makeRig, rollBack, ZONE, MAP, TYPES, type Rig } from './api-helpers';

const rigs: Rig[] = [];
afterEach(async () => { while (rigs.length) await rigs.pop()!.cleanup(); });
const BUNDLE = 'server-copy/mods/DayZ-Expansion-Bundle';
const WEAPONS = `${BUNDLE}/traders/Weapons.json`;
const NEW_ZONE = `${BUNDLE}/traderzones/North_Harbour.json`;
const NEW_MAP = 'server-copy/mpmissions/empty.deerisle/expansion/traders/traders.map';
const commitAll = (rig: Rig, m: string) => { rig.repo.git('add', '-A'); rig.repo.git('commit', '-qm', m); };
async function rig(o: { noMap?: boolean; mapText?: string } = {}) {
  const r = await makeRig(); rigs.push(r);
  r.repo.write(WEAPONS, '{"m_Version": 13, "DisplayName": "Weapons", "Categories": [], "Items": {}}');
  if (o.noMap) r.repo.git('rm', '-q', MAP);
  if (o.mapText !== undefined) r.repo.write(MAP, o.mapText);
  commitAll(r, 'setup');
  return r;
}
const text = (r: Rig, p: string) => new TextDecoder().decode(r.repo.read(p));
const zoneReq = (o: Record<string, unknown> = {}) => ({ kind: 'zone-new', name: 'North Harbour', position: [7600, 2.5, 7400.25], radius: 150, ...o });
const line = (o: Record<string, unknown> = {}) => ({ trader: WEAPONS, character: 'ExpansionTraderMirek', position: [7510, 1, 7490.5], facing: 90, clothes: [], ...o });
async function applyOne(r: Rig, req: unknown) {
  const p = await r.post('/api/proposals', req);
  expect(p.status, JSON.stringify(p.body)).toBe(201);
  const a = await r.post(`/api/proposals/${p.body.id}/approve`, {});
  expect(a.status, JSON.stringify(a.body)).toBe(200);
  const b = await r.post('/api/batches', { proposalIds: [p.body.id] });
  expect(b.status, JSON.stringify(b.body)).toBe(201);
  return { proposal: p.body, batch: b.body };
}
const ZONE_BYTES = '{\n    "m_Version": 6,\n    "m_DisplayName": "North Harbour",\n    "Position": [\n        7600.0,\n        2.5,\n        7400.25\n    ],\n    "Radius": 150.0,\n    "BuyPricePercent": 100.0,\n    "SellPricePercent": -1.0,\n    "Stock": {}\n}';

describe('T5: where new places go', () => {
  it('names the zone folder and the traders.map that is there', async () => {
    const r = await rig();
    expect((await r.get('/api/traders/new-places')).body).toEqual({ zoneFolder: `${BUNDLE}/traderzones`, zoneProblem: null, tradersMap: MAP, tradersMapNew: null, tradersMapProblem: null });
  });
  it('with no traders.map: names where Studio would make it (the one mission folder with db/types.xml)', async () => {
    const r = await rig({ noMap: true });
    expect((await r.get('/api/traders/new-places')).body).toMatchObject({ tradersMap: null, tradersMapNew: NEW_MAP, tradersMapProblem: null });
  });
  it('says why when there is no zone file, or two mission folders', async () => {
    const r = await rig({ noMap: true });
    r.repo.git('rm', '-q', ZONE);
    r.repo.write('server-copy/mpmissions/other.map/db/types.xml', '<types></types>');
    commitAll(r, 'odd');
    const b = (await r.get('/api/traders/new-places')).body;
    expect(b.zoneFolder).toBeNull();
    expect(b.zoneProblem).toMatch(/no trader zone file/);
    expect(b.tradersMapNew).toBeNull();
    expect(b.tradersMapProblem).toMatch(/more than one mission folder/);
    expect((await r.post('/api/proposals', zoneReq())).body.error.code).toBe('no-zone-folder');
    expect((await r.post('/api/proposals', { kind: 'trader-place', lines: [line()] })).body.error.code).toBe('no-mission-folder');
  });
});

describe('T5: each traders.map line\'s clothes, for "copy from another line"', () => {
  it('are listed with the line (empty when the line has none)', async () => {
    const r = await rig({ mapText: 'A.Weapons|1.0 2.0 3.0|0.0 0.0 0.0|GorkaEJacket_Flat, HikingBoots_Black\r\nB.Weapons|1.0 2.0 3.0|0.0 0.0 0.0|\r\nbroken line\r\n' });
    const e = (await r.get(`/api/traders-map?file=${encodeURIComponent(MAP)}`)).body.entries;
    expect(e.map((x: any) => x.clothes)).toEqual([['GorkaEJacket_Flat', 'HikingBoots_Black'], [], []]);
  });
});

describe('T5: a new zone (zone-new)', () => {
  it('approve and apply make the file in the zone folder, in the layout of the zone files there; the screen lists it; rollback removes it', async () => {
    const r = await rig();
    const p = await r.post('/api/proposals', zoneReq());
    expect(p.body.preview.fields.map((f: any) => [f.field, f.before, f.after])).toEqual([
      ['New zone file', null, 'North_Harbour.json'], ['Position[0]', null, 7600], ['Position[1]', null, 2.5], ['Position[2]', null, 7400.25],
      ['Radius', null, 150], ['BuyPricePercent', null, 100], ['SellPricePercent', null, -1],
    ]);
    expect(p.body.preview.bytes[0].after).toBe(ZONE_BYTES);
    await r.post(`/api/proposals/${p.body.id}/approve`, {});
    const b = await r.post('/api/batches', { proposalIds: [p.body.id] });
    expect(b.status).toBe(201);
    expect(text(r, NEW_ZONE)).toBe(ZONE_BYTES);
    const zones = (await r.get('/api/zones')).body.zones;
    expect(zones.find((z: any) => z.path === NEW_ZONE)).toMatchObject({ name: 'North Harbour', ok: true, position: [7600, 2.5, 7400.25], radius: 150, buyPercent: 100, sellPercent: -1 });
    expect((await r.get(`/api/snapshots/verify?batch=${b.body.batch}`)).body.ok).toBe(true);
    const h = (await r.get('/api/history')).body.batches[0];
    expect(h.files[0]).toMatchObject({ path: NEW_ZONE, created: true });
    expect((await rollBack(r.post, `studio/${b.body.batch}-before`)).status).toBe(201);
    expect(existsSync(join(r.repo.root, NEW_ZONE))).toBe(false);
  });

  it('copies line endings, final newline and indent from the zone file there', async () => {
    const r = await rig();
    r.repo.write(ZONE, '{\r\n  "m_Version": 6,\r\n  "m_DisplayName": "Test Zone",\r\n  "Position": [7500.0, 0.0, 7500.0],\r\n  "Radius": 150.0,\r\n  "BuyPricePercent": 100.0,\r\n  "SellPricePercent": -1.0,\r\n  "Stock": {}\r\n}\r\n');
    commitAll(r, 'crlf zone');
    await applyOne(r, zoneReq());
    const t = text(r, NEW_ZONE);
    expect(t.startsWith('{\r\n  "m_Version": 6,\r\n  "m_DisplayName": "North Harbour",\r\n  "Position": [\r\n    7600.0,')).toBe(true);
    expect(t.endsWith('"Stock": {}\r\n}\r\n')).toBe(true);
    expect(t.includes('\n') && !/[^\r]\n/.test(t)).toBe(true);
  });

  it('refuses what cannot be written, plainly', async () => {
    const r = await rig();
    const code = async (o: Record<string, unknown>) => (await r.post('/api/proposals', zoneReq(o))).body.error?.code;
    const msg = async (o: Record<string, unknown>) => (await r.post('/api/proposals', zoneReq(o))).body.error?.message;
    expect(await code({ name: '   ' })).toBe('bad-request');
    expect(await msg({ name: 'Bad "quote"' })).toMatch(/letters, numbers, spaces/);
    expect(await msg({ name: '!!!' })).toMatch(/letters, numbers, spaces/);
    expect(await msg({ name: 'ÜÏ É' })).toMatch(/at least one letter or number from A to Z/);
    expect(await msg({ name: 'con' })).toMatch(/cannot be used as a file name on Windows/);
    for (const n of ['com0', 'LPT0', 'com9', 'nul']) expect(await msg({ name: n })).toMatch(/cannot be used as a file name on Windows/);
    expect(await msg({ name: 'x'.repeat(65) })).toMatch(/at most 64/);
    expect(await msg({ radius: 0 })).toMatch(/Radius must be from 1 to 2000/);
    expect(await msg({ radius: 2001 })).toMatch(/Radius must be from 1 to 2000/);
    expect(await msg({ position: [16385, 0, 0] })).toMatch(/x must be from 0 to 16384/);
    expect(await msg({ position: [0, 1001, 0] })).toMatch(/y must be from 0 to 1000/);
    expect(await msg({ position: [0, 0] })).toMatch(/three numbers/);
    expect(await code({ name: 'test' })).toBe('zone-exists'); // Test.json is there; Windows names ignore case
    expect(await msg({ position: [1e21, 0, 0] })).toMatch(/x must be from/);
  });

  it('warns when another zone already shows the same name in game', async () => {
    const r = await rig();
    expect((await r.post('/api/proposals', zoneReq({ name: 'Test Zone' }))).body.preview.warnings).toEqual(['Another zone file already shows the name "Test Zone" in game.']);
  });

  it('a proposal is stale when a file of that name appears before it is applied, and nothing is overwritten', async () => {
    const r = await rig();
    const p = await r.post('/api/proposals', zoneReq());
    await r.post(`/api/proposals/${p.body.id}/approve`, {});
    r.repo.write(NEW_ZONE, '{"theirs": 1}'); commitAll(r, 'owner');
    expect((await r.get(`/api/proposals/${p.body.id}`)).body.status).toBe('stale');
    expect((await r.post('/api/batches', { proposalIds: [p.body.id] })).body.error.code).toBe('stale-proposal');
    expect(text(r, NEW_ZONE)).toBe('{"theirs": 1}');
  });

  it('two proposals that make the same file conflict; only one can be approved', async () => {
    const r = await rig();
    const a = await r.post('/api/proposals', zoneReq());
    const b = await r.post('/api/proposals', zoneReq({ radius: 300 }));
    expect(b.body.conflictsWith).toEqual([a.body.id]);
    await r.post(`/api/proposals/${a.body.id}/approve`, {});
    expect((await r.post(`/api/proposals/${b.body.id}/approve`, {})).body.error.code).toBe('conflict');
  });

  it('a new zone and a types change go in one batch', async () => {
    const r = await rig();
    const z = await r.post('/api/proposals', zoneReq());
    const t = await r.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 });
    for (const id of [z.body.id, t.body.id]) await r.post(`/api/proposals/${id}/approve`, {});
    const b = await r.post('/api/batches', { proposalIds: [z.body.id, t.body.id] });
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    expect(text(r, NEW_ZONE)).toBe(ZONE_BYTES);
  });
});

describe('T5: placing traders (trader-place)', () => {
  it('adds lines at the end of traders.map; the lines there are not changed', async () => {
    const r = await rig();
    const before = text(r, MAP);
    const { proposal } = await applyOne(r, { kind: 'trader-place', file: MAP, lines: [line(), line({ character: 'ExpansionTraderHelga', position: [7500, 0, 7500], facing: 0, clothes: ['GorkaEJacket_Flat', 'HikingBoots_Black'] })] });
    expect(proposal.preview.fields.map((f: any) => f.field)).toEqual(['New traders.map line 2', 'New traders.map line 3']);
    expect(text(r, MAP)).toBe(`${before}ExpansionTraderMirek.Weapons|7510.0 1.0 7490.5|90.0 0.0 0.0|\nExpansionTraderHelga.Weapons|7500.0 0.0 7500.0|0.0 0.0 0.0|GorkaEJacket_Flat,HikingBoots_Black\n`);
    const entries = (await r.get(`/api/traders-map?file=${encodeURIComponent(MAP)}`)).body.entries;
    expect(entries.map((e: any) => e.name)).toEqual(['ExpansionTraderMirek.Weapons', 'ExpansionTraderMirek.Weapons', 'ExpansionTraderHelga.Weapons']);
  });

  it('keeps CRLF and a missing final newline when adding', async () => {
    const r = await rig({ mapText: 'A.Weapons|1.0 2.0 3.0|0.0 0.0 0.0|\r\nB.Weapons|1.0 2.0 3.0|0.0 0.0 0.0|' });
    await applyOne(r, { kind: 'trader-place', file: MAP, lines: [line()] });
    expect(text(r, MAP)).toBe('A.Weapons|1.0 2.0 3.0|0.0 0.0 0.0|\r\nB.Weapons|1.0 2.0 3.0|0.0 0.0 0.0|\r\nExpansionTraderMirek.Weapons|7510.0 1.0 7490.5|90.0 0.0 0.0|');
  });

  it('with no traders.map: makes it in the mission folder; a later placement adds to it; rollback removes it', async () => {
    const r = await rig({ noMap: true });
    const { proposal, batch } = await applyOne(r, { kind: 'trader-place', lines: [line()] });
    expect(proposal.preview.notes[0]).toMatch(/makes it at server-copy\/mpmissions\/empty\.deerisle\/expansion\/traders\/traders\.map/);
    expect(text(r, NEW_MAP)).toBe('ExpansionTraderMirek.Weapons|7510.0 1.0 7490.5|90.0 0.0 0.0|');
    // the one-line file has no line ending yet: the first line added sets it (LF, like the reference server's)
    await applyOne(r, { kind: 'trader-place', file: NEW_MAP, lines: [line({ character: 'ExpansionTraderHelga' })] });
    expect(text(r, NEW_MAP)).toBe('ExpansionTraderMirek.Weapons|7510.0 1.0 7490.5|90.0 0.0 0.0|\nExpansionTraderHelga.Weapons|7510.0 1.0 7490.5|90.0 0.0 0.0|');
    expect((await rollBack(r.post, `studio/${batch.batch}-before`)).status).toBe(201);
    expect(existsSync(join(r.repo.root, NEW_MAP))).toBe(false);
  });

  it('warns, and still places, a trader outside every trading zone', async () => {
    const r = await rig();
    const p = await r.post('/api/proposals', { kind: 'trader-place', file: MAP, lines: [line({ position: [100, 0, 100] }), line()] });
    expect(p.status).toBe(201);
    expect(p.body.preview.warnings).toEqual(['ExpansionTraderMirek.Weapons stands outside every trading zone in the working copy (warning only: it is still placed).']);
  });

  it('refuses what a traders.map line cannot hold, plainly', async () => {
    const r = await rig();
    const msg = async (o: Record<string, unknown>, extra: Record<string, unknown> = {}) => (await r.post('/api/proposals', { kind: 'trader-place', file: MAP, lines: [line(o)], ...extra })).body.error?.message;
    expect(await msg({ character: 'Bad.Name' })).toMatch(/class name/);
    expect(await msg({ character: 'A|B' })).toMatch(/class name/);
    expect(await msg({ facing: 361 })).toMatch(/facing \(degrees\) must be from 0 to 360/);
    expect(await msg({ facing: -1 })).toMatch(/from 0 to 360/);
    expect(await msg({ clothes: ['Gorka,Pants'] })).toMatch(/clothes must be class names/);
    expect(await msg({ position: [0, 0, 16385] })).toMatch(/z must be from 0 to 16384/);
    expect(await msg({ trader: `${BUNDLE}/traders/Nope.json` })).toMatch(/was not found/);
    expect(await msg({ trader: ZONE })).toMatch(/is not a trader file/);
    expect((await r.post('/api/proposals', { kind: 'trader-place', lines: [line()] })).body.error.code).toBe('map-exists');
    expect((await r.post('/api/proposals', { kind: 'trader-place', file: MAP, lines: [] })).body.error.message).toMatch(/Give the traders/);
    expect((await r.post('/api/proposals', { kind: 'trader-place', file: MAP, lines: Array.from({ length: 51 }, () => line()) })).body.error.message).toMatch(/At most 50/);
  });

  it('refuses a trader file whose name a traders.map line cannot hold', async () => {
    const r = await rig();
    r.repo.write(`${BUNDLE}/traders/Odd.Name.json`, '{}'); commitAll(r, 'odd');
    expect((await r.post('/api/proposals', { kind: 'trader-place', file: MAP, lines: [line({ trader: `${BUNDLE}/traders/Odd.Name.json` })] })).body.error.message).toMatch(/cannot hold/);
  });

  it('refuses a trader file whose name another one has: the line could not say which was chosen (F-661)', async () => {
    const r = await rig(); const EXAMPLE = 'server-copy/mods/A pack/traders/weapons.json'; const FISH = `${BUNDLE}/traders/Fishing.json`; const place = (trader: string) => r.post('/api/proposals', { kind: 'trader-place', file: MAP, lines: [line({ trader })] });
    const early = await place(WEAPONS); expect(early.status).toBe(201); const approved = await place(WEAPONS); expect((await r.post(`/api/proposals/${early.body.id}/reject`, {})).status).toBe(200); expect((await r.post(`/api/proposals/${approved.body.id}/approve`, {})).status).toBe(200);
    r.repo.write(EXAMPLE, text(r, WEAPONS)); r.repo.write(FISH, text(r, WEAPONS)); commitAll(r, 'an example'); const before = text(r, MAP);
    for (const [mine, other] of [[WEAPONS, EXAMPLE], [EXAMPLE, WEAPONS]] as const) {
      const p = await place(mine); expect(p.status).toBe(422); expect(p.body.error).toMatchObject({ code: 'same-name', message: `Trader 1: ${mine} cannot be placed, because another trader file has the same name: ${other}. A line of traders.map gives only that name, so it would not say which of them you chose. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.` });
    }
    // one that was approved before the example came is not saved any more
    expect((await r.get(`/api/proposals/${approved.body.id}`)).body.status).toBe('stale'); expect((await r.post('/api/batches', { proposalIds: [approved.body.id] })).status).toBe(409); expect(text(r, MAP)).toBe(before);
    expect((await place(FISH)).status).toBe(201); // a name of its own is as before
    r.repo.git('rm', '-q', EXAMPLE); commitAll(r, 'example out'); expect((await place(WEAPONS)).status).toBe(201);
  });

  it('is stale when traders.map changed; two placements on one traders.map conflict', async () => {
    const r = await rig();
    const a = await r.post('/api/proposals', { kind: 'trader-place', file: MAP, lines: [line()] });
    const b = await r.post('/api/proposals', { kind: 'trader-place', file: MAP, lines: [line({ character: 'Other' })] });
    expect(b.body.conflictsWith).toEqual([a.body.id]);
    r.repo.write(MAP, text(r, MAP) + 'X.Weapons|1.0 1.0 1.0|0.0 0.0 0.0|\n'); commitAll(r, 'owner');
    expect((await r.get(`/api/proposals/${a.body.id}`)).body.status).toBe('stale');
  });

  it('a stale "make traders.map" proposal: traders.map appeared before it was applied', async () => {
    const r = await rig({ noMap: true });
    const p = await r.post('/api/proposals', { kind: 'trader-place', lines: [line()] });
    r.repo.write(NEW_MAP, 'Y.Weapons|1.0 1.0 1.0|0.0 0.0 0.0|'); commitAll(r, 'owner');
    expect((await r.get(`/api/proposals/${p.body.id}`)).body.status).toBe('stale');
  });

  it('review R-1: a trader placed in a new, unsent zone is judged against that zone, not "outside every zone"', async () => {
    const r = await rig();
    const nz = { name: 'North Harbour', position: [7600, 2.5, 7400], radius: 150 };
    const inZone = await r.post('/api/proposals', { kind: 'trader-place', file: MAP, lines: [line({ position: [7610, 2.5, 7405], newZone: nz })] });
    expect(inZone.status).toBe(201);
    expect(inZone.body.preview.warnings).toEqual([]);
    expect(inZone.body.preview.notes).toContain('Placed in the new zone North Harbour, which is its own proposal: approve and apply both.');
    const out = await r.post('/api/proposals', { kind: 'trader-place', file: MAP, lines: [line({ position: [9000, 2.5, 9000], newZone: nz })] });
    expect(out.body.preview.warnings).toEqual(['ExpansionTraderMirek.Weapons stands outside the new zone North Harbour it was placed in (warning only: it is still placed).']);
    expect((await r.post('/api/proposals', { kind: 'trader-place', file: MAP, lines: [line({ newZone: { name: '', position: [1, 1, 1], radius: 5 } })] })).status).toBe(400);
    expect((await r.post('/api/proposals', { kind: 'trader-place', file: MAP, lines: [line({ newZone: { ...nz, radius: 0 } })] })).status).toBe(422);
  });
});

describe('T5 review fixes', () => {
  it('R-3: two new zones whose names differ only in capitals conflict (one file on Windows)', async () => {
    const r = await rig();
    const a = await r.post('/api/proposals', zoneReq());
    const b = await r.post('/api/proposals', zoneReq({ name: 'north harbour' }));
    expect(b.body.conflictsWith).toEqual([a.body.id]);
  });
  it('Windows pre-mortem 2: mission and Expansion folders are found whatever their capitals, and used with their own spelling', async () => {
    const r = await rig({ noMap: true });
    // Two steps: Windows file names ignore case, so a one-step rename that only changes capitals fails there.
    r.repo.git('mv', 'server-copy/mpmissions', 'server-copy/mpmissions-tmp');
    r.repo.git('mv', 'server-copy/mpmissions-tmp', 'server-copy/MPMissions');
    r.repo.write('server-copy/MPMissions/empty.deerisle/Expansion/settings/x.json', '{}');
    commitAll(r, 'odd capitals');
    expect((await r.get('/api/traders/new-places')).body.tradersMapNew).toBe('server-copy/MPMissions/empty.deerisle/Expansion/traders/traders.map');
  });
});

// Codex block 3 review (21 Dec 2026): the reviewer's failure cases, kept as regression tests
describe('Codex X-1: a proposal that makes a file is stale when the files it was built from change', () => {
  const approve = async (r: Rig, req: unknown) => {
    const p = await r.post('/api/proposals', req);
    expect(p.status, JSON.stringify(p.body)).toBe(201);
    expect((await r.post(`/api/proposals/${p.body.id}/approve`, {})).status).toBe(200);
    return p.body.id as string;
  };
  const statusOf = async (r: Rig, id: string) => (await r.get(`/api/proposals/${id}`)).body.status;
  it('a new zone whose template zone file changed version is stale and cannot be applied (nothing is made)', async () => {
    const r = await rig();
    const id = await approve(r, zoneReq());
    r.repo.write(ZONE, text(r, ZONE).replace(/"m_Version": 6/, '"m_Version": 7'));
    commitAll(r, 'updated copy');
    expect(await statusOf(r, id)).toBe('stale');
    const b = await r.post('/api/batches', { proposalIds: [id] });
    expect(b.status).toBe(409);
    expect(b.body.error.code).toBe('stale-proposal');
    expect(r.repo.exists(NEW_ZONE)).toBe(false);
  });
  it('a new zone whose template zone file keeps its version but changes its layout (re-saved with CRLF) is stale: the new file would differ', async () => {
    const r = await rig();
    const id = await approve(r, zoneReq());
    r.repo.write(ZONE, text(r, ZONE).replace(/\r?\n/g, '\r\n'));
    commitAll(r, 're-copied zone files');
    expect(await statusOf(r, id)).toBe('stale');
    expect((await r.post('/api/batches', { proposalIds: [id] })).status).toBe(409);
  });
  it('a new zone whose only template zone file is gone is stale', async () => {
    const r = await rig();
    const id = await approve(r, zoneReq());
    r.repo.git('rm', '-q', ZONE);
    commitAll(r, 'zone gone');
    expect(await statusOf(r, id)).toBe('stale');
  });
  it('a placed trader whose trader file is gone is stale, and no traders.map is made', async () => {
    const r = await rig({ noMap: true });
    const id = await approve(r, { kind: 'trader-place', lines: [line()] });
    r.repo.git('rm', '-q', WEAPONS);
    commitAll(r, 'trader gone');
    expect(await statusOf(r, id)).toBe('stale');
    expect((await r.post('/api/batches', { proposalIds: [id] })).status).toBe(409);
    expect(r.repo.exists(NEW_MAP)).toBe(false);
  });
  it('a new traders.map is stale once a traders.map appears in the working copy, or the mission folder changes', async () => {
    const r = await rig({ noMap: true });
    const a = await approve(r, { kind: 'trader-place', lines: [line()] });
    r.repo.write(MAP, 'ExpansionTraderMirek.Weapons|1.0 1.0 1.0|0.0 0.0 0.0|');
    commitAll(r, 'a map appeared');
    expect(await statusOf(r, a)).toBe('stale');
    const q = await rig({ noMap: true });
    const b = await approve(q, { kind: 'trader-place', lines: [line()] });
    q.repo.write('server-copy/mpmissions/second.map/db/types.xml', '<types></types>');
    commitAll(q, 'second mission');
    expect(await statusOf(q, b)).toBe('stale');
  });
  it('an unchanged proposal stays approved and applies, also after an unrelated file changed', async () => {
    const r = await rig({ noMap: true });
    const z = await approve(r, zoneReq());
    const t = await approve(r, { kind: 'trader-place', lines: [line()] });
    r.repo.write(TYPES, text(r, TYPES) + '\n');
    commitAll(r, 'unrelated');
    expect(await statusOf(r, z)).toBe('approved');
    expect(await statusOf(r, t)).toBe('approved');
    expect((await r.post('/api/batches', { proposalIds: [z, t] })).status).toBe(201);
    expect(text(r, NEW_ZONE)).toBe(ZONE_BYTES);
    expect(r.repo.exists(NEW_MAP)).toBe(true);
  });
});

describe('Codex X-4: World.json is never made as a trading zone', () => {
  it('World, world and WORLD are refused even with no World.json in the working copy; a name that only contains the word is fine', async () => {
    const r = await rig();
    for (const name of ['World', 'world', 'WORLD', ' World ']) {
      const x = await r.post('/api/proposals', zoneReq({ name }));
      expect(x.status, name).toBe(422);
      expect(x.body.error.message).toMatch(/special file for the whole map/);
    }
    expect((await r.post('/api/proposals', zoneReq({ name: 'World Harbour' }))).status).toBe(201);
  });
});

describe('Codex X-5: a traders.map the engine would refuse gets no proposal', () => {
  it('a map holding just "X", or a NUL byte, is refused when the proposal is made', async () => {
    for (const s of ['X', '\0']) {
      const r = await rig({ mapText: s });
      const x = await r.post('/api/proposals', { kind: 'trader-place', file: MAP, lines: [line()] });
      expect(x.status, JSON.stringify(s)).toBe(422);
    }
  });
});
