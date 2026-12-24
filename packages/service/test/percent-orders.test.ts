// Percentages in random orders (approved by the owner, 24 Dec 2026). Each order mixes percentages, typed numbers, changes made outside Studio, restores and restarts.
// After every step, each number in the file, each stock amount, each mark and each remembered percentage must be what a SEPARATE SUM in this file gives.
// The sum is written from the owner's rules (D-009, D-040) and uses none of Studio's code. Real HTTP service, throw-away repo, SYNTHETIC files.
// More orders:  PROPERTY_SEED=<number> PROPERTY_RUNS=<orders> npx vitest run packages/service/test/percent-orders.test.ts  (the same seed gives the same orders again; PowerShell: see the project-conventions skill).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { params } from '../../core/test/property-helpers';
import { STARTING_POINT } from '../src/batch/git';
import { makeRig, rollBack, TYPES } from './api-helpers';

interface Counts { nominal: number; min: number }
interface Item { name: string; cat: string; now: Counts;
  /** The numbers it came in with. */ first: Counts;
  /** 100%. */ stock: Counts;
  /** What it had when Studio last set it, or when it came in: anything else in the file was put there by someone else. */ last: Counts;
  /** The owner set it himself. */ hand: boolean }
interface World { items: Item[]; percents: Record<string, number> }

const twin = (a: Counts, b: Counts) => a.nominal === b.nominal && a.min === b.min;
const up = (a: number, b: number) => Math.floor((a + b - 1) / b); // a / b, rounded up, in whole numbers only
const share = (n: number, percent: number) => up(n * percent, 100);
/** The min that goes with a new nominal: 0 with 0; 60% when it comes from 0; else in proportion, and never above the nominal. */
const minFor = (was: Counts, nominal: number) => (nominal === 0 ? 0 : was.nominal === 0 ? share(nominal, 60) : Math.min(nominal, up(was.min * nominal, was.nominal)));
const own = (i: Item) => (!twin(i.now, i.last) ? 'outside' : i.hand ? 'hand' : null);

type Part = 'takes part' | 'left out' | 'kept' | 'back to stock' | 'new stock' | 'back to new stock';
type Step = { do: 'percent'; cats: readonly string[]; percent: number; parts: Part[]; stock: number } | { do: 'typed'; at: number; nominal: number | null; min: number | null }
  | { do: 'outside'; at: number; nominal: number; min: number | null } | { do: 'added'; nominal: number; min: number } | { do: 'restore'; point: number } | { do: 'restart' };
const amount = fc.oneof({ weight: 1, arbitrary: fc.constantFrom(0, 1, 10) }, { weight: 2, arbitrary: fc.nat(60) });
const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 6, arbitrary: fc.record({ do: fc.constant('percent' as const), cats: fc.constantFrom(['alpha'], ['alpha'], ['beta'], ['alpha', 'beta']), percent: fc.oneof(fc.constantFrom(0, 100, 110, 120), fc.nat(300)), stock: amount,
    parts: fc.array(fc.oneof({ weight: 5, arbitrary: fc.constant<Part>('takes part') }, { weight: 5, arbitrary: fc.constantFrom<Part>('left out', 'kept', 'back to stock', 'back to stock', 'new stock', 'back to new stock') }), { minLength: 7, maxLength: 7 }) }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('typed' as const), at: fc.nat(), nominal: fc.option(amount, { nil: null, freq: 4 }), min: fc.option(amount, { nil: null, freq: 1 }) }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('outside' as const), at: fc.nat(), nominal: amount, min: fc.option(amount, { nil: null }) }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('added' as const), nominal: amount, min: amount }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('restore' as const), point: fc.nat() }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('restart' as const) }) },
);
const order = fc.array(step, { minLength: 8, maxLength: 8 });
const ORDERS = 5; // random ones; the two written out below come on top

const text = (w: World) => '<types>\r\n' + w.items.map((i) => `  <type name="${i.name}">\r\n    <nominal>${i.now.nominal}</nominal>\r\n    <min>${i.now.min}</min>\r\n    <category name="${i.cat}"/>\r\n  </type>\r\n`).join('') + '</types>';
const came = (name: string, cat: string, nominal: number, min: number): Item => ({ name, cat, now: { nominal, min }, first: { nominal, min }, stock: { nominal, min }, last: { nominal, min }, hand: false });
/** Uneven numbers, a 0, a 1, and one that came in with its min above its nominal. */
const begin = (): World => ({ percents: {}, items: [came('Ten', 'alpha', 10, 5), came('One', 'alpha', 1, 1), came('Off', 'alpha', 0, 0), came('MinAbove', 'alpha', 10, 30), came('Seven', 'alpha', 7, 3), came('Forty', 'beta', 40, 20)] });

/** The separate sum for one percentage. Changes `w`, and says which numbers the file should get. */
function percentage(w: World, cat: string, percent: number, part: (i: Item) => Part, typed: number): void {
  for (const i of w.items.filter((x) => x.cat === cat)) {
    const p = part(i);
    if (p === 'left out') continue;
    if (p === 'kept') { i.hand = true; i.last = { ...i.now }; continue; }
    const back = p === 'back to stock' || p === 'back to new stock';
    if ((p === 'new stock' || p === 'back to new stock') && typed !== i.stock.nominal) i.stock = typed === i.first.nominal ? { ...i.first } : { nominal: typed, min: minFor(i.first, typed) };
    if (own(i) && !back) { count('left alone'); continue; }
    if (own(i)) count('put back to stock');
    const nominal = share(i.stock.nominal, percent);
    const min = nominal === i.stock.nominal ? Math.min(i.stock.min, nominal) : minFor(i.stock, nominal);
    if (!(nominal === i.stock.nominal && twin(i.now, i.stock))) i.now = { nominal, min }; // still as it came in: left as it is, also with its min above its nominal
    i.last = { ...i.now }; i.hand = false;
  }
  w.percents[cat] = percent;
}

/** What the orders did together: a random test that never puts an item back, or never restores, would prove nothing. */
const did = new Map<string, number>();
const count = (what: string) => did.set(what, (did.get(what) ?? 0) + 1);

async function play(steps: Step[]): Promise<void> {
  const rig = await makeRig();
  try {
    let w = begin();
    rig.repo.write(TYPES, text(w)); rig.repo.git('commit', '-q', '-a', '--amend', '-m', STARTING_POINT); // as in a data folder that Studio set up
    const points = new Map<string, World>(); // what was true at each of Studio's snapshots
    const story: string[] = [];
    const see = async () => {
      const at = story.join(' | ');
      expect(readFileSync(join(rig.repo.root, TYPES), 'utf8'), at).toBe(text(w)); // every number, and nothing else in the file moved
      const s = (await rig.get(`/api/types?file=${encodeURIComponent(TYPES)}`)).body;
      expect(s.entries.map((e: any) => ({ name: e.name, now: { nominal: e.nominal, min: e.min }, stock: { nominal: e.stock?.nominal, min: e.stock?.min }, own: e.own ?? null })), at)
        .toEqual(w.items.map((i) => ({ name: i.name, now: i.now, stock: i.stock, own: own(i) })));
      expect(Object.fromEntries(s.remembered.percents.map((p: any) => [p.category, p.percent])), at).toEqual(w.percents);
    };
    /** Proposes, approves and saves; `next` is the separate sum's answer. A proposal that would change nothing is refused, and then the sum must agree. */
    const save = async (what: string, reqs: Record<string, unknown>[], next: World) => {
      const same = JSON.stringify(next.items) === JSON.stringify(w.items) && Object.entries(next.percents).every(([c, p]) => p === (w.percents[c] ?? 100));
      const made = []; for (const r of reqs) made.push(await rig.post('/api/proposals', { file: TYPES, ...r }));
      const at = [...story, `${what} ${JSON.stringify(reqs)}`].join(' | ');
      const good = made.filter((m) => m.status === 201);
      for (const m of made) if (m.status !== 201) expect([m.status, m.body.error?.code], `${at} ${JSON.stringify(m.body)}`).toEqual([422, 'no-change']);
      expect(good.length === 0, at).toBe(same);
      const shown = good.flatMap((m) => m.body.preview.fields.map((f: any) => `${f.item} ${f.field} ${f.before} -> ${f.after}`)).sort();
      expect(shown, at).toEqual(next.items.flatMap((i, n) => (['nominal', 'min'] as const).filter((f) => i.now[f] !== w.items[n]!.now[f]).map((f) => `${i.name} ${f} ${w.items[n]!.now[f]} -> ${i.now[f]}`)).sort());
      if (same) return;
      for (const m of good) expect((await rig.post(`/api/proposals/${m.body.id}/approve`, {})).status, at).toBe(200);
      const r = await rig.post('/api/batches', { proposalIds: good.map((m) => m.body.id) });
      expect(r.status, `${at} ${JSON.stringify(r.body)}`).toBe(201);
      // a percentage that was not saved is not remembered either: 100% where nothing was set before
      if (made.length > good.length) for (const [n, m] of made.entries()) if (m.status !== 201) { const c = reqs[n]!.category as string; if (w.percents[c] === undefined) delete next.percents[c]; }
      points.set(`studio/${r.body.batch}-before`, structuredClone(w)); points.set(`studio/${r.body.batch}-after`, structuredClone(next));
      w = next; story.push(`${r.body.batch} ${what} ${JSON.stringify(reqs)}`); count(what);
    };
    const outside = (what: string) => { rig.repo.write(TYPES, text(w)); rig.repo.git('commit', '-q', '-a', '-m', 'by hand'); story.push(what); count(what.split(' ')[0]!); };

    await see();
    for (const s of steps) {
      const next = structuredClone(w); const i = 'at' in s ? next.items[s.at % next.items.length]! : undefined;
      if (s.do === 'percent') {
        const part = (x: Item) => s.parts[next.items.indexOf(x)]!;
        const names = (cat: string, ...p: Part[]) => next.items.filter((x) => x.cat === cat && p.includes(part(x))).map((x) => x.name);
        const reqs = s.cats.map((category) => ({ kind: 'types-percent', category, percent: s.percent, except: names(category, 'left out'), keep: names(category, 'kept'), follow: names(category, 'back to stock', 'back to new stock'),
          stock: Object.fromEntries(names(category, 'new stock', 'back to new stock').map((n) => [n, s.stock])) }));
        for (const c of s.cats) percentage(next, c, s.percent, part, s.stock);
        await save('percent', reqs, next);
      } else if (s.do === 'typed') {
        const nominal = s.nominal ?? i!.now.nominal; if (s.nominal === null && s.min === null) continue;
        const min = s.min === null ? minFor(i!.now, nominal) : Math.min(s.min, nominal);
        const changes = !twin(i!.now, { nominal, min });
        if (changes) { i!.now = { nominal, min }; i!.last = { nominal, min }; i!.hand = true; }
        await save('typed', [{ kind: 'types', name: i!.name, ...(s.nominal === null ? {} : { nominal }), ...(s.min === null ? {} : { min }) }], next);
      } else if (s.do === 'outside') {
        const now = { nominal: s.nominal, min: s.min ?? i!.now.min };
        if (twin(i!.now, now)) continue;
        i!.now = now; w = next; outside(`outside ${i!.name} ${JSON.stringify(now)}`);
      } else if (s.do === 'added') {
        if (w.items.some((x) => x.name === 'Later')) continue;
        next.items.push(came('Later', 'alpha', s.nominal, s.min)); w = next; outside(`added ${s.nominal}/${s.min}`);
      } else if (s.do === 'restore') {
        const to = [...points].filter(([, p]) => JSON.stringify(p) !== JSON.stringify(w)); // the ones a restore would change something for
        if (!to.length) continue;
        const [tag, then] = to[s.point % to.length]!; const r = await rollBack(rig.post, tag);
        expect(r.status, `${story.join(' | ')} restore ${tag} ${JSON.stringify(r.body)}`).toBe(201);
        points.set(`studio/${r.body.id}-before`, structuredClone(w)); points.set(`studio/${r.body.id}-after`, structuredClone(then));
        w = structuredClone(then); story.push(`restored ${tag}`); count('restored');
      } else { await rig.restart(); story.push('restarted'); count('restarted'); }
      await see();
    }
  } catch (e) { await rig.cleanup().catch(() => {}); throw e; } // a folder Windows will not delete must not hide what went wrong
  await rig.cleanup();
}

describe('Percentages in random orders, against a separate sum', () => {
  it('the separate sum itself: 10 at 120% is 12, at 110% it is 11, and the min goes along', () => {
    const w = begin(); const ten = w.items[0]!;
    percentage(w, 'alpha', 120, () => 'takes part', 0); expect(ten.now).toEqual({ nominal: 12, min: 6 });
    percentage(w, 'alpha', 110, () => 'takes part', 0); expect(ten.now).toEqual({ nominal: 11, min: 6 });
    percentage(w, 'alpha', 100, () => 'takes part', 0); expect(w.items.map((i) => [i.now.nominal, i.now.min])).toEqual([[10, 5], [1, 1], [0, 0], [10, 10], [7, 3], [40, 20]]);
  });
  it('after every step, each number, stock amount, mark and remembered percentage is what the separate sum gives', async () => {
    const of = (percent: number, ...back: number[]): Step => ({ do: 'percent', cats: ['alpha'], percent, parts: Array.from({ length: 7 }, (_, i) => (back.includes(i) ? 'back to stock' : 'takes part')), stock: 0 });
    did.clear();
    const p = params(ORDERS);
    const written: [Step[]][] = [
      [[of(120), { do: 'restart' }, of(110)]], // the owner's example: 10 at 120% is 12, and then 110% gives 11
      // Ten changed outside Studio, One set by the owner: 120% leaves both alone. Put back to stock at 0%, they follow the percentages again, also Ten, whose number does not move because it was 0 already.
      [[{ do: 'outside', at: 0, nominal: 0, min: 0 }, { do: 'typed', at: 1, nominal: 5, min: null }, of(120), of(0, 0, 1), of(50)]],
    ];
    await fc.assert(fc.asyncProperty(order, play), {
      seed: p.seed, numRuns: written.length + p.numRuns!, endOnFailure: true, // no search for a shorter order: every try takes seconds, and the same seed plays the same orders again
      examples: written,
    });
    if (process.env.PROPERTY_SEED || process.env.PROPERTY_RUNS) return;
    // with the fixed seed: the orders really did all of this
    expect([...did.keys()]).toEqual(expect.arrayContaining(['percent', 'typed', 'outside', 'added', 'restored', 'restarted', 'left alone', 'put back to stock']));
  }, 180_000 * (params(ORDERS).numRuns! + 2));
});
