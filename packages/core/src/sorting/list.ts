// The owner's list of subcategories: it starts as start-list.ts and is what his own changes made of it. Every change can be undone, also one from long ago.
import { START_LIST } from './start-list';
import { pieces, standsIn } from './words';

export interface Group { id: string; category: string; name: string; /** Words in an item's name that put it here: the owner's rule. */ rule: string[]; /** The owner's line "When nothing else fits, use these tiers"; empty: he gave none. */ tiers: string[]; /** Added by the owner. */ own: boolean }
/** A line of the owner's table of tiers by ammunition. `ammo`: one of its rounds, in small letters; `name`: what it was called on the screen. No tier: the line is not used. `rest`: magazines and ammunition. */
export interface AmmoLine extends AmmoTiers { ammo: string; name: string }
export interface AmmoTiers { guns: string[]; rest: string[] }
/** A line in words, for Proposals and History. */
export const ammoText = (l: AmmoTiers): string => `guns ${l.guns.join(', ') || 'none'}; magazines and ammunition ${l.rest.join(', ') || 'none'}`;
/** One change. `id` is its own number, so that it can be undone. */
export type ListChange = { id: string } & (
  | { do: 'add'; group: string; category: string; name: string; rule?: string[] }
  | { do: 'rename'; group: string; name: string; was: string }
  | { do: 'rule'; group: string; rule: string[]; was: string[] }
  | { do: 'tiers'; group: string; tiers: string[]; was: string[] }
  | { do: 'merge'; group: string; into: string }
  | { do: 'remove'; group: string }
  /** The lines of the table that were new or changed. `was`: null for a new one. */ | { do: 'ammo'; lines: (AmmoLine & { was: AmmoTiers | null })[] }
  | { do: 'undo'; change: string });

export interface SortList {
  groups: Group[];
  /** Where a subcategory is now: itself, the one it was merged into, or null when it was removed. */
  now(id: string | null): string | null;
  /** Is it, or was it ever, a subcategory? Not when its "add" was undone: then it never was one. */
  knows(id: string): boolean;
  /** The changes that count: not undone, and not an undo. */
  counts: ReadonlySet<string>;
  /** The owner's table of tiers by ammunition: of each line what he saved last; empty: none. */ ammo: readonly AmmoLine[];
}

const texts = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
/** Is this one of the changes above, apart from its `id`? A saved one that is not is damage, and never guessed at. */
export function isListChange(v: any): boolean {
  const has = (...keys: string[]) => keys.every((k) => typeof v[k] === 'string' && v[k] !== '');
  if (!v || typeof v !== 'object') return false;
  switch (v.do) {
    case 'add': return has('group', 'category', 'name') && (v.rule === undefined || texts(v.rule));
    case 'rename': return has('group', 'name', 'was');
    case 'rule': return has('group') && texts(v.rule) && texts(v.was);
    case 'tiers': return has('group') && texts(v.tiers) && texts(v.was);
    case 'merge': return has('group', 'into');
    case 'remove': return has('group');
    case 'ammo': return Array.isArray(v.lines) && v.lines.every((l: any) => !!l && typeof l === 'object' && [l.ammo, l.name].every((x) => typeof x === 'string' && x !== '') && [l, ...(l.was === null ? [] : [l.was])].every((x) => !!x && texts(x.guns) && texts(x.rest)));
    case 'undo': return has('change');
    default: return false;
  }
}

/** What was undone, each with the undo that did it. An undo can be undone too, so they are looked at from the last one back. */
export function undoneBy(changes: readonly ListChange[]): Map<string, string> {
  const by = new Map<string, string>(); for (const c of [...changes].reverse()) if (c.do === 'undo' && !by.has(c.id)) by.set(c.change, c.id);
  return by;
}
/** Which changes still count. */
export function inForce(changes: readonly ListChange[]): Set<string> { const undone = undoneBy(changes); return new Set(changes.filter((c) => c.do !== 'undo' && !undone.has(c.id)).map((c) => c.id)); }

/** `categories`: the ones the map's limits file defines. A group of any other category is not there (D-016). */
export function listNow(changes: readonly ListChange[], categories: ReadonlySet<string>): SortList {
  const counts = inForce(changes); const groups = new Map<string, Group>(); const gone = new Map<string, string | null>(); const ammo = new Map<string, AmmoLine>();
  for (const g of START_LIST) if (categories.has(g.category)) groups.set(g.id, { id: g.id, category: g.category, name: g.name, rule: [], tiers: [], own: false });
  for (const c of changes) {
    if (!counts.has(c.id)) continue;
    if (c.do === 'add') { if (categories.has(c.category)) groups.set(c.group, { id: c.group, category: c.category, name: c.name, rule: c.rule ?? [], tiers: [], own: true }); continue; }
    if (c.do === 'undo') continue; if (c.do === 'ammo') { for (const l of c.lines) ammo.set(l.ammo, l); continue; }
    const g = groups.get(c.group); if (!g) continue; // its "add" was undone: what was done to it since has nothing to be about
    if (c.do === 'rename') g.name = c.name;
    else if (c.do === 'rule') g.rule = c.rule;
    else if (c.do === 'tiers') g.tiers = c.tiers;
    else if (c.do === 'remove') { groups.delete(c.group); gone.set(c.group, null); }
    else { const into = groups.get(c.into); if (!into || into === g) continue; into.rule = [...new Set([...into.rule, ...g.rule])]; groups.delete(c.group); gone.set(c.group, c.into); }
  }
  const now = (id: string | null): string | null => { for (let at = id, n = 0; at !== null && n < 1000; n++) { if (groups.has(at)) return at; at = gone.get(at) ?? null; } return null; };
  return { groups: [...groups.values()], now, knows: (id) => groups.has(id) || gone.has(id), counts, ammo: [...ammo.values()] };
}

export const NAME_MAX = 40;
/** What is wrong with a new name for a subcategory, in words, or null. */
export function nameProblem(list: SortList, category: string, name: string, except?: string): string | null {
  const n = name.trim();
  if (!n) return 'Give the subcategory a name.';
  if (n.length > NAME_MAX) return `A name can have at most ${NAME_MAX} characters.`;
  if (/[\u0000-\u001f\u007f]/.test(n)) return 'The name has a character in it that cannot be shown.';
  const twin = list.groups.find((g) => g.category === category && g.id !== except && g.name.toLowerCase() === n.toLowerCase());
  return twin ? `There is already a subcategory called "${twin.name}" in ${category}.` : null;
}
/** The owner's words, tidied: no spaces, nothing shorter than two characters, each once. */
export const ruleWords = (words: readonly string[]): string[] => { const seen = new Set<string>(); return words.map((w) => w.trim()).filter((w) => w.length > 1 && !seen.has(w.toLowerCase()) && !!seen.add(w.toLowerCase())); };
/** The subcategory the owner's own words put an item in, if any. A word counts where it is a word of its own in the name (`standsIn`), and the longest one wins. `mark`: what its mod writes in front of its names. */
export function ruleFor(list: SortList, name: string, mark = ''): { group: Group; word: string } | null {
  let best: { group: Group; word: string } | null = null; let parts: string[][] | null = null;
  for (const group of list.groups) for (const word of group.rule) if (word.length > (best?.word.length ?? 0) && standsIn(parts ??= pieces(name), word, mark)) best = { group, word };
  return best;
}
/** An item's name, and what its mod writes in front of its names (markOf). */
export interface Named { name: string; mark: string }
/** Words that would bring these items together and take none of `others` along, by the same reading as the rule itself (`standsIn`): what a rule could say. None when no words do that for all of them. */
export function wordsFor(items: readonly Named[], others: readonly Named[], parts: (name: string) => readonly string[]): string[] {
  const read = (x: Named) => { const p = pieces(x.name); return { p, all: p.flat().join(''), mark: x.mark }; }; type Read = ReturnType<typeof read>;
  const has = (x: Read, word: string, plain: string) => x.all.includes(plain) && standsIn(x.p, word, x.mark); const mine = items.map(read); const rest = others.map(read);
  const words = new Map<string, string>(); for (const i of items) for (const w of ruleWords(parts(i.name))) if (w.length > 2 && !words.has(w.toLowerCase())) words.set(w.toLowerCase(), w);
  const use = [...words.values()].map((word) => { const plain = pieces(word).flat().join(''); return { word, plain, at: mine.flatMap((x, k) => (has(x, word, plain) ? [k] : [])) }; }).filter((u) => u.at.length);
  const left = new Set(mine.keys()); const out: string[] = [];
  for (const u of use.sort((a, b) => b.at.length - a.at.length || a.word.length - b.word.length)) {
    if (!left.size) break; if (!u.at.some((k) => left.has(k)) || rest.some((x) => has(x, u.word, u.plain))) continue;
    out.push(u.word); for (const k of u.at) left.delete(k);
  }
  return left.size ? [] : out;
}
