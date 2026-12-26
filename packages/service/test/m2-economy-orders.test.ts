// Goal 3 of milestone 2: percentages for subcategories in random orders, with merged and removed subcategories, typed numbers, stock amounts approved on the Suggestions screen, changes made outside Studio, restores and restarts.
// After every step each number in the file, each mark and each remembered percentage must be what a SEPARATE SUM in this file gives. It is written from the owner's rules and uses none of Studio's code. SYNTHETIC files.
// More orders:  PROPERTY_SEED=<number> PROPERTY_RUNS=<orders> npx vitest run packages/service/test/m2-economy-orders.test.ts
import { describe, it, expect, afterEach, vi } from 'vitest';
import fc from 'fast-check';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { params } from '../../core/test/property-helpers';
import { rollBack } from './api-helpers';
import { FILE, own as START, studio } from './m2-economy-rig';
import { STARTING_POINT } from '../src/batch/git';

interface Counts { nominal: number; min: number }
/** `home`: the subcategory its name puts it in; null: none. `first`: what it came in with. `stock`: its 100%. `last`: what Studio last left it at. */
interface Item { name: string; cat: string | null; home: string | null; now: Counts; first: Counts; stock: Counts; last: Counts; hand: boolean }
interface Change { id: string; from: string; /** null: removed. */ into: string | null; off?: boolean }
interface World { items: Item[]; whole: Record<string, number>; parts: Record<string, number>; changes: Change[] }

const twin = (a: Counts, b: Counts) => a.nominal === b.nominal && a.min === b.min; const up = (a: number, b: number) => Math.floor((a + b - 1) / b);
const minFor = (was: Counts, nominal: number) => (nominal === 0 ? 0 : was.nominal === 0 ? up(nominal * 60, 100) : Math.min(nominal, up(was.min * nominal, was.nominal)));
const at = (stock: Counts, percent: number): Counts => { const nominal = up(stock.nominal * percent, 100); return { nominal, min: nominal === stock.nominal ? Math.min(stock.min, nominal) : minFor(stock, nominal) }; };
const mine = (i: Item) => (!twin(i.now, i.last) ? 'outside' : i.hand ? 'hand' : null);
/** The subcategories that are gone, and where their items are now. */
const gone = (w: World) => new Map(w.changes.filter((c) => !c.off).map((c) => [c.from, c.into] as const));
const place = (w: World, i: Item): string | null => { const g = gone(w); let p = i.home; while (p !== null && g.has(p)) p = g.get(p)!; return p; };
const key = (group: string | null) => group ?? 'none';
const percentFor = (w: World, i: Item) => (i.cat === 'weapons' ? w.parts[key(place(w, i))] : undefined) ?? w.whole[String(i.cat)] ?? 100;
const set = (i: Item, percent: number, also = false) => { if (mine(i) && !also) return; if (!(up(i.stock.nominal * percent, 100) === i.stock.nominal && twin(i.now, i.stock))) i.now = at(i.stock, percent); i.last = { ...i.now }; i.hand = false; };

const GROUPS = ['assault-rifles', 'carbines', null] as const;
type Step = { do: 'part'; group: number; percent: number } | { do: 'whole'; percent: number } | { do: 'typed'; at: number; nominal: number } | { do: 'outside'; at: number; nominal: number }
  | { do: 'amount'; at: number; amount: number } | { do: 'gone'; from: number; into: boolean } | { do: 'undo' } | { do: 'restore'; point: number };
const percent = fc.oneof(fc.constantFrom(0, 50, 100, 120, 150), fc.nat(300));
const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 6, arbitrary: fc.record({ do: fc.constant('part' as const), group: fc.nat(2), percent }) }, { weight: 2, arbitrary: fc.record({ do: fc.constant('whole' as const), percent }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('typed' as const), at: fc.nat(), nominal: fc.nat(40) }) }, { weight: 1, arbitrary: fc.record({ do: fc.constant('outside' as const), at: fc.nat(), nominal: fc.nat(40) }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('amount' as const), at: fc.nat(), amount: fc.nat(40) }) }, { weight: 3, arbitrary: fc.record({ do: fc.constant('gone' as const), from: fc.nat(1), into: fc.boolean() }) }, { weight: 2, arbitrary: fc.record({ do: fc.constant('undo' as const) }) }, { weight: 2, arbitrary: fc.record({ do: fc.constant('restore' as const), point: fc.nat() }) },
);
const ORDERS = 2;
const TYPE = /<type name="(\w+)">\s*<nominal>(\d+)<\/nominal>\s*<min>(\d+)<\/min>\s*(?:<category name="(\w+)"\/>)?/g;
const homeOf = (name: string) => (/AssaultRifle$/.test(name) ? 'assault-rifles' : /Carbine$/.test(name) ? 'carbines' : null);
const begin = (): World => ({ whole: {}, parts: {}, changes: [], items: [...START.matchAll(TYPE)].map((m) => { const c = { nominal: Number(m[2]), min: Number(m[3]) }; return { name: m[1]!, cat: m[4] ?? null, home: homeOf(m[1]!), now: c, first: c, stock: { ...c }, last: { ...c }, hand: false }; }) });
const text = (w: World) => START.replace(TYPE, (whole, name: string) => { const i = w.items.find((x) => x.name === name)!; return whole.replace(/<nominal>\d+/, `<nominal>${i.now.nominal}`).replace(/<min>\d+/, `<min>${i.now.min}`); });

/** What the orders did together: one that never merges, or never restores, would prove nothing. */
const did = new Map<string, number>(); const count = (what: string) => did.set(what, (did.get(what) ?? 0) + 1);
vi.setConfig({ testTimeout: 180_000 * (params(ORDERS).numRuns! + 2) });
const undo: (() => void | Promise<void>)[] = [];
const clean = async () => { while (undo.length) await undo.pop()!(); }; afterEach(clean);

async function play(steps: Step[]): Promise<void> {
  const s = await studio(undo); s.repo.git('commit', '-q', '--amend', '-m', STARTING_POINT); let w = begin(); // the first save, as in a data folder that Studio set up: it says what stock is
  const story: string[] = []; const points = new Map<string, World>();
  const see = async () => {
    const said = story.join(' | '); expect(s.file(), said).toBe(text(w)); // every number, and nothing else in the file moved
    const { entries, remembered } = (await s.get(`/api/types?file=${encodeURIComponent(FILE)}`)).body; expect(entries.map((e: any) => [e.name, e.stock.nominal, e.stock.min, e.own]), said).toEqual(w.items.map((i) => [i.name, i.stock.nominal, i.stock.min, mine(i)]));
    expect(Object.fromEntries(remembered.percents.map((p: any) => [String(p.category), p.percent])), said).toEqual(w.whole);
    expect(Object.fromEntries((remembered.parts ?? []).map((p: any) => [key(p.group), p.percent])), said).toEqual(Object.fromEntries(Object.entries(w.parts).filter(([g]) => !gone(w).has(g))));
  };
  /** Proposes, approves and saves; `next` is the separate sum's answer, `same` whether it says that nothing changes. */
  const save = async (what: string, request: Record<string, unknown>, next: World, same: boolean) => {
    const p = await s.post('/api/proposals', request); const said = [...story, `${what} ${JSON.stringify(request)}`].join(' | '); if (same) { expect([p.status, p.body.error?.code], `${said} ${JSON.stringify(p.body)}`).toEqual([422, 'no-change']); return; }
    expect(p.status, `${said} ${JSON.stringify(p.body)}`).toBe(201);
    expect(p.body.preview.fields.map((f: any) => `${f.item} ${f.field} ${f.before} ${f.after}`).sort(), said).toEqual(next.items.flatMap((i, n) => (['nominal', 'min'] as const).filter((f) => i.now[f] !== w.items[n]!.now[f]).map((f) => `${i.name} ${f} ${w.items[n]!.now[f]} ${i.now[f]}`)).sort());
    const b = await s.save(await s.approve(p)); points.set(`studio/${b}-before`, structuredClone(w)); points.set(`studio/${b}-after`, structuredClone(next)); for (const c of next.changes) c.id ||= `${b}/0`; for (const c of points.get(`studio/${b}-after`)!.changes) c.id ||= `${b}/0`; w = next; story.push(`${b} ${what}`); count(what);
  };
  await see();
  for (const x of steps) {
    const next = structuredClone(w); const weapons = next.items.filter((i) => i.cat === 'weapons'); const i = 'at' in x ? next.items[x.at % next.items.length]! : undefined;
    if (x.do === 'part') {
      const group = GROUPS[x.group]!; const those = weapons.filter((y) => place(next, y) === group); if ((group !== null && gone(w).has(group)) || !those.length) continue;
      const was = w.parts[key(group)] ?? w.whole.weapons ?? 100; next.parts[key(group)] = x.percent; for (const y of those) set(y, x.percent);
      await save('part', { kind: 'types-percent', file: FILE, category: 'weapons', group, percent: x.percent }, next, was === x.percent && JSON.stringify(next.items.map((y) => y.now)) === JSON.stringify(w.items.map((y) => y.now)));
    } else if (x.do === 'whole') {
      next.whole.weapons = x.percent; const live = Object.entries(w.parts).filter(([g]) => !gone(w).has(g)); next.parts = {}; for (const y of weapons) set(y, x.percent);
      await save('whole', { kind: 'types-percent', file: FILE, category: 'weapons', percent: x.percent }, next, (w.whole.weapons ?? 100) === x.percent && live.every(([, p]) => p === x.percent) && JSON.stringify(next.items.map((y) => y.now)) === JSON.stringify(w.items.map((y) => y.now)));
    } else if (x.do === 'typed') {
      const now = { nominal: x.nominal, min: minFor(i!.now, x.nominal) }; const same = twin(now, i!.now); if (!same) { i!.now = now; i!.last = { ...now }; i!.hand = true; } await save('typed', { kind: 'types', file: FILE, name: i!.name, nominal: x.nominal }, next, same);
    } else if (x.do === 'outside') {
      if (i!.now.nominal === x.nominal) continue; i!.now = { nominal: x.nominal, min: i!.now.min }; w = next; writeFileSync(join(s.repo.root, FILE), text(w)); s.repo.git('commit', '-q', '-a', '-m', 'by hand'); story.push(`outside ${i!.name} ${x.nominal}`); count('outside');
    } else if (x.do === 'amount') {
      // the amount becomes the item's 100%, and the file gets the percentage of its own subcategory, which stays; so do all the others
      const was = structuredClone(i!); const at100 = percentFor(w, i!); if (mine(i!) !== 'hand') { i!.stock = x.amount === i!.first.nominal ? { ...i!.first } : { nominal: x.amount, min: minFor(i!.first, x.amount) }; set(i!, at100, true); if (i!.cat === 'weapons' && Object.keys(w.parts).length) next.parts[key(place(w, i!))] = at100; else next.whole[String(i!.cat)] = at100; }
      await save('amount', { kind: 'stock-suggested', file: FILE, rows: [{ names: [i!.name], amount: x.amount, like: null, typed: true }] }, next, mine(was) === 'hand' || (mine(was) === null && twin(was.stock, i!.stock) && twin(was.now, i!.now)));
    } else if (x.do === 'gone' || x.do === 'undo') {
      let change: Record<string, unknown>; const last = next.changes.filter((c) => !c.off).at(-1);
      if (x.do === 'undo') { if (!last) continue; last.off = true; change = { do: 'undo', change: last.id }; }
      else { const [from, other] = x.from ? ['carbines', 'assault-rifles'] : ['assault-rifles', 'carbines']; if (gone(w).has(from!) || (x.into && gone(w).has(other!))) continue; next.changes.push({ id: '', from: from!, into: x.into ? other! : null }); change = x.into ? { do: 'merge', group: from, into: other } : { do: 'remove', group: from }; }
      for (const [n, y] of next.items.entries()) if (percentFor(w, w.items[n]!) !== percentFor(next, y)) { const before = { ...y.now }; set(y, percentFor(next, y)); if (!twin(before, y.now)) count('amounts moved'); }
      await save(x.do === 'undo' ? 'undone' : x.into ? 'merged' : 'removed', { kind: 'sorting-list', change }, next, false);
    } else {
      const to = [...points].filter(([, p]) => JSON.stringify(p) !== JSON.stringify(w)); if (!to.length) continue; const [tag, then] = to[x.point % to.length]!; const r = await rollBack(s.post, tag); expect(r.status, `${story.join(' | ')} restore ${tag} ${JSON.stringify(r.body)}`).toBe(201);
      points.set(`studio/${r.body.id}-before`, structuredClone(w)); points.set(`studio/${r.body.id}-after`, structuredClone(then)); w = structuredClone(then); story.push(`restored ${tag}`); count('restored');
    }
    await see();
  }
  await clean();
}

describe('percentages for subcategories in random orders, against a separate sum', () => {
  it('after every step, each number, mark and remembered percentage is what the separate sum gives', async () => {
    const written: [Step[]][] = [[[{ do: 'part', group: 0, percent: 150 }, { do: 'part', group: 1, percent: 120 }, { do: 'amount', at: 3, amount: 15 }, { do: 'gone', from: 1, into: true }, { do: 'part', group: 0, percent: 110 }, { do: 'undo' }, { do: 'whole', percent: 130 }, { do: 'gone', from: 0, into: false }, { do: 'part', group: 2, percent: 90 }, { do: 'undo' },
      { do: 'typed', at: 0, nominal: 11 }, { do: 'outside', at: 3, nominal: 9 }, { do: 'part', group: 0, percent: 200 }, { do: 'restore', point: 3 }]]]; const p = params(ORDERS);
    await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 8, maxLength: 8 }), play), { seed: p.seed, numRuns: written.length + p.numRuns!, endOnFailure: true, examples: written });
    if (process.env.PROPERTY_SEED || process.env.PROPERTY_RUNS) return;
    expect([...did.keys()]).toEqual(expect.arrayContaining(['part', 'whole', 'typed', 'outside', 'amount', 'merged', 'removed', 'undone', 'restored', 'amounts moved'])); // with the fixed seed: the orders really did all of this
  });
});
