// Which trader and which zone a request is about (Codex, 27 Dec 2026: X-6, X-8, X-9; F-460 to F-463). Between the moment the owner sees one and the moment a proposal is made, another can have come to
// stand on that line of traders.map, or have taken that file name. Then nothing may be made for the other one. Made-up files, through the real service.
import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lineMarks } from '../src/api/places';
import { M, studio } from './m2-loot-rig';

const MAP = `${M}/expansion/traders/traders.map`; const ZONES = 'server-copy/mods/Bundle/traderzones', PORT = `${ZONES}/Port.json`, CITY = `${ZONES}/City.json`;
const line = (name: string, x: number, clothes = '') => `${name}|${x} 2 300|0 0 0|${clothes}\r\n`;
const zone = (name: string, x: number, radius = 150) => JSON.stringify({ m_Version: 6, m_DisplayName: name, Position: [x, 2, 300], Radius: radius, BuyPricePercent: 100, SellPricePercent: -1, Stock: {} }, null, 4);
const FIRST = line('Demo_B.Guns', 10), RED = line('Demo_Al.Boats', 200, 'Red'), BLUE = line('Demo_Al.Boats', 200, 'Blue');
type Studio = Awaited<ReturnType<typeof studio>>;
/** As the Traders screen asks: from what the service showed it. */
const shown = async (s: Studio) => (await s.get(`/api/traders-map?file=${encodeURIComponent(MAP)}`)).body.entries.map(({ name, position, mark }: any) => ({ name, position, mark }));
const remove = async (s: Studio, ...lines: number[]) => { const all = await shown(s); return { kind: 'trader-remove', file: MAP, lines, was: lines.map((i) => all[i]) }; };
const move = async (s: Studio, index: number, x: number) => ({ kind: 'trader-position', file: MAP, index, position: [x, 2, 300], was: (await shown(s))[index] });
const zoneOf = async (s: Studio, path = PORT) => (await s.get('/api/zones')).body.zones.find((z: any) => z.path === path);
const del = async (s: Studio, o: object = { removeTraders: false }) => ({ kind: 'zone-delete', path: PORT, seen: (await zoneOf(s)).seen, ...o });
const edit = async (s: Studio, o: { x?: number; z?: number; radius?: number }) => { const { seen, position } = await zoneOf(s); return { kind: 'zone', file: PORT, seen, ...(o.x ?? o.z ? { position: [o.x ?? position[0], position[1], o.z ?? position[2]], was: { position } } : {}), ...(o.radius ? { radius: o.radius } : {}) }; };

describe('two traders with one name at one place (F-460)', () => {
  it('"Make it again" after another line went takes the one he chose, not the one that has its number now', async () => {
    const s = await studio({ [MAP]: FIRST + RED + BLUE }); const red = await s.ask(await remove(s, 1)); const blue = await s.ask(await remove(s, 2)); await s.save(await remove(s, 0)); expect(await s.status(red.id)).toBe('stale');
    const again = await s.ask(red.request); expect(again.request.lines).toEqual([0]); await s.approve(again); expect(s.text(MAP)).toBe(BLUE);
    expect((await s.ask(blue.request)).preview.fields).toEqual([expect.objectContaining({ item: 'Demo_Al.Boats', field: 'traders.map line 1' })]);
  });
  it('a new position goes to the one he chose as well', async () => {
    const s = await studio({ [MAP]: FIRST + RED + BLUE }); const red = await s.ask(await move(s, 1, 250)); await s.save(await remove(s, 0)); await s.approve(await s.ask(red.request)); expect(s.text(MAP)).toBe(line('Demo_Al.Boats', 250, 'Red') + BLUE);
  });
  it('when the one he chose is gone, the other one is left alone', async () => {
    const s = await studio({ [MAP]: FIRST + RED + BLUE }); const a = await remove(s, 1), b = await move(s, 1, 250); await s.save(await remove(s, 1));
    for (const request of [a, b]) expect(await s.refused(request)).toMatchObject({ code: 'trader-moved' }); expect(s.text(MAP)).toBe(FIRST + BLUE);
  });
  it('the proposal says which one it is, by its clothes; of a trader with a name of its own it says nothing', async () => {
    const s = await studio({ [MAP]: FIRST + RED + BLUE + line('Demo_Al.Boats', 900) }); const notes = async (request: object) => (await s.ask(request)).preview.notes as string[];
    expect((await notes(await remove(s, 2))).slice(1)).toEqual(['Another trader has this name too. This is the Demo_Al.Boats on line 3, at 200, 2, 300, wearing Blue.']); expect(await notes(await move(s, 3, 950))).toEqual(['Another trader has this name too. This is the Demo_Al.Boats on line 4, at 900, 2, 300, with no clothes listed.']);
    expect((await notes(await remove(s, 0))).length).toBe(1); expect(await notes(await move(s, 0, 15))).toEqual([]);
  });
  it('lines that are equal to the last letter: each is counted, and when one of them went nothing is guessed', async () => {
    const s = await studio({ [MAP]: FIRST + RED + RED + RED }); const two = await s.ask(await remove(s, 2, 3)); expect(new Set((await shown(s)).map((e: any) => e.mark)).size).toBe(4); await s.save(await remove(s, 0)); const again = await s.ask(two.request); expect(again.request.lines).toEqual([1, 2]);
    const one = await s.ask(await remove(s, 0)); await s.approve(again); expect(s.text(MAP)).toBe(RED); expect(await s.refused(one.request)).toEqual({ code: 'trader-moved', message: 'A line exactly like the one of this Demo_Al.Boats was added to traders.map or taken out since you made this change, so Studio cannot tell which one you meant. No proposal was made for it. Open Traders again and make the change there.' }); expect(s.text(MAP)).toBe(RED);
  });
  it('a request that only says name and place, when two different ones stand there, is refused in words that fit', async () => {
    const s = await studio({ [MAP]: FIRST + RED + BLUE }); const spot = { name: 'Demo_Al.Boats', position: [200, 2, 300] };
    for (const r of [{ kind: 'trader-remove', file: MAP, lines: [1], was: [spot] }, { kind: 'trader-position', file: MAP, index: 1, position: [250, 2, 300], was: spot }]) expect(await s.refused(r)).toEqual({ code: 'trader-unclear', message: 'There are 2 traders Demo_Al.Boats at that place in traders.map, and they are not the same, so Studio cannot tell which one you meant. No proposal was made for it. Open Traders again and make the change there.' });
    for (const mark of ['', 5, null]) expect((await s.post('/api/proposals', { kind: 'trader-remove', file: MAP, lines: [1], was: [{ ...spot, mark }] })).status).toBe(400);
  });
  it('the mark is of the whole line: a letter more is another trader, the line ending and the lines around it do not matter', () => {
    const marks = (t: string) => lineMarks(new TextEncoder().encode(t)); expect(marks(FIRST + RED)[1]).toBe(marks(RED.trimEnd())[0]); expect(marks(RED)[0]).not.toBe(marks(BLUE)[0]); expect(marks(RED + RED)[0]).not.toBe(marks(RED)[0]); expect(marks(RED + BLUE + RED).map((m) => m.split(':')[1])).toEqual(['1/2', '1/1', '2/2']);
  });
  it('"the zone with its traders" is about the ones he saw, also when another in other clothes stands at the same place now', async () => {
    const s = await studio({ [PORT]: zone('Port', 200), [MAP]: FIRST + RED }); const was = [(await shown(s))[1]]; const request = await del(s, { removeTraders: true, was }); await s.ask({ ...request, was: [(await shown(s))[1]] }).then((p) => s.post(`/api/proposals/${p.id}/reject`)); s.write(MAP, FIRST + BLUE); s.commit();
    expect(await s.refused(request)).toMatchObject({ code: 'zone-traders' });
  });
});

describe('a trader that stands where Studio would not put one (F-463)', () => {
  it('can be removed, and a number he does not touch may stay as it is', async () => {
    const far = 'Demo_Al.Boats|20000 -5 300|0 0 0|\r\n'; const s = await studio({ [MAP]: FIRST + far }); expect((await s.ask({ ...(await remove(s, 1)) })).summary).toBe('Remove placed trader: Demo_Al.Boats'); expect((await s.ask({ ...(await move(s, 1, 0)), position: [20000, -5, 350] })).preview.fields.length).toBe(1);
  });
});

describe('a zone that took the file name of another one (F-461)', () => {
  const files = { [PORT]: zone('Port', 100), [CITY]: zone('City', 900) };
  /** The old Port goes, and a new one comes at another place, under the same file name. */
  const replace = async (s: Studio, radius = 35) => { await s.save(await del(s)); await s.save({ kind: 'zone-new', name: 'Port', position: [2100, 2, 300], radius }); };
  it('is not deleted by the older choice, neither with its traders nor without', async () => {
    const s = await studio({ ...files, [MAP]: FIRST }); const keep = await del(s); const both = await del(s, { removeTraders: true, was: [(await shown(s))[0]] }); const none = { ...both, was: [] }; await replace(s);
    for (const r of [keep, both, none]) expect(await s.refused(r)).toEqual({ code: 'zone-changed', message: 'Zone Port is not the same any more as when you chose to delete it, so no proposal was made for it. Open Traders again to see how it is now, and delete it there.' });
    expect(existsSync(join(s.repo.root, PORT))).toBe(true); await s.save(await del(s)); expect(existsSync(join(s.repo.root, PORT))).toBe(false);
  });
  it('the proposal to delete a zone says where that zone stands', async () => {
    const s = await studio(files); expect((await s.ask(await del(s))).preview.notes).toContain('The zone being deleted stands at 100, 2, 300, with a radius of 150.');
  });
  it('is not changed by the older edit, when the number he changed is another one now', async () => {
    const s = await studio(files); const x = await edit(s, { x: 120 }), r = await edit(s, { radius: 200 }); await replace(s); for (const q of [x, r]) expect(await s.refused(q)).toMatchObject({ code: 'zone-changed', message: expect.stringContaining('as when you chose to change it') });
  });
  it('when only the other numbers changed, the edit is made, and the proposal says what is different', async () => {
    const s = await studio(files); const z = await s.ask(await edit(s, { z: 350 })); const r = await s.ask(await edit(s, { radius: 200 })); await s.save(await edit(s, { x: 160 })); const again = await s.ask(z.request);
    expect(again.preview).toMatchObject({ fields: [{ field: 'Position[2]', before: 300, after: 350 }], notes: ['The file of this zone has changed since you saw it. You saw the zone at 100, 2, 300, with a radius of 150. Now it stands at 160, 2, 300, with a radius of 150.'] }); expect(again.request.seen).toEqual((await zoneOf(s)).seen);
    expect((await s.ask(again.request)).preview.notes).toEqual([]); expect((await s.ask(r.request)).preview.fields).toEqual([expect.objectContaining({ field: 'Radius', before: 150, after: 200 })]);
  });
  it('another name in the game is another zone, and what the screen showed must be whole', async () => {
    const s = await studio(files); const r = await edit(s, { radius: 200 }); s.write(PORT, zone('Harbour', 100)); s.commit(); expect(await s.refused(r)).toMatchObject({ code: 'zone-changed' });
    for (const seen of [null, {}, 'x', { ...r.seen, sha256: '' }, { ...r.seen, name: 5 }, { ...r.seen, position: [1, 2] }, { ...r.seen, radius: '150' }]) for (const q of [{ ...r, seen }, { ...(await del(s)), seen }]) expect((await s.post('/api/proposals', q)).status, JSON.stringify(q)).toBe(400);
  });
});

describe('a proposal of an older Studio, which did not write down which one he saw (F-462)', () => {
  const NAMES = ['Boats', 'Weapons', 'Clothes'].map((n, i) => line(`Demo_Al.${n}`, 100 + i * 100)).join('');
  const old = (lines: number[]) => ({ kind: 'trader-remove', file: MAP, lines });
  it('is not made again by its line number once traders.map has changed; the message names it and says what to do', async () => {
    const s = await studio({ [MAP]: NAMES }); const p = await s.ask(old([1])); const q = await s.ask({ kind: 'trader-position', file: MAP, index: 1, position: [250, 2, 300] }); await s.save(old([0]));
    expect(await s.refused(p.request)).toEqual({ code: 'unclear-which', message: `${p.id} was made by an older Studio, which did not write down which trader you saw, and the files have changed since. So Studio cannot tell whether this is still the same one, and no new proposal was made. Discard ${p.id}, open Traders and make the change there.` });
    expect(await s.refused(q.request)).toMatchObject({ code: 'unclear-which', message: expect.stringContaining(`${q.id} was made`) }); expect((await s.get('/api/proposals')).body.proposals.filter((x: any) => x.status === 'pending')).toEqual([]);
  });
  it('can still be approved, and made again, while the file is as it was', async () => {
    const s = await studio({ [MAP]: NAMES }); const p = await s.ask(old([1])); await s.post(`/api/proposals/${(await s.ask(p.request)).id}/reject`); await s.approve(p); expect(s.text(MAP)).not.toContain('Weapons');
  });
  it('a zone to delete: not once its file changed; with its traders, not once another stands there', async () => {
    const s = await studio({ [PORT]: zone('Port', 100), [CITY]: zone('City', 900), [MAP]: NAMES }); const keep = await s.ask({ kind: 'zone-delete', path: PORT }); const both = await s.ask({ kind: 'zone-delete', path: PORT, removeTraders: true });
    await s.save(await move(s, 2, 120)); expect(await s.status(keep.id)).toBe('stale'); await s.post(`/api/proposals/${(await s.ask(keep.request)).id}/reject`); expect(await s.refused(both.request)).toMatchObject({ code: 'unclear-which', message: expect.stringContaining('which zone you saw') });
    await s.save(await edit(s, { radius: 20 })); expect(await s.refused(keep.request)).toMatchObject({ code: 'unclear-which' }); expect(existsSync(join(s.repo.root, PORT))).toBe(true);
  });
  it('a change to a zone: not once its file changed; what pull request 60 wrote down is enough when the number he changed is still there', async () => {
    const s = await studio({ [PORT]: zone('Port', 100), [CITY]: zone('City', 900) }); const old = (o: object) => ({ kind: 'zone', file: PORT, ...o }); const was = { position: [100, 2, 300] };
    const place = await s.ask(old({ position: [160, 2, 300] })), radius = await s.ask(old({ radius: 200 })), x = await s.ask(old({ position: [160, 2, 300], was })), z = await s.ask(old({ position: [100, 2, 350], was })); await s.post(`/api/proposals/${(await s.ask(radius.request)).id}/reject`);
    for (const p of [place, radius, x, z]) await s.post(`/api/proposals/${p.id}/approve`, { revision: p.revision }); s.write(PORT, zone('Port', 2100, 35)); s.commit();
    for (const p of [place, radius]) expect(await s.refused(p.request)).toEqual({ code: 'unclear-which', message: `${p.id} was made by an older Studio, which did not write down which zone you saw, and the files have changed since. So Studio cannot tell whether this is still the same one, and no new proposal was made. Discard ${p.id}, open Traders and make the change there.` });
    expect(await s.refused(x.request)).toMatchObject({ code: 'zone-changed' }); expect((await s.ask(z.request)).preview.fields).toEqual([expect.objectContaining({ field: 'Position[2]', before: 300, after: 350 })]);
  });
  it.each([['did not say where it stands', []], ['said it in its first words', ['It stands at 100, 2, 300, with a radius of 150.']]])('a zone to delete that waits since the older Studio does not go out of date because its notes %s', async (_, place) => {
    const s = await studio({ [PORT]: zone('Port', 100), [CITY]: zone('City', 900) }); const p = await s.ask({ kind: 'zone-delete', path: PORT }); const { DatabaseSync } = await import('node:sqlite'); const db = new DatabaseSync(s.db);
    try { const { payload } = db.prepare('SELECT payload FROM proposals WHERE id = ?').get(p.id) as { payload: string }; const b = JSON.parse(payload); b.preview.notes = [b.preview.notes[0], ...place]; expect(b.preview.notes[0]).toContain('Deletes the zone file'); db.prepare('UPDATE proposals SET payload = ? WHERE id = ?').run(JSON.stringify(b), p.id); } finally { db.close(); }
    const now = (await s.get(`/api/proposals/${p.id}`)).body; expect(now.preview.notes.slice(1)).toEqual(place); expect(now.status).toBe('pending'); await s.approve(now); expect(existsSync(join(s.repo.root, PORT))).toBe(false);
  });
});
