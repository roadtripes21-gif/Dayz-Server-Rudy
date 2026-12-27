// What an item is: its category and subcategory. Every source is asked, each answer is a clue with a weight, and the clues are kept for "Why?".
// The category a mod's own loot file gives is one clue among them, because those are often wrong (vests filed under weapons).
import { findWord, isColour, isLook, pieces, saysMore } from './words';
import { GUN_KINDS, WITH_GUNS, type StartGroup } from './start-list';
import type { Traits } from './traits';

export type Sureness = 'high' | 'medium' | 'low' | 'unknown';
export type ClueSource = 'mods' | 'list' | 'market' | 'name' | 'stats' | 'mod name';
export interface Clue { from: ClueSource; /** Null: it only says which category. */ group: string | null; weight: number; /** What was seen, in the source's own words. */ saw: string; /** Whose word it is in the end. Two clues with the same one are not two sources: what a list measured and what it calls an item, or an item's name and its mod's other names. */ basis: 'mods' | 'list' | 'market' | 'name' }
export interface Kind { group: string | null; /** Only when no group is known, but its category is. */ category?: string; sure: Sureness; clues: Clue[] }

interface Known { id: string; category: string; words: { word: string; ends: boolean; /** Its words apart: "plate carrier" is two. */ parts: string[] }[]; slots: Set<string> }
export type Vocabulary = readonly Known[];
const plain = (s: string): string => pieces(s).flat().filter((t) => !/^\d+$/.test(t) && t !== 'slot').join(' ');
const listOf = (s: string | undefined): string[] => (s ? s.split(',').map((w) => w.trim()).filter(Boolean) : []);
export const vocabularyOf = (groups: readonly StartGroup[]): Vocabulary => groups.map((g) => ({ id: g.id, category: g.category, words: listOf(g.words).map((w) => (w.startsWith('-') ? { word: w.slice(1), ends: true } : { word: w, ends: false })).map((w) => ({ ...w, parts: w.word.split(' ') })), slots: new Set(listOf(g.slots).map(plain)) }));

/** A word that is also a colour ("orange") says what a thing is only where it is a whole part of the name and something follows it, or where it is all there is. */
const asThing = (parts: readonly string[][], word: string): boolean => parts.some((p, k) => (p.join('') === word || p.join('') === `${word}s`) && (parts.length === 1 || k < parts.length - 1));

interface Said { group: string; word: string; /** Nothing else in the name says something different about as strongly, and it is not only a word in front of another ("HoneyBadger"). */ clear: boolean }
/**
 * The groups a name speaks of, the likeliest first. The first part of a name says what a thing is ("Pouch_Mag_AVS" is a pouch), and in one part the last word does ("HuntingBag" is a
 * bag). A word inside a longer one that was found is not counted ("sniper rifle" says nothing about "rifles"). A word in front of another only tells what sort of that other thing it
 * is ("HoneyBadger" is no honey), so it counts less than a word in the next part. A name in small letters is one part: there an underscore only parts words ("grenade_case" is a case).
 */
function said(name: string, v: Vocabulary, only?: (g: Known) => boolean): (Said & { score: number })[] {
  if (only) return hear(name, v, only);
  let known = heard.get(v); if (!known) heard.set(v, known = new Map()); let r = known.get(name); if (!r) known.set(name, r = hear(name, v)); return r;
}
/** Every name is asked for several times: for its family, its kind, and as a parent of others. */
const heard = new WeakMap<Vocabulary, Map<string, (Said & { score: number })[]>>();
function hear(name: string, v: Vocabulary, only?: (g: Known) => boolean): (Said & { score: number })[] {
  const raw = pieces(name); const parts = /[A-Z]/.test(name) ? raw : [raw.filter((p, k) => k === 0 || !isLook(p)).flat()]; const letters = parts.map((p) => p.filter((t) => !/^\d+$/.test(t)).join('')).join(''); // a quick look first: most words are nowhere in the name
  const all = v.filter((g) => !only || only(g)).flatMap((g) => g.words.flatMap(({ word, ends, parts: wanted }) => { const at = wanted.every((w) => letters.includes(w)) && (!isColour(word) || asThing(raw, word)) ? findWord(parts, word, ends) : null; return at ? [{ group: g.id, word, at }] : []; }));
  const inside = (a: (typeof all)[number], b: (typeof all)[number]) => b.group !== a.group && b.word.length > a.word.length && b.at.from <= a.at.from && b.at.to >= a.at.to;
  const best = new Map<string, Said & { score: number }>();
  for (const x of all) {
    if (all.some((y) => inside(x, y))) continue;
    const inFront = x.word !== 'ghillie' && parts[x.at.part]!.slice(x.at.piece + 1).some((t) => !saysMore(t));
    const score = 1000 - (inFront ? 150 : 0) - x.at.part * 100 + x.at.piece * 5 + x.word.length / 10 + (x.word === 'ghillie' ? 300 : 0); // whatever part of a ghillie suit it is, it is ghillie
    if (score > (best.get(x.group)?.score ?? 0)) best.set(x.group, { group: x.group, word: x.word, clear: !inFront, score });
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
  const t = i.traits; const within = i.within ?? null;
  // a rifle made from "..._ExternalMagazine_Base" is no magazine, and one that is called after an animal, food or a tool is still a gun: only the category that has the guns is open to it (F-522)
  const arms = t.gun && within === null ? new Set(v.filter((g) => GUN_KINDS.has(g.id)).map((g) => g.category)) : null;
  const only = within === null && !t.gun ? undefined : (g: Known) => (within === null || g.category === within) && !(t.gun && WITH_GUNS.has(g.id)) && (!arms?.size || arms.has(g.category));
  const clues: Clue[] = [];
  const add = (from: Exclude<ClueSource, 'stats'>, group: string | null | undefined, weight: number, saw: string) => { if (group && !clues.some((c) => c.from === from && c.group === group && c.saw === saw)) clues.push({ from, group, weight, saw, basis: from === 'mod name' ? 'name' : from }); };
  // the first slot is the one it is made for ("Radio Slot, Chemlight Slot"). Seven slots for a magazine say once that it is a magazine: the game's ammunition has them all from its base class
  for (const [k, slot] of t.slots.entries()) { const s = plain(slot.name); const g = v.find((x) => x.slots.has(s) && (!only || only(x))); if (g && !clues.some((c) => c.from === slot.from && c.group === g.id)) add(slot.from, g.id, k > 0 && t.slots[k - 1]!.from === slot.from ? 1.5 : 3, slot.name); }
  for (const p of t.parents.slice(0, 6)) { const w = fromWords(p.name, v, only); if (w) { add(p.from, w.group, w.clear ? 2 : 1, p.name); break; } }
  // a heading over several things ("Food And Drink") does not say which of them this is
  const calledIn = (call: string | null) => (call === null || / and | & /i.test(call) ? null : fromWords(call, v, only));
  add('list', calledIn(t.calls)?.group, 2, t.calls!);
  for (const m of i.market) { const all = said(m, v, only); for (const w of all) add('market', w.group, 3 / all.length, m); } // "Explosives_And_Grenades" could be either
  const [own, second] = said(i.name, v, only); const tie = !!second && own!.score === second.score; // one word for two things: "hood"
  if (own) add('name', own.group, own.clear ? 2.5 : tie ? 1.25 : 1.5, own.word);
  if (own && !own.clear && second) add('name', second.group, 1.25, second.word);
  if (t.shown) { const w = fromWords(t.shown, v, only); if (w) add('list', w.group, w.clear ? 1.5 : 1, t.shown); }
  if (i.mod && !clues.length) { const w = fromWords(i.mod, v, only); if (w) add('mod name', w.group, 1, i.mod); }
  if (i.mostly && (!clues.length || clues.some((c) => c.group === i.mostly)) && (!only || only(v.find((x) => x.id === i.mostly)!))) add('mod name', i.mostly, 1, 'most of its mod');
  const gun = gunGroup(i); if (gun && (!only || only(v.find((x) => x.id === gun.group)!))) clues.push(gun);
  // a broad heading holds things of many kinds (a broom is under "Vehicle Parts"): it can only support what something else says already
  const broad = calledIn(t.heading)?.group; if (broad && clues.some((c) => c.group === broad)) add('list', broad, 1.25, t.heading!);

  const sum = new Map<string, number>(); for (const c of clues) if (c.group !== null) sum.set(c.group, (sum.get(c.group) ?? 0) + c.weight);
  if (i.category !== null) for (const g of v) if (g.category === i.category && sum.has(g.id)) sum.set(g.id, sum.get(g.id)! + 0.75);
  const order = [...sum].sort((a, b) => b[1] - a[1]); const [best, next] = order;
  if (!best) {
    // no subcategory, but the heading it stands under can still name one of the map's categories ("Food And Drink")
    const names = [...new Set(v.filter((g) => !only || only(g)).map((g) => g.category))]; const named = (h: string | null) => { const words = h === null || /other/i.test(h) ? [] : pieces(h).flat(); return names.find((c) => words.includes(c) || words.includes(c.replace(/s$/, ''))); };
    const heading = [t.calls, t.heading].find(named); const category = named(heading ?? null);
    return category ? { group: null, category, sure: 'low', clues: [{ from: 'list', group: null, weight: 1, saw: heading!, basis: 'list' }] } : { group: null, sure: 'unknown', clues };
  }
  const lead = best[1] - (next?.[1] ?? 0); if (tie && lead < 1e-9) return { group: null, sure: 'unknown', clues }; // nothing says which of the two it is
  // the owner-agreed rule (docs/research/tiers-and-classification.md, section 3): high needs two sources that do not lean on each other, or the mods' own files. Those prove it by the slot
  // it goes in; a word in the name of what it is made from does not, because many things are made from one general class
  const basis = new Set(clues.filter((c) => c.group === best[0]).map((c) => c.basis)); const proven = basis.size >= 2 || clues.some((c) => c.group === best[0] && c.from === 'mods' && c.weight >= 3);
  const sure: Sureness = lead < 0.5 ? 'low' : proven && lead >= 1.5 ? 'high' : best[1] >= 2.25 && lead >= 1 ? 'medium' : 'low';
  return { group: best[0], sure, clues };
}
