// The accidents of the hunt of 30 December, through the whole service, with the words of the real screen. He does what a sentence says, word for word. So after each accident, saved in Git or not: Export makes no folder, no sentence
// tells him to do something to a file, and what he had approved is still in Git. The one way out of his own stands only below a line that he approved himself, and only for loot that he does not want any more.
// Whatever this file cannot reach: packages/ui/test/advice-words.test.ts reads every text in Studio.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { SAFE } from '@studio/core';
import { checkText, MAP_HELP } from '../../ui/src/export/model';
import { tells } from '../../ui/test/advice';
import { add, CARS, ce, CORE, core, drop, GEAR, gives, like, load, M, MADE, OWN, runTogether, studio, TWIN, type, types } from './m2-loot-rig';

type S = Awaited<ReturnType<typeof studio>>;
const WAY = 'take the line out, on the Loot files screen.', LIMITS = `${M}/cfglimitsdefinition.xml`, MINE = `${M}/custom/my_types.xml`;
const lose = (s: S, path: string) => rmSync(s.full(path), { recursive: true, maxRetries: 10, retryDelay: 100 });
const half = (s: S, path: string) => { const t = s.text(path); s.write(path, t.slice(0, t.length / 2)); };
const look = async (s: S) => { const r = await s.get('/api/export'); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body; };
/** Every sentence he reads on Export while it does not let him go on: the head of each line, and what stands below it. */
const reads = (now: any): string[] => now.checks.filter((c: any) => c.level === 'fix').flatMap((c: any) => [checkText(c, 1).join(' '), ...c.items.map((i: any) => i.detail), ...(c.id === 'one-map' ? MAP_HELP : [])]).flatMap((t: string) => t.split(/(?<=[.!?])\s+(?=\S)/));
/** What he may read that names something to do to a file: only that he must not, and the way out for loot that he does not want. */
const asked = (all: string[]): string[] => all.filter(tells).filter((x) => !/^(?:Leave your files as they are|Leave the files where they are|Do not )/.test(x) && !x.replace(/\)$/, '').endsWith(WAY));
const copy = async (s: S) => { const now = await look(s); const r = await s.post('/api/export', { token: now.token, deletes: gives(now) }); expect(r.status, JSON.stringify(r.body)).toBe(201); expect((await s.post('/api/export/copied', { id: r.body.latest.id })).status).toBe(200); };
/** Two approvals that were copied, a mod update that was saved by hand and copied, and one approval that his server does not have yet. */
const evening = async (files: Record<string, string> = {}) => {
  const s = await studio({ [CORE]: core(...ce('custom', 'my_types.xml')), [MINE]: types(type('My_Thing', 4, 2)), ...files }); const old = new Map([CORE, OWN, TWIN].map((p) => [p, s.text(p)]));
  await s.save(load(GEAR)); await s.save({ kind: 'types', file: CARS, name: 'DC_Wheel', nominal: 11 }); await copy(s); s.write(TWIN, types(type('TW_Saw', 5, 3), type('TW_New', 2, 2))); s.commit(); await copy(s); await s.save({ kind: 'types', file: OWN, name: 'Log', nominal: 7 });
  return { s, old };
};
const ACCIDENTS: [string, 'way out' | '', (s: S, old: Map<string, string>) => void | Promise<void>][] = [
  ["a mod's loot file is lost", 'way out', (s) => lose(s, GEAR)],
  ["a mod's loot file is lost, and cfgeconomycore.xml mixes two kinds of line ending", '', (s) => { lose(s, GEAR); s.write(CORE, s.text(CORE).replace(/<classes>(\r?)\n/, (_, cr) => `<classes>${cr ? '' : '\r'}\n`)); }],
  ["a mod's folder got another name", 'way out', (s) => renameSync(s.full('server-copy/mods/Demo Gear'), s.full('server-copy/mods/Demo Gear 2'))],
  ["a mod's loot file is cut in half", '', (s) => half(s, CARS)],
  ["the map's own loot file is cut in half", '', (s) => half(s, OWN)],
  ['cfgeconomycore.xml is cut in half', '', (s) => half(s, CORE)],
  ['cfgeconomycore.xml is gone', '', (s) => lose(s, CORE)],
  ['the list of tiers and categories is gone', '', (s) => lose(s, LIMITS)],
  ["the owner's own loot file is lost", '', (s) => lose(s, MINE)],
  ["a mod's loot file lies in mod_loot too, put there by hand", '', (s) => { const [folder] = /mod_loot\/[^"]+/.exec(s.text(CORE))!; s.write(`${M}/${folder}/gear_types.xml`, s.text(GEAR)); }],
  ["Studio's own loot file is lost: it holds what he added for every mod, so no way out by himself", '', async (s) => { await s.save(add(like(['TW_Crowbar_Red']))); lose(s, MADE); }],
  ['a line for a mod nobody approved', '', (s) => s.write(CORE, s.text(CORE).replace(/gear_types\.xml/, 'other_types.xml'))],
  ['a line for the same file with another type', '', (s) => s.write(CORE, s.text(CORE).replace(/(<file name="gear_types\.xml" type=")types/, '$1events'))],
  ['a line that nobody can make out', '', (s) => s.write(CORE, s.text(CORE).replace('</economycore>', '<ce folder="test"><file name="a.xml"/></ce></economycore>'))],
  ["the map's folder is there twice", '', (s) => s.write(`${M.replace('demo', 'other')}/cfgeconomycore.xml`, core())],
];

runTogether();
describe.concurrent('after an accident no sentence tells him to repair a file', () => {
  it.each(ACCIDENTS)('%s: before it is saved in Git, and after', async (what, way, does) => {
    const { s, old } = await evening(); const was = s.repo.git('rev-parse', 'HEAD').trim(); await does(s, old);
    for (const saved of [false, true]) {
      if (saved) s.commit(); const now = await look(s); const all = reads(now); expect(now.blocked, what).toBe(true); expect(asked(all)).toEqual([]);
      expect(all.join(' ')).toMatch(/Ask Claude, or someone who can help with your saved files/); expect(all.some((x) => x.endsWith(WAY)), all.join('\n')).toBe(!!way && saved);
      const r = await s.post('/api/export', { token: now.token, deletes: gives(now) }); expect([r.status, r.body.error.code]).toEqual([409, 'export-blocked']); expect(asked(r.body.error.message.split(/(?<=[.!?])\s+/))).toEqual([]);
      const loot = await s.get('/api/loot'); expect(loot.status === 200 && loot.body.lines.some((l: any) => l.stands), 'the screen Loot files offers the way out where Export does, and nowhere else').toBe(!!way && saved); const said = loot.status === 200 ? loot.body.files.map((f: any) => f.why ?? '') : [loot.body.error.message]; expect(asked(said.flatMap((t: string) => t.split(/(?<=[.!?])\s+/)))).toEqual([]);
    }
    expect(s.repo.git('show', `${was}:${OWN}`)).toContain('<nominal>7</nominal>'); // what he approved last is still in the history
  });

  it('an older cfgeconomycore.xml came back: the line is missing, and the last yes with it; one with a line too many asks for help and does not send him to the button (the hunt on the plan, A14)', async () => {
    const s = await studio(); await s.save(load(GEAR)); await copy(s); const before = s.text(CORE); const [folder] = /mod_loot\/[^"]+/.exec(before)!; await s.save(drop([folder, 'gear_types.xml'])); await s.save(load(TWIN)); s.write(CORE, before); s.commit();
    const all = reads(await look(s)).join(' '); expect(all).toContain('Studio has no note that you approved a file for that line.'); expect(all).toContain('This can mean that an older cfgeconomycore.xml came back.'); expect(all).toContain(SAFE); expect(all).not.toContain(WAY); expect(asked(reads(await look(s)))).toEqual([]);
  });

  it('the way out does what it says: only the loot of that mod goes, after his tick, and everything else he approved is still on his server', async () => {
    const { s } = await evening(); lose(s, GEAR); s.commit(); const [folder] = /mod_loot\/[^"]+/.exec(s.text(CORE))!; await s.save(drop([folder, 'gear_types.xml'])); const now = await look(s);
    expect(now.blocked).toBe(false); expect(now.files.filter((f: any) => f.change === 'delete').map((f: any) => f.name).sort()).toEqual(['mods/Demo Gear/gear_types.xml', `mpmissions/demo.island/${folder}/gear_types.xml`]); expect(s.text(CORE)).toContain('my_types.xml'); expect(s.text(OWN)).toContain('<nominal>7</nominal>');
    expect((await s.post('/api/export', { token: now.token })).body.error.code).toBe('deletes-not-agreed');
  });

  it('files that only Windows makes may go; one that an editor made beside them is not called so', async () => {
    const { s } = await evening(); s.write('server-copy/mods/Twin/desktop.ini', 'x'); const one = reads(await look(s)); expect(one.join(' ')).toMatch(/1 file that Windows made is in your working copy\. Delete it there, then check again\./);
    s.write('server-copy/mods/Twin/types - Copy.xml', 'x'); const two = reads(await look(s)); expect(asked(two)).toEqual([]); expect(two.join(' ')).toContain(SAFE);
  });

  it('a saved mark of the last copied folder that is damaged: he is not told to delete it', async () => {
    const { s } = await evening(); for (const marks of [s.full('.git/refs/tags/studio-export'), s.full('.git/refs/studio-export')]) for (const f of readdirSync(marks)) writeFileSync(`${marks}/${f}`, '\0\0\0'); // a disk fault
    const r = await s.get('/api/export'); expect(r.status).not.toBe(200); expect(asked(r.body.error.message.split(/(?<=[.!?])\s+/))).toEqual([]); expect(r.body.error.message).toContain('The damaged mark is in '); expect(r.body.error.message).toContain(SAFE);
  });

  it('a record of a save that is damaged: the same, and so is a save on another screen', async () => {
    const { s } = await evening(); const dir = s.full('studio/ledger'); const f = readdirSync(dir).find((n) => /^B-0001/.test(n))!; writeFileSync(`${dir}/${f}`, readFileSync(`${dir}/${f}`, 'utf8').slice(0, 40));
    const r = await s.get('/api/export'); const said = r.status === 200 ? reads(r.body) : r.body.error.message.split(/(?<=[.!?])\s+/); expect(asked(said)).toEqual([]); expect(said.join(' ')).toMatch(/[Aa]sk (?:Claude|for help)/);
  });
});
