// The owner's table of tiers by ammunition: which ammunition a gun, a magazine or a box is for, and a draft of the table. Which rounds there are and which go together is read from the items
// themselves (D-016): two rounds one gun takes are one ammunition. The draft follows the map's own guns; where the map has none, those for the nearest ammunition in damage and speed.
import type { ItemFact } from '../facts';
import type { ItemList } from '../item-list';
import { GUN_KINDS } from './guns';
import type { AmmoLine } from './list';
import type { Traits } from './traits';

/** `rest`: magazines and ammunition. */
export type AmmoPart = 'guns' | 'rest';
export interface AmmoItem {
  name: string; /** Null: the map's own. */ mod: string | null; /** What it is (start-list.ts); null: not known. */ kind: string | null; traits: Traits;
  /** The tiers its entry has now, as far as they are places on the map. */ tiers: readonly string[]; /** It has stock and an entry Studio changes. */ spawns: boolean; /** Its mod says itself where it goes, in older numbers, so it does not need the table. */ told: boolean;
}
export interface AmmoRow {
  /** One of its rounds: that is how a line is known. Where the owner saved one, the round it is saved with. */ ammo: string; name: string;
  mods: ({ mod: string } & Record<AmmoPart, number>)[]; /** The tiers every one of these items has now; null: not all the same. */ today: string[] | null;
  /** How many of the map's own the draft follows. */ own: Record<AmmoPart, number>; /** The map has none for it: the ammunition the draft follows instead; null: there is nothing to compare. */ near: string | null;
  draft: Record<AmmoPart, string[]>; /** The owner's line; null: none yet. */ saved: Record<AmmoPart, string[]> | null;
}
/** `unused`: the names of the owner's lines for ammunition none of the items is for now: a mod that is gone, for one. */
export interface AmmoTable { rows: AmmoRow[]; unused: string[] }
export interface Ammunition {
  table(): AmmoTable; /** The ammunition an item is for; null: it is no gun, magazine or round, or it is not known. */ of(i: { name: string; kind: string | null; traits: Traits }): string | null;
  /** The owner's line for an item, where some tier is lit on it. */ lineFor(i: { name: string; kind: string | null; traits: Traits }): { ammo: string; name: string; part: AmmoPart; tiers: string[]; /** It is a gun by what it does, not only by what Studio thinks it is. */ sure: boolean } | null;
}

/** With more places than this on a map not every set of them is tried, only those its own items have. */
const EVERY_SET = 12;
/** A draft names no fewer tiers than this, so that a gun is not in one place only. */
const FEWEST = 2;

export function partOf(i: { kind: string | null; traits: Traits }): AmmoPart | null {
  if (i.traits.gun && i.kind !== 'melee') return 'guns';
  return i.kind === 'magazines' || i.kind === 'ammunition' ? 'rest' : i.kind !== null && GUN_KINDS.has(i.kind) ? 'guns' : null;
}

export function ammunitionOf(items: readonly AmmoItem[], lines: readonly AmmoLine[], zones: readonly string[], factsOf: (name: string) => readonly ItemFact[], published: ItemList | null): Ammunition {
  const low = (s: string) => s.toLowerCase(); const facts = (name: string) => factsOf(name)[0] ?? null; const isRound = (f: ItemFact) => f.parentChain.some((p) => low(p) === 'ammunition_base');
  // a gun also names what loads several rounds at once, and rounds of mods that are not there
  const known = new Map<string, boolean>(); const real = (r: string) => { let k = known.get(r); if (k === undefined) { const f = facts(r); known.set(r, k = f ? isRound(f) : !!published?.find(r)); } return k; };
  const root = new Map<string, string>(); const find = (r: string): string => { const up = root.get(r); if (up === undefined || up === r) return r; const top = find(up); root.set(r, top); return top; };
  // two lines the owner saved stay two, also when a new gun takes the rounds of both: else one of them would be gone without a word
  const saved = new Map(lines.map((l) => [l.ammo, l]));
  const put = (rounds: readonly string[]) => { for (const r of rounds) { if (!root.has(r)) root.set(r, r); const a = find(rounds[0]!), b = find(r); if (a === b || (saved.has(a) && saved.has(b))) continue; root.set(b, a); const l = saved.get(b); if (l) saved.set(a, l); } };
  const roundsOf = new Map<AmmoItem, string[]>(); for (const i of items) { const r = i.traits.rounds.filter(real); roundsOf.set(i, r); if (r.length && partOf(i) === 'guns') put(r); }
  // a round is ammunition itself, and a magazine that names only its bullet is for the round with that bullet
  const loose = items.filter((i) => i.kind === 'ammunition' && real(low(i.name))); for (const i of loose) put([low(i.name)]);
  const byBullet = new Map<string, string>(); for (const r of root.keys()) for (const b of [facts(r)?.ammo ?? []].flat()) if (!byBullet.has(low(b))) byBullet.set(low(b), r);
  const ammoOf = (name: string, traits: Traits, rounds = traits.rounds.filter(real)): string | null => {
    const at = rounds.find((r) => root.has(r)) ?? (root.has(low(name)) ? low(name) : undefined) ?? traits.bullets.map((b) => byBullet.get(b)).find((r) => r !== undefined); return at === undefined ? null : find(at);
  };

  const order = (t: ReadonlySet<string>) => zones.filter((z) => t.has(z));
  const members = new Map<string, string[]>(); for (const r of root.keys()) { const at = find(r); members.set(at, [...(members.get(at) ?? []), r]); }
  for (const l of members.values()) l.sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
  const names = new Map<string, string>(); const nameOf = (at: string): string => { let n = names.get(at); if (n === undefined) names.set(at, n = nameFor(members.get(at)!, published)); return n; };
  const lineFor: Ammunition['lineFor'] = (i) => {
    const part = saved.size ? partOf(i) : null; const at = part ? ammoOf(i.name, i.traits) : null; const l = at ? saved.get(at) : undefined; if (!part || !at || !l) return null;
    const tiers = order(new Set(l[part])); return tiers.length ? { ammo: at, name: nameOf(at), part, tiers, sure: i.traits.gun } : null;
  };
  return { lineFor, table, of: (i) => (partOf(i) ? ammoOf(i.name, i.traits) : null) };

  function table(): AmmoTable {
    type Of = Record<AmmoPart, AmmoItem[]>; const own = new Map<string, Of>(), mods = new Map<string, Of>(); const none = (): Of => ({ guns: [], rest: [] });
    for (const i of items) {
      const part = partOf(i); const at = part && i.spawns ? ammoOf(i.name, i.traits, roundsOf.get(i)) : null; if (!at || (i.mod === null ? !i.tiers.length : i.told)) continue;
      const into = i.mod === null ? own : mods; const of = into.get(at) ?? none(); into.set(at, of); of[part!].push(i);
    }

    /** The set of tiers, two or more, that is most like those of all of these, item by item; of two as good the widest. */
    const tried: string[][] = zones.length <= EVERY_SET ? Array.from({ length: 2 ** zones.length - 1 }, (_, k) => zones.filter((_z, j) => (k + 1) & (1 << j))).filter((set) => set.length >= Math.min(FEWEST, zones.length)) : [];
    const fit = (of: readonly AmmoItem[]): string[] | null => {
      if (!of.length) return null; const all = of.map((i) => i.tiers); const sets = tried.length ? tried : [...new Map(all.map((t) => [order(new Set(t)).join('\0'), order(new Set(t))])).values()];
      const scored = sets.map((set) => ({ set, fits: all.reduce((n, t) => { const both = set.filter((z) => t.includes(z)).length; return n + both / (set.length + t.length - both); }, 0) / all.length }));
      return scored.reduce((a, b) => (b.fits > a.fits + 1e-9 || (b.fits > a.fits - 1e-9 && b.set.length > a.set.length) ? b : a)).set;
    };
    const drafts = new Map([...own].map(([at, o]) => { const guns = fit(o.guns), rest = fit(o.rest); return [at, { guns: guns ?? rest!, rest: rest ?? guns! }] as const; }));
    const powers = new Map<string, Power>(); for (const at of members.keys()) { const p = powerOf(members.get(at)!, facts, published); if (p) powers.set(at, p); }
    const nearest = (at: string): string | null => { const mine = powers.get(at); if (!mine) return null; return [...own.keys()].map((k) => ({ k, d: apart(mine, powers.get(k)) })).filter((x) => x.d !== null).sort((a, b) => a.d! - b.d!)[0]?.k ?? null; };

    const rows: AmmoRow[] = [...mods].filter(([, of]) => of.guns.length > 0 || of.rest.some((i) => i.kind === 'magazines')).map(([at, of]) => { // rounds that nothing takes need no line: what they are for is not known
      const mineOf = (k: string) => { const l = saved.get(k); return l ? { guns: order(new Set(l.guns)), rest: order(new Set(l.rest)) } : null; }; const near = own.has(at) ? null : nearest(at); const all = [...of.guns, ...of.rest]; const same = all.every((i) => i.tiers.length === all[0]!.tiers.length && i.tiers.every((t) => all[0]!.tiers.includes(t)));
      const by = new Map<string, { mod: string } & Record<AmmoPart, number>>(); for (const part of ['guns', 'rest'] as const) for (const i of of[part]) { const m = by.get(i.mod!) ?? { mod: i.mod!, guns: 0, rest: 0 }; m[part]++; by.set(i.mod!, m); }
      return { ammo: saved.get(at)?.ammo ?? members.get(at)![0]!, name: nameOf(at), mods: [...by.values()].sort((a, b) => b.guns + b.rest - a.guns - a.rest), today: same ? [...all[0]!.tiers] : null, own: { guns: own.get(at)?.guns.length ?? 0, rest: own.get(at)?.rest.length ?? 0 },
        near: near && nameOf(near), draft: drafts.get(near ?? at) ?? { guns: [], rest: [] }, saved: mineOf(at) };
    }).sort((a, b) => sum(b) - sum(a) || (a.name < b.name ? -1 : 1));
    const shown = new Set(rows.map((r) => r.ammo)); return { rows, unused: lines.filter((l) => !shown.has(l.ammo)).map((l) => (root.has(l.ammo) ? nameOf(find(l.ammo)) : nameFor([l.ammo], published))) };
  }
}
const sum = (r: AmmoRow) => r.mods.reduce((n, m) => n + m.guns + m.rest, 0);

/** What players call it: the words the names of its rounds start with, or else the name of the first of them, and its class name where no name is known. */
function nameFor(rounds: readonly string[], published: ItemList | null): string {
  const names = rounds.flatMap((r) => { const l = published?.find(r); return l ? [l.name.split(/\s+/)] : []; }); if (!names.length) return rounds[0]!;
  let n = 0; while (names[0]![n] !== undefined && names.every((w) => w[n] === names[0]![n])) n++;
  const words = names[0]!.slice(0, n || undefined); return (words.length > 1 && /^(rounds?|ammo)$/i.test(words.at(-1)!) ? words.slice(0, -1) : words).join(' ');
}

interface Power { mods: [damage: number, speed: number] | null; list: [damage: number, speed: number] | null }
/** Its strongest round. The mods' own files say it of the bullet a round fires. The published list measures in its own way, so the two are never compared with one another. */
function powerOf(rounds: readonly string[], facts: (name: string) => ItemFact | null, published: ItemList | null): Power | null {
  const pair = (d: unknown, s: unknown): [number, number][] => (Number(d) > 0 && Number(s) > 0 ? [[Number(d), Number(s)]] : []); const top = (l: [number, number][]) => l.sort((a, b) => b[0] - a[0])[0] ?? null;
  const mods = top(rounds.flatMap((r) => { const f = facts(r); const b = f && [f.ammo ?? []].flat()[0]; const d = b ? facts(b)?.damage : undefined; return pair(d?.['DamageApplied.Health.damage'] ?? d?.hit, d?.initSpeed ?? d?.typicalSpeed); }));
  const list = top(rounds.flatMap((r) => { const l = published?.find(r)?.facts; return pair(l?.['Damage (Health)'], l?.['Muzzle Speed (m/s)'] ?? l?.['Speed (m/s)']); })); return mods || list ? { mods, list } : null;
}
const apart = (a: Power, b: Power | undefined): number | null => { const x = a.mods && b?.mods ? [a.mods, b.mods] : a.list && b?.list ? [a.list, b.list] : null; return x && Math.abs(Math.log(x[0]![0] / x[1]![0])) + Math.abs(Math.log(x[0]![1] / x[1]![1])); };
