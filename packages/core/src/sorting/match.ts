// How alike two items are, and the vanilla item closest to one. The distance is 0 for twins and about 1 for things that have nothing in common.
import { stemOf } from './families';
import { isLook, pieces } from './words';
import type { KindInput, Sureness } from './kind';
import type { Measure, Numbers, Traits } from './traits';

/** How much each measurement counts, for each sort of thing. What is not named counts a little. */
const GUN: Numbers = { damage: 4, rate: 2, length: 2, speed: 1, weight: 1, width: 1 };
const WORN: Numbers = { bullet: 4, melee: 2, cargo: 3, heat: 1, weight: 1, area: 0.5, durability: 0.5 };
const OTHER: Numbers = { damage: 4, capacity: 4, zoom: 4, energy: 3, water: 2, noise: 1, recoil: 1, sway: 1, cargo: 3, quantity: 1, weight: 1, area: 1, speed: 1 };
const PERCENT = new Set<Measure>(['bullet', 'melee', 'noise', 'recoil', 'sway']);
const apart = (m: Measure, a: number, b: number): number => (PERCENT.has(m) ? Math.min(1, Math.abs(a - b) / 50) : a === b ? 0 : a <= 0 || b <= 0 ? 1 : Math.min(1, Math.abs(Math.log(a / b)) / Math.log(3)));

export interface Likeness { distance: number; /** The measurements both have, from one and the same source. */ compared: { measure: Measure; mine: number; theirs: number; from: 'mods' | 'list' }[]; sameRounds: boolean | null;
  /** By the mods' own files: do they go in the same sort of place (a stock, a muzzle, the head)? Null when the files do not name a slot for both. */ samePlace: boolean | null }
const weightsFor = (t: Traits): Numbers => (t.gun ? GUN : t.numbers.list.heat !== undefined || t.numbers.list.bullet !== undefined ? WORN : OTHER);

/** Is it the same sort of place? "optic" and "optics", "stock" and "buttstock" are: one word is in the other, from four letters on. */
const samePlaces = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.includes(b) || b.includes(a)));
/** Null: the two have no measurement in common, so only their names can be compared. */
export function likeness(a: Pick<KindInput, 'traits'>, b: Pick<KindInput, 'traits'>): Likeness | null {
  const weights = weightsFor(a.traits); const compared: Likeness['compared'] = []; let sum = 0, of = 0;
  for (const m of Object.keys(weights) as Measure[]) {
    const from = a.traits.numbers.mods[m] !== undefined && b.traits.numbers.mods[m] !== undefined ? 'mods' as const : 'list' as const;
    const mine = a.traits.numbers[from][m], theirs = b.traits.numbers[from][m];
    if (mine === undefined || theirs === undefined) continue;
    compared.push({ measure: m, mine, theirs, from }); sum += weights[m]! * apart(m, mine, theirs); of += weights[m]!;
  }
  if (!compared.length) return null;
  const meet = (x: readonly string[], y: readonly string[]) => (x.length && y.length ? x.some((r) => y.includes(r)) : null);
  const byRound = meet(a.traits.rounds, b.traits.rounds), byBullet = meet(a.traits.bullets, b.traits.bullets); const sameRounds = byRound || byBullet || (byRound ?? byBullet); // a mod may have its own bullet for the same round
  let distance = sum / of;
  if (a.traits.automatic !== null && b.traits.automatic !== null && a.traits.automatic !== b.traits.automatic) distance += 0.15;
  if (sameRounds === false) distance += 0.2;
  const here = a.traits.places, there = b.traits.places; const samePlace = !here.size || !there.size ? null : [...here].some((p) => [...there].some((q) => samePlaces(p, q)));
  if (samePlace === false) distance += 0.2; // so Low at most
  if (compared.length < 3) distance += 0.1; // little to go by
  return { distance, compared, sameRounds, samePlace };
}

/** The words of a name that say what it is: without the mod's own mark in front, colours and numbers. */
export function nameWords(name: string, mark = ''): string[] {
  const rest = mark && name.toLowerCase().startsWith(mark.toLowerCase()) ? name.slice(mark.length) : name;
  const all = pieces(rest); const parts = all.filter((p, i) => i === 0 || !isLook(p));
  return parts.flat().filter((t) => !/^\d+$/.test(t));
}
/** 0 to 1: how much two names share. "ak103" and "akm" start alike, which counts a little; whole words in common count most. */
export function alikeNames(a: readonly string[], b: readonly string[]): number {
  if (!a.length || !b.length) return 0;
  const A = new Set(a.filter((w) => w.length > 2)), B = new Set(b.filter((w) => w.length > 2));
  const shared = [...A].filter((w) => B.has(w)).length; const all = new Set([...A, ...B]).size;
  let start = 0; const x = a.join(''), y = b.join(''); while (start < x.length && start < y.length && x[start] === y[start]) start++;
  return Math.min(1, (all ? shared / all : 0) * 0.8 + Math.min(start, 5) / 5 * 0.2);
}

export interface Candidate extends KindInput { group: string | null; tiers: readonly string[]; stock: number }
export interface Match { to: Candidate; likeness: Likeness | null; names: number; sure: Sureness;
  /** The next closest items, at most three, and how much of their tiers they share with this one on average (0 to 1). None: nothing else is about as close. */ next: { names: string[]; share: number } }

/** Where the same sort of building holds both, both are likelier to belong in the same tiers. */
const USAGES = 0.4;
const NAMES = 0.3;
const LOOKS = 0.15;
/** Nothing was measured on both: names, colours and places are all there is. */
const UNMEASURED = 0.45;
/** Are these mostly the same tiers? More than half of all the tiers named by either are named by both. */
export const mostlySame = (a: readonly string[], b: readonly string[]): boolean => shareOf(a, b) > 0.5;
/** 0: nothing in common, 1: the same. */
function shareOf(a: readonly string[], b: readonly string[]): number { const all = new Set([...a, ...b]).size; const A = new Set(a); return all ? new Set(b.filter((t) => A.has(t))).size / all : 0; }
const placesApart = (a: readonly string[] = [], b: readonly string[] = []): number => { const all = new Set([...a, ...b]).size; return all ? 1 - a.filter((u) => b.includes(u)).length / all : 0; };
const lookOf = (name: string): string => pieces(name).slice(1).filter((p) => isLook(p) && !/^\d+$/.test(p.join(''))).flat().join(' ');

/**
 * How sure the closest item's tiers are the right ones. High needs all of it: the mods' own files say that the two measure the same, and the next closest things are in the same tiers.
 * One thing measured the same with nothing alike in the names is no evidence: many things are two squares wide. That neither has room for anything is no measurement for High either: it is true
 * of every part of a gun. A silencer and a bayonet can weigh the same, so what goes somewhere else is Low at most.
 * That is the owner-agreed rule (docs/research/tiers-and-classification.md, section 11): what only a list on the internet measured is never more than medium. It deserves no more: on the
 * map's own items, with every colour of an item hidden, such a match is right about half the time (docs/records/milestone-2/goal-2.md).
 */
function sureOf(like: Likeness | null, names: number, share: number | null): Sureness {
  const alike = share !== null && share >= 0.6;
  if (!like) return names < 0.45 ? 'unknown' : alike ? 'medium' : 'low';
  if (like.compared.length < 2 && names < 0.2) return 'unknown';
  if (like.sameRounds === false) return like.distance <= 0.45 ? 'low' : 'unknown';
  if (like.distance <= 0.08 && like.compared.length >= 3) return alike && like.compared.filter((c) => c.from === 'mods' && c.mine !== 0).length >= 3 ? 'high' : share === null || share >= 0.2 ? 'medium' : 'low';
  return like.distance <= 0.16 && alike ? 'medium' : like.distance <= 0.3 ? 'low' : 'unknown';
}

/** The closest of `candidates`, which are the items of the same kind, or null when there is none. */
export function closest(i: KindInput, mark: string, candidates: readonly Candidate[]): Match | null {
  // a word that many of them have only says what kind they are ("Ammo", "Mag"), and they are all of that kind. The colours of one thing count as one thing
  const words = new Map(candidates.map((c) => [c, nameWords(c.name)])); const things = new Map(candidates.map((c) => [stemOf(c.name).toLowerCase(), words.get(c)!])); const often = new Map<string, number>();
  for (const w of things.values()) for (const x of new Set(w)) often.set(x, (often.get(x) ?? 0) + 1);
  const telling = (w: readonly string[]) => w.filter((x) => { const n = often.get(x) ?? 0; return n < 3 || n * 3 < things.size; });
  const mine = telling(nameWords(i.name, mark)); const shown = i.traits.shown ? telling(pieces(i.traits.shown).flat()) : []; const look = lookOf(i.name);
  const all = candidates.filter((c) => c.name.toLowerCase() !== i.name.toLowerCase()).map((c) => {
    const like = likeness(i, c);
    const names = Math.max(alikeNames(mine, telling(words.get(c)!)), shown.length && c.traits.shown ? alikeNames(shown, telling(pieces(c.traits.shown).flat())) : 0);
    const score = (like?.distance ?? UNMEASURED) - names * NAMES + placesApart(i.usages, c.usages) * USAGES - (look && look === lookOf(c.name) ? LOOKS : 0);
    return { c, like, names, score };
  }).sort((a, b) => (Math.abs(a.score - b.score) > 1e-9 ? a.score - b.score : b.c.stock - a.c.stock || (a.c.name < b.c.name ? -1 : 1)));
  const best = all[0]; if (!best) return null;
  // the colours of one thing are one thing: three of them do not agree with each other three times
  const seen = new Set([stemOf(best.c.name).toLowerCase()]); const near = all.slice(1).filter((x) => { const stem = stemOf(x.c.name).toLowerCase(); return x.score - best.score < 0.2 && !seen.has(stem) && !!seen.add(stem); }).slice(0, 3); const share = near.length ? near.reduce((n, x) => n + shareOf(best.c.tiers, x.c.tiers), 0) / near.length : 0;
  return { to: best.c, likeness: best.like, names: best.names, sure: sureOf(best.like, best.names, near.length ? share : null), next: { names: near.map((x) => x.c.name), share } };
}

/** What a mod writes in front of its names ("ABC_Vest"), when at least two in five of them have it. */
export function markOf(names: readonly string[]): string {
  const count = new Map<string, number>();
  for (const n of names) { const [first = []] = pieces(n); for (const m of new Set([first[0] ?? '', first.join('')])) if (m.length > 1) count.set(m, (count.get(m) ?? 0) + 1); }
  const has = (m: string) => names.filter((n) => n.toLowerCase().startsWith(m)).length;
  // the longest that nearly all of the names with the commonest one have: "ABC", not the "AB" that two others start with too
  const all = [...count.keys()].map((m) => ({ m, n: has(m) })); const most = Math.max(0, ...all.map((x) => x.n)); const best = all.filter((x) => x.n * 10 >= most * 9).sort((a, b) => b.m.length - a.m.length)[0];
  return names.length >= 5 && best && best.n * 5 >= names.length * 2 ? best.m : '';
}
