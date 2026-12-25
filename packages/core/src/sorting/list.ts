// The owner's list of subcategories: it starts as start-list.ts and is what his own changes made of it. Every change can be undone, also one from long ago.
import { START_LIST } from './start-list';
import { pieces, standsIn } from './words';

export interface Group { id: string; category: string; name: string; /** Words in an item's name that put it here: the owner's rule. */ rule: string[]; /** Added by the owner. */ own: boolean }
/** One change. `id` is its own number, so that it can be undone. */
export type ListChange = { id: string } & (
  | { do: 'add'; group: string; category: string; name: string; rule?: string[] }
  | { do: 'rename'; group: string; name: string; was: string }
  | { do: 'rule'; group: string; rule: string[]; was: string[] }
  | { do: 'merge'; group: string; into: string }
  | { do: 'remove'; group: string }
  /** Items the owner put in a subcategory by hand; null: out of all of them. */
  | { do: 'move'; items: string[]; to: string | null }
  | { do: 'undo'; change: string });

export interface SortList {
  groups: Group[];
  /** Where a subcategory is now: itself, the one it was merged into, or null when it was removed. */
  now(id: string | null): string | null;
  /** The changes that count: not undone, and not an undo. */
  counts: ReadonlySet<string>;
}

/** Which changes still count. An undo can be undone too, so they are looked at from the last one back. */
export function inForce(changes: readonly ListChange[]): Set<string> {
  const undone = new Set<string>(); const counts = new Set<string>();
  for (const c of [...changes].reverse()) { if (undone.has(c.id)) continue; if (c.do === 'undo') undone.add(c.change); else counts.add(c.id); }
  return counts;
}

/** `categories`: the ones the map's limits file defines. A group of any other category is not there (D-016). */
export function listNow(changes: readonly ListChange[], categories: ReadonlySet<string>): SortList {
  const counts = inForce(changes); const groups = new Map<string, Group>(); const gone = new Map<string, string | null>();
  for (const g of START_LIST) if (categories.has(g.category)) groups.set(g.id, { id: g.id, category: g.category, name: g.name, rule: [], own: false });
  for (const c of changes) {
    if (!counts.has(c.id)) continue;
    if (c.do === 'add') { if (categories.has(c.category)) groups.set(c.group, { id: c.group, category: c.category, name: c.name, rule: c.rule ?? [], own: true }); continue; }
    if (c.do === 'move' || c.do === 'undo') continue;
    const g = groups.get(c.group); if (!g) continue; // its "add" was undone: what was done to it since has nothing to be about
    if (c.do === 'rename') g.name = c.name;
    else if (c.do === 'rule') g.rule = c.rule;
    else if (c.do === 'remove') { groups.delete(c.group); gone.set(c.group, null); }
    else { const into = groups.get(c.into); if (!into || into === g) continue; into.rule = [...new Set([...into.rule, ...g.rule])]; groups.delete(c.group); gone.set(c.group, c.into); }
  }
  const now = (id: string | null): string | null => { for (let at = id, n = 0; at !== null && n < 1000; n++) { if (groups.has(at)) return at; at = gone.get(at) ?? null; } return null; };
  return { groups: [...groups.values()], now, counts };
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
/** The subcategory the owner's own words put an item in, if any. A word counts where it is a word of its own in the name (`standsIn`), and the longest one wins. */
export function ruleFor(list: SortList, name: string): { group: Group; word: string } | null {
  let best: { group: Group; word: string } | null = null; let parts: string[][] | null = null;
  for (const group of list.groups) for (const word of group.rule) if (word.length > (best?.word.length ?? 0) && standsIn(parts ??= pieces(name), word)) best = { group, word };
  return best;
}
/** Words that these items have in their names and none of `others` has: what a rule could say. */
export function wordsFor(items: readonly string[], others: readonly string[], parts: (name: string) => readonly string[]): string[] {
  const elsewhere = new Set(others.flatMap((n) => parts(n).map((p) => p.toLowerCase()))); const out = new Map<string, string>(); const left = new Set(items);
  const use = new Map<string, string[]>(); for (const n of items) for (const p of parts(n)) if (p.length > 2 && !elsewhere.has(p.toLowerCase())) use.set(p, [...(use.get(p) ?? []), n]);
  for (const [word, names] of [...use].sort((a, b) => b[1].length - a[1].length || a[0].length - b[0].length)) { if (!names.some((n) => left.has(n))) continue; out.set(word.toLowerCase(), word); for (const n of names) left.delete(n); }
  return left.size ? [] : [...out.values()];
}
