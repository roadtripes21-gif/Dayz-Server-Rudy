// What an item is: its category and subcategory. Every source is asked, each answer is a clue with a weight, and the clues are kept for "Why?".
// The category a mod's own loot file gives is one clue among them, because those are often wrong (vests filed under weapons).
import { findWord, pieces } from './words';
import type { StartGroup } from './start-list';
import type { Traits } from './traits';

export type Sureness = 'high' | 'medium' | 'low' | 'unknown';
export type ClueSource = 'mods' | 'list' | 'market' | 'name' | 'stats' | 'mod name' | 'file' | 'rule';
export interface Clue { from: ClueSource; group: string; weight: number; /** What was seen, in the source's own words. */ saw: string }
export interface Kind { group: string | null; sure: Sureness; clues: Clue[] }

interface Known { id: string; category: string; words: string[]; slots: Set<string> }
export type Vocabulary = readonly Known[];
const plain = (s: string): string => pieces(s).flat().filter((t) => !/^\d+$/.test(t) && t !== 'slot').join(' ');
const listOf = (s: string | undefined): string[] => (s ? s.split(',').map((w) => w.trim()).filter(Boolean) : []);
export const vocabularyOf = (groups: readonly StartGroup[]): Vocabulary => groups.map((g) => ({ id: g.id, category: g.category, words: listOf(g.words), slots: new Set(listOf(g.slots).map(plain)) }));

interface Said { group: string; word: string; /** Nothing else in the name says something different about as strongly. */ clear: boolean }
/**
 * The groups a name speaks of, the likeliest first. The first part of a name says what a thing is ("Pouch_Mag_AVS" is a pouch), and in one part the last word does ("HuntingBag" is a
 * bag). A word inside a longer one that was found is not counted ("sniper rifle" says nothing about "rifles").
 */
function said(name: string, v: Vocabulary, only?: (g: Known) => boolean): (Said & { score: number })[] {
  const parts = pieces(name); const letters = parts.map((p) => p.filter((t) => !/^\d+$/.test(t)).join('')).join(''); // a quick look first: most words are nowhere in the name
  const all = v.filter((g) => !only || only(g)).flatMap((g) => g.words.flatMap((word) => { const at = word.split(' ').every((w) => letters.includes(w)) ? findWord(parts, word) : null; return at ? [{ group: g.id, word, at }] : []; }));
  const inside = (a: (typeof all)[number], b: (typeof all)[number]) => b.group !== a.group && b.word.length > a.word.length && b.at.from <= a.at.from && b.at.to >= a.at.to;
  const best = new Map<string, Said & { score: number }>();
  for (const x of all) {
    if (all.some((y) => inside(x, y))) continue;
    const score = 1000 - x.at.part * 100 + x.at.piece * 5 + x.word.length / 10 + (x.word === 'ghillie' ? 300 : 0); // whatever part of a ghillie suit it is, it is ghillie
    if (score > (best.get(x.group)?.score ?? 0)) best.set(x.group, { group: x.group, word: x.word, clear: true, score });
  }
  const out = [...best.values()].sort((a, b) => b.score - a.score);
  if (out[1] && out[0]!.score - out[1].score < 20) out[0]!.clear = false;
  return out;
}
export const fromWords = (name: string, v: Vocabulary, only?: (g: Known) => boolean): Said | null => said(name, v, only)[0] ?? null;

export interface KindInput {
  name: string; traits: Traits; /** The names of the owner's Market files that hold it. */ market: readonly string[];
  /** The category in its loot file, when the map defines it. */ category: string | null;
  /** The mod's folder and file name: what a mod calls itself says a little about its items. */ mod: string | null;
  /** The kinds of building it is found in, from its loot file. */ usages?: readonly string[];
  /** What at least three in five items of its mod are. It decides where a name can mean two things ("hood"). */ mostly?: string;
  /** Only groups of this category: vanilla items are where the map's own files put them. */ within?: string | null;
}

export function kindOf(i: KindInput, v: Vocabulary, gunGroup: (i: KindInput) => Clue | null = () => null): Kind {
  const only = i.within === undefined || i.within === null ? undefined : (g: Known) => g.category === i.within;
  const clues: Clue[] = []; const t = i.traits;
  const add = (from: ClueSource, group: string | null | undefined, weight: number, saw: string) => { if (group && !clues.some((c) => c.from === from && c.group === group && c.saw === saw)) clues.push({ from, group, weight, saw }); };
  for (const slot of t.slots) { const s = plain(slot); const g = v.find((x) => x.slots.has(s) && (!only || only(x))); if (g) add('mods', g.id, 3, slot); }
  for (const p of t.parents.slice(0, 6)) { const w = fromWords(p, v, only); if (w) { add('mods', w.group, w.clear ? 2 : 1, p); break; } }
  for (const [k, call] of t.calls.entries()) { const w = fromWords(call, v, only); if (w) add('list', w.group, k === 0 ? 2 : 1.25, call); }
  for (const m of i.market) { const all = said(m, v, only); for (const w of all) add('market', w.group, 3 / all.length, m); } // "Explosives_And_Grenades" could be either
  const [own, second] = said(i.name, v, only); if (own) add('name', own.group, own.clear ? 2.5 : 1.5, own.word);
  if (own && !own.clear && second) add('name', second.group, 1.25, second.word);
  if (t.shown) { const w = fromWords(t.shown, v, only); if (w) add('list', w.group, w.clear ? 1.5 : 1, t.shown); }
  if (i.mod && !clues.length) { const w = fromWords(i.mod, v, only); if (w) add('mod name', w.group, 1, i.mod); }
  if (i.mostly && (!clues.length || clues.some((c) => c.group === i.mostly)) && (!only || only(v.find((x) => x.id === i.mostly)!))) add('mod name', i.mostly, 1, 'most of its mod');
  const gun = gunGroup(i); if (gun && (!only || only(v.find((x) => x.id === gun.group)!))) clues.push(gun);

  const sum = new Map<string, number>(); for (const c of clues) sum.set(c.group, (sum.get(c.group) ?? 0) + c.weight);
  if (i.category !== null) for (const g of v) if (g.category === i.category && sum.has(g.id)) sum.set(g.id, sum.get(g.id)! + 0.75);
  const order = [...sum].sort((a, b) => b[1] - a[1]); const [best, next] = order;
  if (!best) return { group: null, sure: 'unknown', clues };
  const lead = best[1] - (next?.[1] ?? 0); const sources = new Set(clues.filter((c) => c.group === best[0]).map((c) => c.from)).size;
  const sure: Sureness = lead < 0.5 ? 'low' : (sources >= 2 && lead >= 1.5) || best[1] >= 5 ? 'high' : best[1] >= 2.25 && lead >= 1 ? 'medium' : 'low';
  return { group: best[0], sure, clues };
}
