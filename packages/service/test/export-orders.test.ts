// Export in random orders (approved by the owner, 24 Dec 2026). Each order makes changes, restores and export folders, and copies all, part or none of each folder to a
// PRETEND SERVER: a list of files and their bytes, kept here and never seen by Studio. After every step, each file that differs from that server must be on Studio's list.
// Reviewers wrote tests like this by hand and threw them away; this one stays. Real HTTP service, throw-away repo, SYNTHETIC files.
// More orders:  PROPERTY_SEED=<number> PROPERTY_RUNS=<orders> npx vitest run packages/service/test/export-orders.test.ts  (the same seed gives the same orders again; PowerShell: see the project-conventions skill).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { params } from '../../core/test/property-helpers';
import { STARTING_POINT } from '../src/batch/git';
import { makeRig, rollBack, zoneJson, MARKET, TYPES, ZONE } from './api-helpers';
import { gives } from './gives';

/** The files under a folder, by path, with their bytes. */
type Files = Map<string, Buffer>;
const filesIn = (dir: string, at = dir): Files => new Map(!existsSync(dir) ? [] : readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const full = join(dir, e.name);
  return e.isDirectory() ? [...filesIn(full, at)] : [[relative(at, full).split('\\').join('/'), readFileSync(full)] as [string, Buffer]];
}));
/** Git's own name for some bytes, worked out here and not by Studio. */
const oidOf = (b: Buffer) => createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
const same = (a: Buffer | undefined, b: Buffer | undefined) => (a && b ? a.equals(b) : a === b);
const sorted = (paths: Iterable<string>) => [...new Set(paths)].sort();

const EXTRA = 'server-copy/mods/Another mod/settings.json';
// Few different values, so an order often comes back to bytes the server has, or had before.
const byHand: Record<string, string[]> = { [EXTRA]: ['{ "a": 1 }', '{ "a": 2 }'], [ZONE]: [zoneJson(), zoneJson().replace('150.0', '900.0')] };
type Copy = 'all' | 'part' | 'none';
type Step = { do: 'save'; req: Record<string, unknown> & { kind: string } } | { do: 'by hand'; file: string; to: number | null } | { do: 'restore'; point: number }
  | { do: 'export'; fromStart: boolean; copy: Copy; part: number; say: boolean } | { do: 'copy'; copy: Copy; part: number; say: boolean } | { do: 'restart' };
const amount = fc.record({ kind: fc.constant('types'), file: fc.constant(TYPES), name: fc.constantFrom('Ratio', 'Big'), nominal: fc.constantFrom(30, 40) });
const price = fc.record({ kind: fc.constant('market-price'), className: fc.constant('orphan'), price: fc.constantFrom(20, 77) });
const saved = (req: fc.Arbitrary<Record<string, unknown> & { kind: string }>): fc.Arbitrary<Step> => fc.record({ do: fc.constant('save' as const), req });
const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 4, arbitrary: saved(fc.oneof({ weight: 2, arbitrary: amount }, { weight: 2, arbitrary: price },
    { weight: 1, arbitrary: fc.record({ kind: fc.constant('zone'), file: fc.constant(ZONE), radius: fc.constantFrom(150, 200) }) },
    { weight: 1, arbitrary: fc.record({ kind: fc.constant('zone-delete'), path: fc.constant(ZONE) }) })) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('by hand' as const), file: fc.constantFrom(EXTRA, ZONE), to: fc.constantFrom(0, 1, null) }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('restore' as const), point: fc.nat() }) },
  { weight: 4, arbitrary: fc.record({ do: fc.constant('export' as const), fromStart: fc.boolean(), copy: fc.constantFrom<Copy>('all', 'all', 'part', 'none'), part: fc.nat(), say: fc.boolean() }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('copy' as const), copy: fc.constantFrom<Copy>('all', 'part'), part: fc.nat(), say: fc.boolean() }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('restart' as const) }) },
);
/** A change in two files first, so there is something to copy, whole or in part, and something to go back to. */
const order = fc.tuple(saved(amount), saved(price), fc.array(step, { minLength: 6, maxLength: 6 })).map(([a, b, more]) => [a, b, ...more]);
const ORDERS = 5; // random ones; the two written out below come on top

/** What the orders did together: a random test that never copies a part, or never restores, would prove nothing. */
const did = new Map<string, number>();
const count = (what: string) => did.set(what, (did.get(what) ?? 0) + 1);

async function play(steps: Step[]): Promise<void> {
  const rig = await makeRig();
  try {
    rig.repo.git('commit', '-q', '--amend', '-m', STARTING_POINT); // as in a data folder that Studio set up: every change since then counts, also one made by hand
    const work = () => new Map([...filesIn(join(rig.repo.root, 'server-copy'))].map(([p, b]) => [`server-copy/${p}`, b]));
    const server: Files = work();
    /** The folder that waits for an answer: what it holds, and what the owner has copied of it. */
    let folder: { id: string; held: Files; deletes: string[]; done: Set<string> } | null = null;
    /** Files in folders the owner did not call copied: Studio cannot know which bytes the server has, so they stay on the list. */
    const doubt = new Set<string>();
    const story: string[] = [];

    /** Studio's answer to "what is there to copy?". It cannot see the server, so it stays the same until something changes in Studio. */
    let answer: any;
    const look = async () => { answer = (await rig.get('/api/export')).body; return check(answer); };
    /** Holds a list against the pretend server. */
    const check = (s: any, fromStart = false): any => {
      const now = work(); const at = story.join(' | ');
      expect(s.files, at).toBeInstanceOf(Array);
      const differs = sorted([...now.keys(), ...server.keys()]).filter((p) => !same(now.get(p), server.get(p)));
      const listed: string[] = s.files.map((f: any) => f.path);
      expect(listed, `${at}: a file differs from the server and is not on the list`).toEqual(expect.arrayContaining(differs));
      if (!fromStart) expect(listed, `${at}: exactly the files that differ, and those Studio cannot know`).toEqual(sorted([...differs, ...doubt]));
      for (const f of s.files) {
        const has = now.get(f.path); const what = `${at}: ${f.path}`;
        expect(f.oid, what).toBe(has ? oidOf(has) : null);
        expect(f.change === 'delete', what).toBe(!has);
        if (f.change === 'new' || (has && !server.has(f.path) && !doubt.has(f.path))) expect([f.change, server.has(f.path)], what).toEqual(['new', false]);
        if (!fromStart && !f.again) expect(differs.includes(f.path) || doubt.has(f.path), what).toBe(true);
        if (f.again === 'same') expect(differs, what).not.toContain(f.path);
        if (f.again === 'unsure') expect(doubt, what).toContain(f.path);
      }
      expect(s.blocked, at).toBe(false);
      expect(s.latest?.id ?? null, at).toBe(folder?.id ?? null);
      if (folder) expect(s.latest, at).toMatchObject({ state: 'complete', files: folder.held.size, deletes: folder.deletes.map((p) => p.replace('server-copy/', '')) });
      // F-335: the screen gives the steps of a folder only while it is `current`: then copying and deleting exactly what it holds makes every file on the list as it is in the working copy
      if (folder) { const f = folder; expect(s.latest.current, `${at}: ${f.id} is right`).toBe(same(Buffer.from(sorted([...f.held.keys(), ...f.deletes]).join('\n')), Buffer.from(sorted(listed).join('\n'))) && [...f.held].every(([p, b]) => same(b, now.get(p))) && f.deletes.every((p) => !now.has(p))); count(s.latest.current ? 'a folder that is right' : 'a folder that is older than the list'); }
      return s;
    };
    /** The owner copies from the folder on the disk to the server by hand, and says "I've copied them" only when that is true. */
    const copy = async (how: Copy, part: number, say: boolean) => {
      if (!folder) return;
      const holds = sorted([...folder.held.keys(), ...folder.deletes]); const skip = part % holds.length; const more = holds.length > 2 && part % 2 === 0;
      const what = how === 'none' ? [] : holds.filter((_, i) => how === 'all' || (i !== skip && !(more && i === (skip + 1) % holds.length))); // a part: all but one or two of them
      for (const p of what) { const b = folder.held.get(p); if (b) server.set(p, b); else server.delete(p); folder.done.add(p); }
      const whole = folder.done.size === folder.held.size + folder.deletes.length;
      count(whole ? 'copied whole' : what.length ? 'copied in part' : 'not copied');
      story.push(`${folder.id}: copied ${what.length}`);
      check(answer);
      if (!whole || !say) return;
      const r = await rig.post('/api/export/copied', { id: folder.id });
      expect(r.status).toBe(200);
      story.push(`${folder.id} called copied`); count('called copied');
      folder = null; doubt.clear();
      answer = check(r.body);
    };
    const makeFolder = async (fromStart: boolean) => {
      const s = fromStart ? check((await rig.get('/api/export?from=start')).body, true) : answer;
      const r = await rig.post('/api/export', { token: s.token, deletes: gives(s), ...(fromStart ? { all: true } : {}), ...(folder ? { notCopied: folder.id } : {}) });
      if (!s.files.length) { expect(r.status).toBe(409); return; }
      expect(r.status, story.join(' | ')).toBe(201);
      const id = r.body.latest.id as string;
      const held = new Map([...filesIn(join(rig.repo.root, 'studio', 'export', id))].map(([p, b]) => [`server-copy/${p}`, b]));
      if (folder) count('answered no');
      folder = { id, held, deletes: s.files.filter((f: any) => f.change === 'delete').map((f: any) => f.path), done: new Set() };
      expect(sorted([...held.keys(), ...folder.deletes])).toEqual(s.files.map((f: any) => f.path));
      if (folder.deletes.length) count('a file to delete');
      for (const f of s.files) doubt.add(f.path);
      story.push(`${id} made${fromStart ? ' from the start' : ''}`); count('made');
      check(r.body, fromStart);
      if (fromStart) await look(); else answer = r.body;
    };

    await look();
    for (const s of steps) {
      if (s.do === 'save') {
        const p = await rig.post('/api/proposals', s.req);
        if (p.status !== 201) { expect([404, 422], `${story.join(' | ')}: ${JSON.stringify(s.req)} ${JSON.stringify(p.body)}`).toContain(p.status); continue; } // nothing to change, or the zone is gone
        expect((await rig.post(`/api/proposals/${p.body.id}/approve`, {})).status).toBe(200);
        const r = await rig.post('/api/batches', { proposalIds: [p.body.id] });
        expect(r.status, JSON.stringify(r.body)).toBe(201);
        story.push(`${r.body.batch}: ${p.body.summary}`); count(`saved ${s.req.kind}`);
      } else if (s.do === 'by hand') {
        const bytes = s.to === null ? undefined : Buffer.from(byHand[s.file]![s.to]!);
        if (same(work().get(s.file), bytes)) continue;
        if (bytes) { rig.repo.write(s.file, bytes); rig.repo.git('add', '--', s.file); } else rig.repo.git('rm', '-q', '--', s.file);
        rig.repo.git('commit', '-q', '-m', 'by hand');
        story.push(`by hand: ${s.file} ${s.to === null ? 'deleted' : `= ${s.to}`}`); count('by hand');
      } else if (s.do === 'restore') {
        const all = rig.repo.git('tag', '--list', 'studio/*').split('\n').filter(Boolean);
        const [now, ...then] = rig.repo.git('rev-parse', 'HEAD:server-copy', ...all.map((t) => `${t}:server-copy`)).split('\n');
        const points = all.filter((_, i) => then[i] !== now); // the ones a restore would change something for
        if (!points.length) continue;
        const to = points[s.point % points.length]!; const r = await rollBack(rig.post, to);
        expect(r.status, JSON.stringify(r.body)).toBe(201);
        story.push(`restored to ${to}`); count('restored');
      } else if (s.do === 'export') { await makeFolder(s.fromStart); await copy(s.copy, s.part, s.say); continue; }
      else if (s.do === 'copy') { await copy(s.copy, s.part, s.say); continue; }
      else { await rig.restart(); story.push('restarted'); }
      await look();
    }
    // the way out is always the same: one more folder, all of it copied. Then the server is the working copy, byte for byte, and the list is empty.
    if (answer.files.length) { await makeFolder(false); await copy('all', 0, true); }
    const now = work();
    expect(sorted(server.keys())).toEqual(sorted(now.keys()));
    for (const [p, b] of now) expect(same(server.get(p), b), `${story.join(' | ')}: ${p} at the end`).toBe(true);
    expect((await look()).files).toEqual([]);
  } catch (e) { await rig.cleanup().catch(() => {}); throw e; } // a folder Windows will not delete must not hide what went wrong
  await rig.cleanup();
}

describe('Export in random orders, against a pretend server', () => {
  it('after every step, each file that differs from the server is on the list', async () => {
    const ratio = (nominal: number): Step => ({ do: 'save', req: { kind: 'types', file: TYPES, name: 'Ratio', nominal } });
    const make = (copy: Copy): Step => ({ do: 'export', fromStart: false, copy, part: 0, say: true });
    const back: Step = { do: 'restore', point: 1 }; // to before the first batch
    const copyLater: Step = { do: 'copy', copy: 'all', part: 0, say: true };
    const p = params(ORDERS);
    const written: [Step[]][] = [
      [[ratio(30), make('all'), back, make('all')]], // the owner's example: copied a 30, then restored to 15
      [[ratio(30), make('none'), ratio(40), copyLater, make('none'), back, copyLater]], // the folder is copied only after Studio's own numbers have moved on: the server has what the FOLDER held
    ];
    await fc.assert(fc.asyncProperty(order, play), {
      seed: p.seed, numRuns: written.length + p.numRuns!, endOnFailure: true, // no search for a shorter order: every try takes seconds, and the same seed plays the same orders again
      examples: written,
    });
    if (process.env.PROPERTY_SEED || process.env.PROPERTY_RUNS) return;
    // with the fixed seed: the orders really did all of this
    expect([...did.keys()]).toEqual(expect.arrayContaining(['made', 'copied whole', 'copied in part', 'not copied', 'called copied', 'answered no', 'a file to delete', 'a folder that is right', 'a folder that is older than the list', 'restored', 'by hand', 'saved types', 'saved market-price', 'saved zone-delete']));
  }, 180_000 * (params(ORDERS).numRuns! + 2));
});
