// One answer to "which loot file belongs at this place, and is that certain?" (docs/records/milestone-2/loot-files.md, R-7 to R-10), in random orders. Three mods whose names look the same, one of them hidden from Git,
// a file he puts in the place of one himself, and lines he writes by hand. After every step the Loot files screen, the proposals and Export are held against an answer worked out here, and Export against a PRETEND SERVER.
// More orders: PROPERTY_SEED=<number> PROPERTY_RUNS=<orders> npx vitest run packages/service/test/m2-loot-agree.test.ts
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { params } from '../../core/test/property-helpers';
import { ce, CORE, drop, load, M, studio, type, types } from './m2-loot-rig';
import { gives } from './gives';

const FILE = 'gear_types.xml', PLACE = { one: 'mod_loot/Demo_Gear_xdc002a93', two: 'mod_loot/Demo_Gear' }; const mod = (name: string) => `server-copy/mods/${name}/${FILE}`; const at = (w: Mod) => `${M}/${PLACE[w]}/${FILE}`;
/** `two` has a plain name, `hidden` lies in a folder that Git was told to ignore, `his` in the place of `one`. */
const WHO = { one: mod('Demo Gear'), two: mod('Demo_Gear'), hidden: mod('Demo.Gear'), his: `${M}/${PLACE.one}/${FILE}` }; type Who = keyof typeof WHO; type Mod = keyof typeof PLACE; const MODS = ['one', 'two'] as const, HELD = ['one', 'two', 'his'] as const;
type Step = { do: 'put'; who: Who; n: number } | { do: 'gone'; who: Who } | { do: 'line' | 'hand' | 'stop'; who: Mod } | { do: 'export' } | { do: 'restore'; point: number };
const who = fc.constantFrom<Who>('one', 'one', 'two', 'two', 'hidden', 'his'), which = fc.constantFrom<Mod>('one', 'two');
const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ do: fc.constant('put' as const), who, n: fc.constantFrom(3, 5) }) }, { weight: 4, arbitrary: fc.record({ do: fc.constant('gone' as const), who }) }, { weight: 3, arbitrary: fc.record({ do: fc.constant('line' as const), who: which }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('hand' as const), who: which }) }, { weight: 2, arbitrary: fc.record({ do: fc.constant('stop' as const), who: which }) }, { weight: 4, arbitrary: fc.constant<Step>({ do: 'export' }) }, { weight: 2, arbitrary: fc.record({ do: fc.constant('restore' as const), point: fc.nat() }) },
);
/** Windows can hold a file for a moment. */ const AGAIN = { recursive: true, maxRetries: 10, retryDelay: 100 };
const ORDERS = 3; const did = new Set<string>();

async function play(steps: Step[]): Promise<void> {
  const s = await studio({ [WHO.one]: null, '.gitignore': 'server-copy/mods/Demo.Gear/\n' } as unknown as Record<string, string>, { facts: false }); const there = (w: Who) => existsSync(s.full(WHO[w])); const story: string[] = [];
  /** The lines that stand in cfgeconomycore.xml, those he approved in Studio, and what the server holds at each place. */ let lines = new Set<Mod>(), yes = new Set<Mod>(); const server = new Map<Mod, string>();
  /** How it stood before each save: a restore brings all of it back, and also what he had approved. */ const points: { batch: string; lines: Set<Mod>; yes: Set<Mod>; files: Map<Who, string> }[] = [];
  const save = async (go: () => Promise<string>) => { const was = { lines: new Set(lines), yes: new Set(yes), files: new Map(HELD.filter(there).map((w) => [w as Who, s.text(WHO[w])])) }; points.push({ batch: await go(), ...was }); };
  /** How the line of a mod stands. */
  const how = (w: Mod) => (w === 'one' && there('his') ? 'here' : !there(w) ? 'missing' : yes.has(w) ? 'planned' : 'unapproved');
  const look = async () => {
    const told = story.join(' | '); const screen = await s.loot(); const line = (w: Mod) => screen.lines.find((x: any) => x.folder === PLACE[w]);
    for (const w of MODS) {
      const l = line(w); expect(l ? [l.how, l.path] : null, `${told}: the line of ${w}`).toEqual(!lines.has(w) ? null : [how(w), { here: WHO.his, planned: WHO[w], missing: null, unapproved: null }[how(w)]]); if (!there(w)) continue;
      // the proposals: a line only for a file whose place is free
      const status = screen.files.find((x: any) => x.path === WHO[w]).status; const taken = w === 'one' && there('his'); expect(status === 'look' ? 'ready' : status, `${told}: ${w}`).toBe(lines.has(w) ? (how(w) === 'planned' ? 'loaded' : 'no place') : taken ? 'no place' : 'ready');
      if (lines.has(w) || taken) expect((await s.post('/api/proposals', load(WHO[w]))).status, `${told}: a line for ${w}`).toBeGreaterThanOrEqual(400);
    }
    // Export: it stops where something is not certain, and only then; and what differs from the server is on its list
    const unsure = [...lines].filter((w) => how(w) !== 'planned'); const r = await s.get('/api/export'); expect(r.status, `${told}: ${JSON.stringify(r.body)}`).toBe(200); const e = r.body; const stop = there('hidden') || there('his') || unsure.length > 0;
    expect(e.blocked, `${told}: ${JSON.stringify(e.checks.filter((c: any) => c.level === 'fix'))}`).toBe(stop); did.add(!stop ? 'may go' : there('hidden') ? 'stopped for the hidden one' : there('his') ? 'stopped for his own' : `stopped, ${how(unsure[0]!)}`); if (stop) return e;
    for (const w of MODS) {
      const wanted = lines.has(w) ? s.text(WHO[w]) : undefined; const row = e.files.find((f: any) => f.path === at(w)); if (wanted === server.get(w)) { expect(row, `${told}: ${w} is on the server as it is`).toBeUndefined(); continue; }
      expect(row, `${told}: ${w} differs from the server and is not on the list`).toBeTruthy(); expect(row.change === 'delete', told).toBe(wanted === undefined); if (wanted !== undefined) expect(row.source, told).toBe(WHO[w]);
    }
    return e;
  };
  await look();
  for (const t of steps) {
    if (t.do === 'put') { const text = types(type(t.who === 'one' ? 'DG_Crowbar' : `X_${t.who}`, t.n, 1)); if (there(t.who) && s.text(WHO[t.who]) === text) continue; s.write(WHO[t.who], text); if (t.who !== 'hidden') s.commit(); story.push(`put ${t.who} ${t.n}`); }
    else if (t.do === 'gone') { if (!there(t.who)) continue; rmSync(s.full(WHO[t.who]), AGAIN); if (t.who !== 'hidden') s.commit(); story.push(`gone ${t.who}`); }
    else if (t.do === 'line') { if (lines.has(t.who) || !there(t.who)) continue; const p = await s.post('/api/proposals', load(WHO[t.who])); if (p.status !== 201) continue; await save(() => s.approve(p.body)); lines.add(t.who); yes.add(t.who); story.push(`line for ${t.who}`); did.add('line'); }
    else if (t.do === 'hand') { if (lines.has(t.who)) continue; s.write(CORE, s.text(CORE).replace('</economycore>', `${ce(PLACE[t.who], FILE).join('\n')}\n</economycore>`)); s.commit(); lines.add(t.who); story.push(`line for ${t.who} by hand`); did.add('by hand'); }
    else if (t.do === 'stop') { if (!lines.has(t.who)) continue; await save(() => s.save(drop([PLACE[t.who], FILE]))); lines.delete(t.who); yes.delete(t.who); story.push(`stopped ${t.who}`); did.add('stopped reading'); }
    else if (t.do === 'restore') {
      if (!points.length) continue; const to = points[t.point % points.length]!; const target = `studio/${to.batch}-before`; const plan = (await s.post('/api/rollbacks/preview', { target })).body; const r = await s.post('/api/rollbacks', { target, token: plan.token }); if (r.status !== 201) { expect([409, 422], JSON.stringify(r.body)).toContain(r.status); continue; }
      for (const w of HELD) expect(there(w) ? s.text(WHO[w]) : undefined).toBe(to.files.get(w)); lines = new Set(to.lines); yes = new Set(to.yes); story.push(`restored to before ${to.batch}`); did.add('restored');
    }
    else {
      const e = await look(); if (e.blocked || !e.files.length) continue; const r = await s.post('/api/export', { token: e.token, deletes: gives(e) }); expect(r.status, JSON.stringify(r.body)).toBe(201); const id = r.body.latest.id;
      for (const w of MODS) { const f = e.files.find((x: any) => x.path === at(w)); if (f?.change === 'delete') server.delete(w); else if (f) server.set(w, readFileSync(s.full(`studio/export/${id}/${at(w).replace('server-copy/', '')}`), 'utf8')); }
      expect((await s.post('/api/export/copied', { id })).status).toBe(200); story.push(`${id} copied`); did.add('copied'); continue;
    }
    await look();
  }
  // the way out that the screen names: put his own file and the hidden one away, stop reading what is not certain, then tick the file again
  for (const w of ['hidden', 'his'] as const) if (there(w)) { rmSync(s.full(WHO[w]), AGAIN); if (w === 'his') s.commit(); story.push(`gone ${w}`); }
  const e = await look(); if (!e.blocked) return; did.add('the way out');
  for (const w of MODS) if (lines.has(w) && how(w) !== 'planned') { await s.save(drop([PLACE[w], FILE])); lines.delete(w); yes.delete(w); story.push(`stopped ${w}`); if (there(w)) { await s.save(load(WHO[w])); lines.add(w); yes.add(w); story.push(`line for ${w}`); } }
  expect((await look()).blocked).toBe(false);
}

describe('the screen, the proposals and Export give one answer to which loot file belongs at a place', () => {
  it('in random orders of mods that come, go and are swapped', async () => {
    const p = params(ORDERS); const put = (w: Who): Step => ({ do: 'put', who: w, n: 3 }), gone = (w: Who): Step => ({ do: 'gone', who: w }), line = (w: Mod): Step => ({ do: 'line', who: w }), hand = (w: Mod): Step => ({ do: 'hand', who: w }), stop = (w: Mod): Step => ({ do: 'stop', who: w }), out: Step = { do: 'export' }, back = (point: number): Step => ({ do: 'restore', point });
    const written: [Step[]][] = [
      [[put('one'), line('one'), out, gone('one'), put('two'), out, put('one'), gone('two'), out]], [[put('one'), line('one'), put('his'), out, gone('his'), out, put('hidden'), gone('one')]],
      [[put('two'), line('two'), out, stop('two'), gone('two'), put('one'), line('one'), out]], [[put('one'), line('one'), out, gone('one'), put('two'), stop('one'), line('two'), back(1), out, back(0), line('two'), out]],
      [[hand('two'), put('two'), out, stop('two'), line('two'), out, back(1), hand('one')]],
    ];
    await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 8, maxLength: 14 }).map((more): Step[] => [put('one'), line('one'), ...more]), play), { seed: p.seed, numRuns: written.length + p.numRuns!, endOnFailure: true, examples: written });
    if (process.env.PROPERTY_SEED || process.env.PROPERTY_RUNS) return;
    expect([...did]).toEqual(expect.arrayContaining(['line', 'by hand', 'stopped reading', 'copied', 'may go', 'stopped, missing', 'stopped, unapproved', 'stopped for his own', 'stopped for the hidden one', 'the way out', 'restored']));
  }, 120_000 * (params(ORDERS).numRuns! + 5));
});
