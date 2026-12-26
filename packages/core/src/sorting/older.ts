// A mod's loot file can use the tier numbers of an older version of the map, where the same number stood for another place. Which items those are, and what the old numbers are called today,
// comes from a file of the owner's (D-016): Studio knows no mod, no map and no number itself. The file is only read.
//   { "map": "in words, which version", "tiers": { "<old number>": ["<today's>", ...] }, "items": { "<class name>": ["<old number>", ...] } }

export interface OlderTiers { /** Which version of the map the numbers are of, in the words of the file. */ map: string; /** What each old number is called today. */ tiers: ReadonlyMap<string, readonly string[]>; /** By name in small letters: the tiers the mod's file gave it. */ items: ReadonlyMap<string, readonly string[]> }
export type OlderResult = { ok: true; older: OlderTiers } | { ok: false; message: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const names = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string' && x !== '');

export function parseOlderTiers(bytes: Uint8Array): OlderResult {
  const no = (message: string): OlderResult => ({ ok: false, message }); let v: unknown;
  try { v = JSON.parse(new TextDecoder().decode(bytes)); } catch { return no('it is not complete, or it is no JSON file.'); }
  if (!isObject(v) || typeof v.map !== 'string' || !v.map.trim() || !isObject(v.tiers) || !isObject(v.items)) return no('it needs a map, tiers and items.');
  const tiers = new Map<string, readonly string[]>(); for (const [old, now] of Object.entries(v.tiers)) { if (!names(now)) return no(`it does not say what ${old} is today.`); tiers.set(old, now); }
  const items = new Map<string, readonly string[]>();
  for (const [name, had] of Object.entries(v.items)) {
    if (!names(had)) return no(`it does not say which tiers ${name} had.`);
    const unknown = had.find((t) => !tiers.has(t)); if (unknown !== undefined) return no(`it does not say what ${unknown} of ${name} is today.`);
    items.set(name.toLowerCase(), had);
  }
  return { ok: true, older: { map: v.map.trim(), tiers, items } };
}

const same = (a: Iterable<string>, b: Iterable<string>): boolean => { const A = new Set(a), B = new Set(b); return A.size === B.size && [...A].every((t) => B.has(t)); };
/**
 * The tiers of today for an item the file names, or null. `said`: what its entry says now, and what its mod said there before the owner's own tiers went in. One of these must be the old tiers, whole or
 * without those the map does not have (dropping such a tier translates nothing), or those of today already: then the answer stays the same, and nothing is translated twice. Anything else was changed
 * by somebody. All the places have to be there on the map.
 */
export function todayOf(older: OlderTiers, name: string, said: readonly (readonly string[])[], defined: ReadonlySet<string>, zones: ReadonlySet<string>): string[] | null {
  const had = older.items.get(name.toLowerCase()); if (!had) return null;
  const today = [...new Set(had.flatMap((t) => older.tiers.get(t)!))]; const left = had.filter((t) => defined.has(t));
  return today.every((t) => zones.has(t)) && said.some((s) => same(s, had) || same(s, today) || (left.length > 0 && same(s, left))) ? today : null;
}
