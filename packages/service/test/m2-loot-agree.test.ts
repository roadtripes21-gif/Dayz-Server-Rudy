// One answer to "which loot file belongs at this place, and is that certain?" (docs/records/milestone-2/loot-files.md, R-7 to R-10), in random orders. Three mods whose names give the same place, one of them
// hidden from Git, and a file he puts in the place himself. After every step the Loot files screen, the proposals and Export are held against an answer worked out here, and Export against a PRETEND SERVER.
// More orders: PROPERTY_SEED=<number> PROPERTY_RUNS=<orders> npx vitest run packages/service/test/m2-loot-agree.test.ts
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { params } from '../../core/test/property-helpers';
import { drop, load, M, studio, type, types } from './m2-loot-rig';

const FOLDER = 'mod_loot/Demo_Gear', FILE = 'gear_types.xml', AT = `${M}/${FOLDER}/${FILE}`; const mod = (name: string) => `server-copy/mods/${name}/${FILE}`;
/** `hidden` lies in a folder that Git was told to ignore; `his` in the place itself. */
const WHO = { one: mod('Demo Gear'), two: mod('Demo-Gear'), hidden: mod('Demo_Gear'), his: AT }; type Who = keyof typeof WHO; const MODS = ['one', 'two', 'hidden'] as const;
type Step = { do: 'put'; who: Who; n: number } | { do: 'gone' | 'line'; who: Who } | { do: 'stop' } | { do: 'export' } | { do: 'restore'; point: number };
const who = fc.constantFrom<Who>('one', 'one', 'two', 'two', 'hidden', 'his');
const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ do: fc.constant('put' as const), who, n: fc.constantFrom(3, 5) }) }, { weight: 4, arbitrary: fc.record({ do: fc.constant('gone' as const), who }) }, { weight: 3, arbitrary: fc.record({ do: fc.constant('line' as const), who }) },
  { weight: 1, arbitrary: fc.constant<Step>({ do: 'stop' }) }, { weight: 4, arbitrary: fc.constant<Step>({ do: 'export' }) }, { weight: 2, arbitrary: fc.record({ do: fc.constant('restore' as const), point: fc.nat() }) },
);
/** Windows can hold a file for a moment. */ const AGAIN = { recursive: true, maxRetries: 10, retryDelay: 100 };
const ORDERS = 3; const did = new Set<string>();

async function play(steps: Step[]): Promise<void> {
  const s = await studio({ [WHO.one]: null, '.gitignore': 'server-copy/mods/Demo_Gear/\n' } as unknown as Record<string, string>, { facts: false }); const there = (w: Who) => existsSync(s.full(WHO[w])); const story: string[] = [];
  let line = false; /** The file the line is for. */ let owner: Who | null = null; let server: string | null = null;
  /** How it stood before each save: a restore brings all of it back, and also what the line was for. */ const points: { batch: string; line: boolean; owner: Who | null; files: Map<Who, string> }[] = [];
  const save = async (go: () => Promise<string>) => { const was = { line, owner, files: new Map((['one', 'two', 'his'] as const).filter(there).map((w) => [w as Who, s.text(WHO[w])])) }; points.push({ batch: await go(), ...was }); };
  /** What belongs at the place: the file, or null where nobody can say. */
  const right = (): Who | null => {
    if (there('his')) return 'his'; const wanting = MODS.filter(there); return wanting.length === 1 && wanting[0] !== 'hidden' && wanting[0] === owner ? wanting[0]! : null;
  };
  const look = async () => {
    const at = story.join(' | '); const seen = MODS.filter((w) => w !== 'hidden' && there(w)); if (!line) owner = null; else if (there('his')) owner = 'his'; else if (owner === null && seen.length === 1) owner = seen[0]!;
    const sure = right(); const screen = await s.loot(); const l = screen.lines.find((x: any) => x.folder === FOLDER); expect(!!l, at).toBe(line);
    // the screen: the file that belongs there, or none
    if (line) { const onDisk = there('his') ? 'his' : MODS.filter(there).length === 1 && there('hidden') && (owner === null) ? 'hidden' : sure; expect(l.path, `${at}: the screen, line ${JSON.stringify(l)}`).toBe(onDisk === null ? null : WHO[onDisk]); }
    // the proposals: no line for a second file at that place
    for (const w of ['one', 'two'] as const) if (there(w)) { const f = screen.files.find((x: any) => x.path === WHO[w]); const free = !line && !there('his') && MODS.filter(there).length === 1; expect(f.status === 'ready' || f.status === 'look', `${at}: ${w} is ${f.status}`).toBe(free); if (!free) expect((await s.post('/api/proposals', load(WHO[w]))).status, `${at}: a line for ${w}`).toBeGreaterThanOrEqual(400); }
    // Export: it stops where nobody can say, and only then; and what differs from the server is on its list
    const r = await s.get('/api/export'); expect(r.status, `${at}: ${JSON.stringify(r.body)}`).toBe(200); const e = r.body; const stop = there('hidden') || (line && sure === null); expect(e.blocked, `${at}: ${JSON.stringify(e.checks.filter((c: any) => c.level === 'fix'))}`).toBe(stop); did.add(stop ? (line && sure === null && !there('hidden') ? 'stopped for the place' : 'stopped for the hidden one') : 'may go');
    if (stop) return e; const wanted = (line && sure) || there('his') ? readFileSync(s.full(WHO[sure ?? 'his']), 'utf8') : null; const row = e.files.find((f: any) => f.path === AT);
    if (wanted !== server) { expect(row, `${at}: it differs from the server and is not on the list`).toBeTruthy(); expect(row.change === 'delete', at).toBe(wanted === null); if (wanted !== null) expect(row.source ?? AT, at).toBe(WHO[sure ?? 'his']); }
    return e;
  };
  await look();
  for (const t of steps) {
    if (t.do === 'put') { const text = types(type(t.who === 'one' ? 'DG_Crowbar' : `X_${t.who}`, t.n, 1)); if (there(t.who) && s.text(WHO[t.who]) === text) continue; s.write(WHO[t.who], text); if (t.who !== 'hidden') s.commit(); story.push(`put ${t.who} ${t.n}`); }
    else if (t.do === 'gone') { if (!there(t.who)) continue; rmSync(s.full(WHO[t.who]), AGAIN); if (t.who !== 'hidden') s.commit(); story.push(`gone ${t.who}`); }
    else if (t.do === 'line') { if (line || t.who === 'hidden' || !there(t.who)) continue; const p = await s.post('/api/proposals', load(WHO[t.who])); if (p.status !== 201) continue; await save(() => s.approve(p.body)); line = true; owner = t.who; story.push(`line for ${t.who}`); did.add('line'); }
    else if (t.do === 'stop') { if (!line) continue; await save(() => s.save(drop([FOLDER, FILE]))); line = false; owner = null; story.push('stopped'); did.add('stopped reading'); }
    else if (t.do === 'restore') {
      if (!points.length) continue; const to = points[t.point % points.length]!; const target = `studio/${to.batch}-before`; const plan = (await s.post('/api/rollbacks/preview', { target })).body; const r = await s.post('/api/rollbacks', { target, token: plan.token }); if (r.status !== 201) { expect([409, 422], JSON.stringify(r.body)).toContain(r.status); continue; }
      for (const w of ['one', 'two', 'his'] as const) expect(there(w) ? s.text(WHO[w]) : undefined).toBe(to.files.get(w)); line = to.line; owner = to.owner; story.push(`restored to before ${to.batch}`); did.add('restored');
    }
    else { const e = await look(); if (e.blocked || !e.files.length) continue; const r = await s.post('/api/export', { token: e.token }); expect(r.status, JSON.stringify(r.body)).toBe(201); const id = r.body.latest.id; const made = s.full(`studio/export/${id}/${AT.replace('server-copy/', '')}`); for (const f of e.files) if (f.path === AT) server = f.change === 'delete' ? null : readFileSync(made, 'utf8'); expect((await s.post('/api/export/copied', { id })).status).toBe(200); story.push(`${id} copied`); did.add('copied'); continue; }
    await look();
  }
  // the way out that the screen names: stop reading it, then tick the file he wants
  if (there('hidden')) { rmSync(s.full(WHO.hidden), AGAIN); story.push('gone hidden'); } if (there('his')) { rmSync(s.full(WHO.his), AGAIN); s.commit(); story.push('gone his'); } if (there('one') && there('two')) { rmSync(s.full(WHO.one), AGAIN); s.commit(); story.push('gone one'); }
  const e = await look(); if (!e.blocked) return; did.add('the way out'); await s.save(drop([FOLDER, FILE])); line = false; story.push('stopped'); expect((await look()).blocked).toBe(false); const left = (['one', 'two'] as const).find(there); if (left) { await s.save(load(WHO[left])); line = true; owner = left; story.push(`line for ${left}`); expect((await look()).blocked).toBe(false); }
}

describe('the screen, the proposals and Export give one answer to which loot file belongs at a place', () => {
  it('in random orders of mods that come, go and are swapped', async () => {
    const p = params(ORDERS); const put = (w: Who): Step => ({ do: 'put', who: w, n: 3 }), gone = (w: Who): Step => ({ do: 'gone', who: w }), line = (w: Who): Step => ({ do: 'line', who: w }), out: Step = { do: 'export' };
    const written: [Step[]][] = [[[put('one'), line('one'), out, gone('one'), put('two'), out, put('one'), gone('two'), out]], [[put('one'), line('one'), put('his'), out, gone('his'), out, put('hidden'), gone('one')]], [[put('two'), line('two'), out, { do: 'stop' }, gone('two'), put('one'), line('one'), out]], [[put('one'), line('one'), out, gone('one'), put('two'), { do: 'stop' }, line('two'), { do: 'restore', point: 1 }, out, { do: 'restore', point: 0 }, line('two'), out]]];
    await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 8, maxLength: 14 }).map((more): Step[] => [put('one'), line('one'), ...more]), play), { seed: p.seed, numRuns: written.length + p.numRuns!, endOnFailure: true, examples: written });
    if (process.env.PROPERTY_SEED || process.env.PROPERTY_RUNS) return;
    expect([...did]).toEqual(expect.arrayContaining(['line', 'stopped reading', 'copied', 'may go', 'stopped for the place', 'stopped for the hidden one', 'the way out', 'restored']));
  }, 120_000 * (params(ORDERS).numRuns! + 4));
});
