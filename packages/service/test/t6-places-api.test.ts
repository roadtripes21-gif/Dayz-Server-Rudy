// Step T6 (21 Dec 2026, owner-approved mock-ups 7 and 8): the 'zone-delete' and 'trader-remove' proposals through the real HTTP service, with
// approve, apply, the snapshot check, conflicts and rollback, in throw-away Git repos holding SYNTHETIC files. The real server-copy/ is never written.
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseTradersMap } from '@studio/core';
import { removeMapLines } from '../src/api/places';
import { makeRig, rollBack, ZONE, MAP, zoneJson, type Rig } from './api-helpers';

const rigs: Rig[] = [];
afterEach(async () => { while (rigs.length) await rigs.pop()!.cleanup(); });
const BUNDLE = 'server-copy/mods/DayZ-Expansion-Bundle';
const WORLD = `${BUNDLE}/traderzones/World.json`;
const SMALL = `${BUNDLE}/traderzones/Small.json`;
const commitAll = (rig: Rig, m: string) => { rig.repo.git('add', '-A'); rig.repo.git('commit', '-qm', m); };
// Test Zone (api-helpers) is at 7500 0 7500, radius 150
const IN1 = 'A.Weapons|7510.0 0.0 7500.0|0.0 0.0 0.0|';
const IN2 = 'B.Weapons|7490.0 0.0 7520.0|0.0 0.0 0.0|Shirt';
const OUT = 'C.Weapons|100.0 0.0 100.0|0.0 0.0 0.0|';
async function rig(mapText: string | null, extra: Record<string, string> = {}) {
  const r = await makeRig(); rigs.push(r);
  if (mapText === null) r.repo.git('rm', '-q', MAP); else r.repo.write(MAP, mapText);
  for (const [p, t] of Object.entries(extra)) r.repo.write(p, t);
  commitAll(r, 'setup');
  return r;
}
const text = (r: Rig, p: string) => new TextDecoder().decode(r.repo.read(p));
const gone = (r: Rig, p: string) => !existsSync(join(r.repo.root, p));
async function applyOne(r: Rig, req: unknown) {
  const p = await r.post('/api/proposals', req);
  expect(p.status, JSON.stringify(p.body)).toBe(201);
  const a = await r.post(`/api/proposals/${p.body.id}/approve`, {});
  expect(a.status, JSON.stringify(a.body)).toBe(200);
  const b = await r.post('/api/batches', { proposalIds: [p.body.id] });
  expect(b.status, JSON.stringify(b.body)).toBe(201);
  return { proposal: p.body, batch: b.body };
}

describe('T6: delete a zone (zone-delete)', () => {
  it('keeps its traders by default: the zone file goes, traders.map is not touched; the snapshot check passes; rollback brings the zone back', async () => {
    const map = `${IN1}\n${OUT}\n`;
    const r = await rig(map);
    const { proposal, batch } = await applyOne(r, { kind: 'zone-delete', path: ZONE });
    expect(proposal.summary).toBe('Delete zone Test Zone (Test.json)');
    expect(proposal.preview.notes.join(' ')).toMatch(/The trader standing in this zone stays in .* and shows under another zone it stands in, or under "Not in a zone"/);
    expect(gone(r, ZONE)).toBe(true);
    expect(text(r, MAP)).toBe(map);
    expect(r.repo.git('show', '--name-status', '--format=', 'HEAD').trim()).toContain(`D\t${ZONE}`);
    expect((await r.get(`/api/snapshots/verify?batch=${batch.batch}`)).body.ok).toBe(true);
    const h = (await r.get('/api/history')).body.batches[0];
    expect(h.files).toEqual([expect.objectContaining({ path: ZONE, deleted: true })]);
    const rb = await rollBack(r.post, `studio/${batch.batch}-before`);
    expect(rb.status, JSON.stringify(rb.body)).toBe(201);
    expect(text(r, ZONE)).toBe(zoneJson());
  });

  it('with "remove its traders": the lines of the traders in the zone go, every other line is kept byte for byte', async () => {
    const r = await rig(`${IN1}\r\n${OUT}\r\n${IN2}\r\n`);
    const { proposal, batch } = await applyOne(r, { kind: 'zone-delete', path: ZONE, removeTraders: true });
    expect(proposal.summary).toBe('Delete zone Test Zone (Test.json) and its 2 traders');
    expect(gone(r, ZONE)).toBe(true);
    expect(text(r, MAP)).toBe(`${OUT}\r\n`);
    expect((await r.get(`/api/snapshots/verify?batch=${batch.batch}`)).body.ok).toBe(true);
  });

  it('with "remove its traders" when they are the only lines: traders.map is deleted too', async () => {
    const r = await rig(`${IN1}\n${IN2}`);
    const { proposal } = await applyOne(r, { kind: 'zone-delete', path: ZONE, removeTraders: true });
    expect(proposal.preview.notes.join(' ')).toMatch(/so that file is deleted too/);
    expect(gone(r, ZONE)).toBe(true);
    expect(gone(r, MAP)).toBe(true);
  });

  it('a trader standing in two zones belongs to the smaller one (as the screen groups them): deleting the bigger zone does not remove it', async () => {
    const small = zoneJson().replace('"Test Zone"', '"Small"').replace('150.0', '15.0');
    const r = await rig(`${IN1}\n${IN2}\n`, { [SMALL]: small });
    await applyOne(r, { kind: 'zone-delete', path: ZONE, removeTraders: true });
    expect(text(r, MAP)).toBe(`${IN1}\n`); // IN1 is 10 from the middle: inside Small (15), so it stays; IN2 is 22 away: only in Test Zone
  });

  it('World.json cannot be deleted; nor any file that is not a zone file', async () => {
    const r = await rig(null, { [WORLD]: zoneJson() });
    const w = await r.post('/api/proposals', { kind: 'zone-delete', path: WORLD });
    expect(w.status).toBe(422);
    expect(w.body.error.message).toMatch(/World\.json/);
    expect((await r.post('/api/proposals', { kind: 'zone-delete', path: `${BUNDLE}/Market/Test_Category.json` })).status).toBe(400);
    expect((await r.post('/api/proposals', { kind: 'zone-delete', path: ZONE, removeTraders: 'yes' })).status).toBe(400);
  });

  it('is stale once the zone file changes; and once a zone that changes who stands in it is added', async () => {
    const r = await rig(`${IN1}\n${OUT}\n`);
    const a = (await r.post('/api/proposals', { kind: 'zone-delete', path: ZONE, removeTraders: true })).body;
    r.repo.write(SMALL, zoneJson().replace('"Test Zone"', '"Small"').replace('150.0', '30.0')); commitAll(r, 'owner added a zone');
    expect((await r.get(`/api/proposals/${a.id}`)).body.status).toBe('stale'); // IN1 now stands in Small: the proposal would remove other lines
    const b = (await r.post('/api/proposals', { kind: 'zone-delete', path: ZONE })).body;
    r.repo.write(ZONE, zoneJson().replace('150.0', '160.0')); commitAll(r, 'owner edited the zone');
    expect((await r.get(`/api/proposals/${b.id}`)).body.status).toBe('stale');
  });

  it('re-check R-28: a pending "keep its traders" delete does NOT go stale when an unrelated zone is added elsewhere', async () => {
    const r = await rig(`${IN1}\n${OUT}`);
    const p = (await r.post('/api/proposals', { kind: 'zone-delete', path: ZONE })).body;
    await applyOne(r, { kind: 'zone-new', name: 'Far Away', position: [2000, 0, 2000], radius: 50 });
    expect((await r.get(`/api/proposals/${p.id}`)).body.status).toBe('pending');
  });

  it('Codex X-7 (automatic check 4): a pending "keep its traders" delete goes stale once another batch removes the trader it talks about', async () => {
    const r = await rig(`${IN1}\n${OUT}`);
    const p = (await r.post('/api/proposals', { kind: 'zone-delete', path: ZONE })).body;
    expect(p.preview.notes.join(' ')).toMatch(/trader standing in this zone/);
    await applyOne(r, { kind: 'trader-remove', file: MAP, lines: [0] });
    const q = (await r.get(`/api/proposals/${p.id}`)).body;
    expect(q.status).toBe('stale');
    expect((await r.post(`/api/proposals/${p.id}/approve`, {})).status).not.toBe(200);
    // made again now, it says nothing about traders, and applies
    const again = await applyOne(r, { kind: 'zone-delete', path: ZONE });
    expect(again.proposal.preview.notes.join(' ')).not.toMatch(/trader standing in this zone/);
  });

  it('clashes with any other proposal that changes the same zone file, and they cannot be applied together', async () => {
    const r = await rig(`${OUT}\n`);
    const del = (await r.post('/api/proposals', { kind: 'zone-delete', path: ZONE })).body;
    const edit = (await r.post('/api/proposals', { kind: 'zone', file: ZONE, radius: 200 })).body;
    expect((await r.get(`/api/proposals/${del.id}`)).body.conflictsWith).toEqual([edit.id]);
    expect((await r.get(`/api/proposals/${edit.id}`)).body.conflictsWith).toEqual([del.id]);
    expect((await r.post(`/api/proposals/${del.id}/approve`, {})).body.error.code).toBe('conflict');
  });
});

describe('T6: remove a placed trader (trader-remove)', () => {
  it('takes the chosen lines out; the rest stay byte for byte; the trader files are kept', async () => {
    const r = await rig(`${IN1}\n${OUT}\n${IN2}\n`);
    const { proposal, batch } = await applyOne(r, { kind: 'trader-remove', file: MAP, lines: [1] });
    expect(proposal.summary).toBe('Remove placed trader: C.Weapons');
    expect(proposal.preview.fields).toEqual([expect.objectContaining({ item: 'C.Weapons', field: 'traders.map line 2', after: 'removed' })]);
    expect(text(r, MAP)).toBe(`${IN1}\n${IN2}\n`);
    expect((await r.get(`/api/snapshots/verify?batch=${batch.batch}`)).body.ok).toBe(true);
  });

  it('real-like lines that all start "ExpansionTrader": any one line can be removed, in LF and CRLF files (block 4 review, R-11)', async () => {
    const lines = ['ExpansionTraderAIMariaBlack.Weapons|7510.0 0.0 7500.0|0.0 0.0 0.0|', 'ExpansionTraderAIMariaBlack.Medicals|7505.0 0.0 7500.0|0.0 0.0 0.0|',
      'ExpansionTraderAIMariaBlack.Clothing|100.0 0.0 100.0|0.0 0.0 0.0|', 'ExpansionTraderAIMarkus.Weapons|7490.0 0.0 7520.0|0.0 0.0 0.0|'];
    for (const eol of ['\n', '\r\n']) {
      for (let i = 0; i < lines.length; i++) {
        const r = await rig(lines.join(eol) + eol);
        const { batch } = await applyOne(r, { kind: 'trader-remove', file: MAP, lines: [i] });
        expect(text(r, MAP)).toBe(lines.filter((_, k) => k !== i).join(eol) + eol);
        expect((await r.get(`/api/snapshots/verify?batch=${batch.batch}`)).body.ok).toBe(true);
        await rigs.pop()!.cleanup();
      }
    }
    // a zone delete with its traders, none of them the last line
    const r = await rig(lines.join('\r\n'));
    await applyOne(r, { kind: 'zone-delete', path: ZONE, removeTraders: true });
    expect(text(r, MAP)).toBe(lines[2]);
  }, 240000); // eight saves of its own: on GitHub's Windows close to the usual minute (the owner's yes of 29 December 2026)

  it('the last line of a file with no final newline goes with the line break before it, so the file keeps its layout', async () => {
    const r = await rig(`${IN1}\r\n${OUT}\r\n${IN2}`);
    await applyOne(r, { kind: 'trader-remove', file: MAP, lines: [1, 2] });
    expect(text(r, MAP)).toBe(IN1);
  });

  it('removing every line deletes traders.map; rollback brings it back with its exact bytes', async () => {
    const map = `${IN1}\n${OUT}\n`;
    const r = await rig(map);
    const { proposal, batch } = await applyOne(r, { kind: 'trader-remove', file: MAP, lines: [0, 1] });
    expect(proposal.preview.notes.join(' ')).toMatch(/last trader lines .* so the file is deleted/);
    expect(gone(r, MAP)).toBe(true);
    expect((await r.get(`/api/snapshots/verify?batch=${batch.batch}`)).body.ok).toBe(true);
    await rollBack(r.post, `studio/${batch.batch}-before`);
    expect(text(r, MAP)).toBe(map);
  });

  it('a line that is not there, or no lines, is refused', async () => {
    const r = await rig(`${IN1}\n`);
    expect((await r.post('/api/proposals', { kind: 'trader-remove', file: MAP, lines: [3] })).status).toBe(404);
    expect((await r.post('/api/proposals', { kind: 'trader-remove', file: MAP, lines: [] })).status).toBe(400);
    expect((await r.post('/api/proposals', { kind: 'trader-remove', file: MAP, lines: [-1] })).status).toBe(400);
  });

  it('a removal that deletes traders.map clashes with a move of a trader in it', async () => {
    const r = await rig(`${IN1}\n${OUT}\n`);
    const all = (await r.post('/api/proposals', { kind: 'trader-remove', file: MAP, lines: [0, 1] })).body;
    const move = (await r.post('/api/proposals', { kind: 'trader-position', file: MAP, index: 1, position: [101, 0, 100] })).body;
    expect((await r.get(`/api/proposals/${all.id}`)).body.conflictsWith).toEqual([move.id]);
    expect((await r.get(`/api/proposals/${move.id}`)).body.conflictsWith).toEqual([all.id]);
  });
});

describe('T6: two proposals taking lines out of one traders.map go together (mock-up 8: a zone with its traders, and a trader on its own)', () => {
  const both = async (r: Rig, reqs: unknown[]) => {
    const ids: string[] = [];
    for (const q of reqs) { const p = await r.post('/api/proposals', q); expect(p.status, JSON.stringify(p.body)).toBe(201); expect(p.body.conflictsWith).toEqual([]); ids.push(p.body.id); }
    for (const id of ids) expect((await r.post(`/api/proposals/${id}/approve`, {})).status).toBe(200);
    return r.post('/api/batches', { proposalIds: ids });
  };
  it.each([
    ['last line with no final newline, and the one before (their own edits would overlap)', `${IN1}\n${OUT}\n${IN2}`, [[1], [2]], IN1],
    ['first and middle, CRLF', `${IN1}\r\n${OUT}\r\n${IN2}\r\n`, [[0], [1]], `${IN2}\r\n`],
  ])('%s', async (_n, map, sets, want) => {
    const r = await rig(map as string);
    const b = await both(r, (sets as number[][]).map((lines) => ({ kind: 'trader-remove', file: MAP, lines })));
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    expect(text(r, MAP)).toBe(want);
    expect((await r.get(`/api/snapshots/verify?batch=${b.body.batch}`)).body.ok).toBe(true);
  });
  it('together they take out every line: traders.map is deleted, as one proposal would do; rollback brings it back', async () => {
    const map = `${IN1}\n${OUT}\n${IN2}`;
    const r = await rig(map);
    const b = await both(r, [{ kind: 'zone-delete', path: ZONE, removeTraders: true }, { kind: 'trader-remove', file: MAP, lines: [1] }]);
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    expect(gone(r, ZONE)).toBe(true);
    expect(gone(r, MAP)).toBe(true);
    const h = (await r.get('/api/history')).body.batches[0];
    expect(h.files.find((f: any) => f.path === MAP)).toMatchObject({ deleted: true });
    expect((await r.get(`/api/snapshots/verify?batch=${b.body.batch}`)).body.ok).toBe(true);
    await rollBack(r.post, `studio/${b.body.batch}-before`);
    expect(text(r, MAP)).toBe(map);
    expect(text(r, ZONE)).toBe(zoneJson());
  });
  it('a move of a line another proposal takes out is refused in one batch, and nothing changes', async () => {
    const map = `${IN1}\n${OUT}\n`;
    const r = await rig(map);
    const b = await both(r, [{ kind: 'trader-remove', file: MAP, lines: [1] }, { kind: 'trader-position', file: MAP, index: 1, position: [101, 0, 100] }]);
    expect(b.status).toBe(409);
    expect(b.body.error.code).toBe('conflict');
    expect(text(r, MAP)).toBe(map);
  });
  it('a zone delete that takes out the only line clashes with placing a trader', async () => {
    const r = await rig(`${IN1}\n`);
    const WEAPONS = `${BUNDLE}/traders/Weapons.json`;
    r.repo.write(WEAPONS, '{"m_Version": 13, "DisplayName": "Weapons", "Categories": [], "Items": {}}'); commitAll(r, 'trader file');
    const ids: string[] = [];
    for (const q of [{ kind: 'zone-delete', path: ZONE, removeTraders: true }, { kind: 'trader-place', file: MAP, lines: [{ trader: WEAPONS, character: 'Z', position: [1, 0, 1], facing: 0 }] }]) ids.push((await r.post('/api/proposals', q)).body.id);
    expect((await r.get(`/api/proposals/${ids[0]}`)).body.conflictsWith).toEqual([ids[1]]);
  });
});

describe('T6: removeMapLines keeps every other byte', () => {
  const enc = new TextEncoder(); const dec = new TextDecoder('utf-8', { ignoreBOM: true });
  const run = (t: string, lines: number[]) => {
    const buf = enc.encode(t);
    const r = removeMapLines('x/traders.map', buf, parseTradersMap(buf), lines);
    if (r.deletesFile) return null;
    let out = t; for (const e of [...r.file.edits].sort((a, b) => b.start - a.start)) out = dec.decode(enc.encode(out).subarray(0, e.start)) + e.text + dec.decode(enc.encode(out).subarray(e.end));
    return out;
  };
  it.each([
    ['first of three, final newline', `${IN1}\n${OUT}\n${IN2}\n`, [0], `${OUT}\n${IN2}\n`],
    ['middle, CRLF', `${IN1}\r\n${OUT}\r\n${IN2}\r\n`, [1], `${IN1}\r\n${IN2}\r\n`],
    ['last, no final newline', `${IN1}\n${OUT}\n${IN2}`, [2], `${IN1}\n${OUT}`],
    ['last two, no final newline', `${IN1}\n${OUT}\n${IN2}`, [1, 2], IN1],
    ['first and last, no final newline', `${IN1}\n${OUT}\n${IN2}`, [0, 2], OUT],
    ['a malformed line that stays is kept as it is', `broken\n${IN1}\n`, [1], 'broken\n'],
    ['blank lines between are kept', `${IN1}\n\n${OUT}\n`, [0], `\n${OUT}\n`],
    ['a BOM stays', `\uFEFF${IN1}\n${OUT}\n`, [0], `\uFEFF${OUT}\n`],
    ['every line goes: the file is deleted', `${IN1}\n${OUT}`, [0, 1], null],
  ])('%s', (_n, t, lines, want) => { expect(run(t as string, lines as number[])).toBe(want); });
});

describe('T6: removing one trader and placing another go together', () => {
  it.each([['with a final newline', `${IN1}\n${OUT}\n`, `${IN1}\n`], ['without one (the last line goes)', `${IN1}\n${OUT}`, IN1]])('%s', async (_n, map, kept) => {
    const r = await rig(map);
    const WEAPONS = `${BUNDLE}/traders/Weapons.json`;
    r.repo.write(WEAPONS, '{"m_Version": 13, "DisplayName": "Weapons", "Categories": [], "Items": {}}'); commitAll(r, 'trader file');
    const rem = (await r.post('/api/proposals', { kind: 'trader-remove', file: MAP, lines: [1] })).body;
    const add = (await r.post('/api/proposals', { kind: 'trader-place', file: MAP, lines: [{ trader: WEAPONS, character: 'Z', position: [7500, 0, 7500], facing: 0 }] })).body;
    expect(add.id, JSON.stringify(add)).toBeTruthy();
    expect((await r.get(`/api/proposals/${rem.id}`)).body.conflictsWith).toEqual([]);
    for (const p of [rem, add]) expect((await r.post(`/api/proposals/${p.id}/approve`, {})).status).toBe(200);
    const b = await r.post('/api/batches', { proposalIds: [rem.id, add.id] });
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    const eol = map.endsWith('\n') ? '' : '\n';
    expect(text(r, MAP)).toBe(`${kept}${eol}Z.Weapons|7500.0 0.0 7500.0|0.0 0.0 0.0|${map.endsWith('\n') ? '\n' : ''}`);
  });
});
