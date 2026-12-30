// The advice on Export about the map, obeyed to the letter (one-map.ts). Three reviews of pull request 111 found a sentence that, done as it says, put files that the server needs on the list to delete or to replace.
// So here an owner gets the working copy into a random state, does exactly what every sentence says, and then the pretend server is looked at. By the paths alone; the same through the whole service: one-map.test.ts.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { mapFaults, mapItems, MAP_NEEDS, type MapFault } from '../src/api/one-map';
import { params } from '../../core/test/property-helpers';

const W = 'server-copy', AT = `${W}/mpmissions`, R = `${AT}/demo.map`; const low = (s: string) => s.toLowerCase();
/** What a file holds: `map` and `his` are what the server needs; an `example` of a mod or a `backup` is nothing it needs. */
type What = 'map' | 'his' | 'example' | 'backup' | 'other map';
type Files = Map<string, What>;
const MAP = [...MAP_NEEDS, 'init.c', 'env/e.xml', 'custom/own.xml', 'expansion/a.json'];
const HIS = [`${W}/profile/p.json`, `${W}/profile/deep/q.json`, `${W}/serverDZ.cfg`];
const under = (f: Files, dir: string) => [...f].filter(([p]) => low(p).startsWith(`${low(dir)}/`));

type Event = { do: 'stray'; dir: string; files: readonly string[] } | { do: 'backup'; dir: string } | { do: 'rename' } | { do: 'slip'; to: string; stays: number } | { do: 'remove' } | { do: 'lose'; file: string } | { do: 'second' } | { do: 'drag' } | { do: 'folder'; dir: string } | { do: 'export' };
interface World { work: Files; server: Files; start: string[]; /** What Studio can know of the server: the start and the exports. */ knows: Set<string>; first: Files; /** Where the owner's own map went, when he moved it. */ went: string | null; lost: Set<string> }

function begin(lacks: readonly string[], strays: readonly string[]): World {
  const server: Files = new Map([...MAP.map((f): [string, What] => [`${R}/${f}`, 'map']), ...HIS.map((p): [string, What] => [p, 'his']), [`${R}/storage_1/players.bin`, 'his']]);
  const work: Files = new Map([...server].filter(([p]) => !lacks.includes(p.slice(R.length + 1)))); for (const p of strays) { work.set(p, 'example'); server.set(p, 'example'); }
  return { work, server, start: [...work.keys()], knows: new Set([...work.keys()].map(low)), first: new Map(work), went: null, lost: new Set() };
}
const faultsOf = (w: World) => mapFaults([...w.work.keys()], w.start, W, w.knows);
const move = (f: Files, from: string, to: string, stays: (p: string) => boolean = () => false) => { for (const [p, what] of under(f, from)) if (!stays(p)) { f.delete(p); f.set(to + p.slice(from.length), what); } };

function happen(w: World, e: Event): void {
  const there = under(w.work, R).length > 0;
  if (e.do === 'stray') { for (const f of e.files) if (!w.work.has(`${e.dir}/${f}`) && !(e.dir === R)) w.work.set(`${e.dir}/${f}`, 'example'); }
  else if (e.do === 'folder') { for (const f of ['m.json', 'more/n.json']) w.work.set(`${e.dir}/${f}`, 'his'); }
  else if (e.do === 'backup') { for (const [p] of under(w.work, R).filter(([, what]) => what === 'map')) if (!low(p).startsWith(`${low(e.dir)}/`)) w.work.set(e.dir + p.slice(R.length), 'backup'); }
  else if (e.do === 'second') { for (const f of [...MAP_NEEDS, 'init.c']) w.work.set(`${AT}/two.map/${f}`, 'other map'); }
  else if (e.do === 'lose') { if (w.work.delete(`${R}/${e.file}`)) w.lost.add(e.file); }
  else if (e.do === 'export') { if (!faultsOf(w).length) { w.server = new Map([...w.work, ...under(w.server, `${R}/storage_1`)]); w.knows = new Set([...w.server.keys()].map(low)); } }
  else if (e.do === 'drag') { for (const [p, what] of under(w.work, `${R}/expansion`)) { w.work.delete(p); w.work.set(AT + p.slice(R.length), what); } }
  else if (there && !w.went) {
    if (e.do === 'remove') for (const [p] of under(w.work, R)) w.work.delete(p);
    if (e.do === 'rename') { move(w.work, R, `${AT}/new.map`); w.went = `${AT}/new.map`; }
    if (e.do === 'slip') { const all = under(w.work, R).map(([p]) => p); const stay = new Set(all.slice(0, e.stays)); move(w.work, R, e.to, (p) => low(p).startsWith(`${low(e.to)}/`) || stay.has(p)); w.went = e.to; }
  }
}

/** Puts a file of the map back as the server has it, or as it was in Git. */
const back = (w: World, p: string) => { const what = w.first.get(p) ?? w.server.get(p); if (what) w.work.set(p, what); };
const outOf = (w: World, dir: string) => { for (const [p] of under(w.work, dir)) w.work.delete(p); };
/** Exactly what the sentence says. Where it asks something ("if"), the owner knows the answer. */
function obey(w: World, f: MapFault, said: string): void {
  const nothingElse = (dir: string) => under(w.work, dir).every(([, what]) => what === 'backup' || what === 'other map' || what === 'example');
  if (f.kind === 'none' || f.kind === 'gone') {
    const same = f.about[0]; if (same && w.went === same && said.includes('only give it its old name again')) { move(w.work, same, R); w.went = null; return; }
    expect(said).toMatch(f.kind === 'gone' ? /Put its folder back straight into mpmissions, with everything that was in it/ : /Copy the whole folder of the map that your server runs/);
    if (w.went) { move(w.work, w.went, R); w.went = null; } for (const p of [...w.first.keys(), ...w.server.keys()]) if (p.startsWith(`${R}/`) && !w.work.has(p) && !w.lost.has(p.slice(R.length + 1))) back(w, p);
  } else if (f.kind === 'moved') {
    expect(said).toMatch(/If you moved (it|them) there, move (it|them) back\. If not, copy (it|them) from your server into this folder, or go back in History/); const from = f.about[0]!;
    for (const to of f.about.slice(1)) { const p = under(w.work, from).map(([x]) => x).filter((x) => low(to).endsWith(low(x.slice(from.length)))).sort((a, b) => a.length - b.length).at(-1)!; if (w.work.get(p) === 'map') { w.work.set(to, 'map'); w.work.delete(p); } else back(w, to); }
  } else if (f.kind === 'missing') { expect(said).toMatch(/Put it back as it was|Copy it from the same place on your server/); back(w, f.path); }
  else if (f.kind === 'extra') { expect(said).toContain('Move the one that your server does not run out of server-copy.'); outOf(w, f.path); }
  else if (f.kind === 'copy') { expect(said).toMatch(/If all of it is a backup or another map, move the folder out of server-copy\. If your server needs anything else in it, move only/); if (nothingElse(f.path)) outOf(w, f.path); else for (const p of f.about) w.work.delete(p); }
  else if (f.kind === 'loose') { expect(said).toContain('Move only this file out of server-copy, not the folder it lies in.'); w.work.delete(f.path); }
  else throw new Error(`nothing says what to do for ${f.kind}`);
  if (f.more?.length) { expect(said).toContain('put back everything that you did not take out yourself'); for (const p of f.more) if (!w.lost.has(p.slice(R.length + 1))) back(w, p); }
}
/** What the server needs, and would lose or get replaced, if the owner now did what the list says. A file that he took out of the map himself is his own wish. */
const harm = (w: World) => [...w.server].filter(([p, what]) => (what === 'map' || what === 'his') && !p.includes('/storage_1/') && !w.lost.has(p.slice(R.length + 1)) && w.work.get(p) !== what).map(([p, what]) => `${p}: ${what}, now ${w.work.get(p) ?? 'deleted'}`);

function follow(w: World, all: boolean): string[] {
  const story: string[] = [];
  for (let i = 0; i < 40; i++) {
    const faults = faultsOf(w); if (!faults.length) return story; const items = mapItems(faults, []); const now = faults.filter((f) => !f.later); expect(items.length).toBe(now.length); expect(now.length, 'Export stops and says nothing').toBeGreaterThan(0);
    for (const [k, f] of (all ? now : now.slice(0, 1)).entries()) { obey(w, f, items[k]!.detail); story.push(`${f.kind} ${f.path}`); }
  }
  throw new Error(`the advice goes round in a circle: ${story.slice(-6).join(', ')}`);
}

const dirs = [`${R}/expansion`, `${W}/profile`, `${W}/profile/deep`, `${W}/later`, `${W}/fresh`, AT, W, `${R}/demo.map`]; const files = fc.subarray([...MAP_NEEDS], { minLength: 1 });
const event: fc.Arbitrary<Event> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ do: fc.constant('stray' as const), dir: fc.constantFrom(...dirs), files }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('backup' as const), dir: fc.constantFrom(`${W}/backup`, `${R}/backup`, `${R}/demo.map`, `${AT}/backup`, `${W}/profile/demo.map`, `${AT}/old/demo.map`, `${W}/later`) }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('folder' as const), dir: fc.constantFrom(`${W}/later`, `${W}/fresh`) }) }, { weight: 3, arbitrary: fc.record({ do: fc.constant('export' as const) }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('slip' as const), to: fc.constantFrom(`${R}/demo.map`, `${AT}/New folder/demo.map`, `${W}/demo.map`), stays: fc.nat(3) }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('drag' as const) }) }, { weight: 1, arbitrary: fc.record({ do: fc.constant('rename' as const) }) }, { weight: 1, arbitrary: fc.record({ do: fc.constant('remove' as const) }) }, { weight: 1, arbitrary: fc.record({ do: fc.constant('second' as const) }) }, { weight: 2, arbitrary: fc.record({ do: fc.constant('lose' as const), file: fc.constantFrom('custom/own.xml', 'env/e.xml') }) },
);

describe('an owner who does exactly what the sentences say', () => {
  it('never gets a file that the server needs on the list to delete or to replace, and never goes round in a circle', () => {
    const seen = new Set<string>();
    fc.assert(fc.property(fc.subarray([...MAP_NEEDS], { maxLength: 1 }), fc.subarray([`${W}/profile/cfgeconomycore.xml`, `${W}/profile/cfglimitsdefinition.xml`, `${R}/expansion/cfgeconomycore.xml`]), fc.array(event, { minLength: 1, maxLength: 6 }), fc.boolean(), (lacks, strays, events, all) => {
      const w = begin(lacks, strays); for (const e of events) happen(w, e); const story = follow(w, all); for (const s of story) seen.add(s.split(' ')[0]!); expect(harm(w), story.join('\n')).toEqual([]);
    }), { ...params(4000) });
    expect([...seen].sort()).toEqual(['copy', 'extra', 'gone', 'loose', 'missing', 'moved']); // each of them came up
  });
  it('a folder that the server has files of is never one to move out: not from the start, and not from an export since', () => {
    const w = begin([], []); happen(w, { do: 'folder', dir: `${W}/later` }); happen(w, { do: 'export' }); happen(w, { do: 'stray', dir: `${W}/later`, files: MAP_NEEDS }); happen(w, { do: 'stray', dir: `${W}/profile`, files: MAP_NEEDS });
    expect(faultsOf(w).map((f) => f.kind)).toEqual(Array(6).fill('loose')); happen(w, { do: 'backup', dir: `${W}/backup` }); expect(faultsOf(w).filter((f) => f.kind === 'copy').map((f) => f.path)).toEqual([`${W}/backup`]);
  });
  it('while the map is not whole it says how to put that right, and nothing of what lies elsewhere; but those files are marked on the list', () => {
    const w = begin([], []); happen(w, { do: 'lose', file: 'cfgeconomycore.xml' }); w.lost.clear(); happen(w, { do: 'stray', dir: `${W}/profile`, files: ['cfgeconomycore.xml'] }); happen(w, { do: 'second' });
    const items = mapItems(faultsOf(w), [...w.work.keys()].map((path) => ({ path, change: 'new' as const }))); expect(items.map((i) => i.path)).toEqual([R]); expect(items[0]!.detail).toContain('If not, copy it from your server into this folder'); expect(items[0]!.also).toEqual(expect.arrayContaining([`${W}/profile/cfgeconomycore.xml`, `${AT}/two.map/init.c`])); expect(items[0]!.also).not.toContain(`${W}/profile/p.json`);
    const alone = begin(['db/types.xml'], []); happen(alone, { do: 'backup', dir: `${W}/backup` }); expect(faultsOf(alone).map((f) => [f.kind, f.later ?? false])).toEqual([['missing', false], ['copy', true]]);
  });
  it('a map that slipped into a further folder with its own name is one to move back, also when its three files are there again', () => {
    const w = begin([], []); happen(w, { do: 'slip', to: `${R}/demo.map`, stays: 0 }); const deep = () => faultsOf(w).filter((f) => !f.later).map((f) => [f.kind, f.about[0]]); expect(deep()).toEqual([['moved', `${R}/demo.map`]]);
    for (const f of MAP_NEEDS) { w.work.delete(`${R}/demo.map/${f}`); w.work.set(`${R}/${f}`, 'map'); } expect(deep()).toEqual([['moved', `${R}/demo.map`]]); expect(follow(w, true)).toHaveLength(1); expect(harm(w)).toEqual([]);
  });
  it('a folder of the map that got one level too high is one to move back, not one to move out', () => {
    const w = begin([], []); happen(w, { do: 'drag' }); const [f] = faultsOf(w); expect(f).toMatchObject({ kind: 'moved', path: R, about: [`${AT}/expansion`, `${R}/expansion/a.json`], more: [] }); expect(faultsOf(w)[1]).toMatchObject({ kind: 'extra', later: true }); expect(follow(w, true)).toHaveLength(1); expect(harm(w)).toEqual([]);
  });
  it('a map of which only a rest is left: beside the files that every map needs it says that others are gone too', () => {
    const w = begin([], []); for (const [p] of under(w.work, R)) if (!p.endsWith('/init.c')) w.work.delete(p); const items = mapItems(faultsOf(w), []); expect(items.map((i) => i.path)).toEqual(MAP_NEEDS.map((f) => `${R}/${f}`)); for (const i of items) expect(i.detail).toContain('3 other files of the map are gone too, such as e.xml: put back everything that you did not take out yourself.');
    expect(follow(w, false).length).toBeGreaterThan(0); expect(harm(w)).toEqual([]);
  });
  it('an example that a mod brings, with the name of the map, is no place where a file of the map went', () => {
    const w = begin([], []); happen(w, { do: 'lose', file: 'custom/own.xml' }); w.work.set(`${W}/mods/X/demo.map/custom/own.xml`, 'example'); expect(faultsOf(w)).toEqual([]);
  });
  it('a file that he took out of the map and off the server long ago does not count as slipped', () => {
    const w = begin([], []); happen(w, { do: 'lose', file: 'custom/own.xml' }); happen(w, { do: 'export' }); w.work.set(`${R}/demo.map/custom/own.xml`, 'backup'); expect(faultsOf(w)).toEqual([]);
  });
});
