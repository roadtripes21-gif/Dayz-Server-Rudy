// Read only: another server's published list of items (brazzblood's item database, data.json), used as a source of suggestions and of facts Studio cannot read itself yet.
// It comes from outside, so everything in it is checked; a list with anything unexpected in it is refused as a whole, because its layout may have changed.
// The names of items, mods, categories and facts all come from the list (D-016). What that server charges its players for stock, and where it sells, is left out.
import type { Issue } from './types';

export interface ListItem {
  className: string; /** The name shown in the game. */ name: string; category: string; mod: string;
  /** The list's own facts under the list's own names, all as text. */
  facts: Record<string, string>;
  /** The lowest and highest price it is sold for there, or null where the list has none. */
  price: { low: number; high: number } | null;
}
export interface NamedItems { name: string; /** Every item with this shown name; none where the list does not have it. */ classNames: string[] }
export interface ItemList {
  ok: boolean; issues: Issue[]; madeBy: string; date: string; items: ListItem[];
  /** An item by its class name, capitals ignored, as the game does. */
  find(className: string): ListItem | undefined;
  /** The items meant by a line of shown names with commas between them. */
  named(line: string): NamedItems[];
}

/** How that server trades. Its prices are read from the list's own table of prices. */
const TRADING = new Set(['Sold At', 'Trader Category', 'Buy Price', 'Min Stock', 'Max Stock', 'Sell Price Percent']);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTexts = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
/** The one with this number in the list, and nothing for anything that is not a whole number. */
const at = (all: string[], no: unknown): string | undefined => (Number.isInteger(no) ? all[no as number] : undefined);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');

function refused(message: string, code: Issue['code'] = 'unsupported-schema'): ItemList {
  return { ok: false, issues: [{ code, message }], madeBy: '', date: '', items: [], find: () => undefined, named: () => [] };
}

export function parseItemList(buf: Uint8Array): ItemList {
  let raw: unknown;
  try { raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf)); }
  catch { return refused('The list of items is not JSON that Studio can read.', 'syntax'); }
  if (!isObject(raw) || !isObject(raw.meta) || !isObject(raw.prices) || !isTexts(raw.mods) || !isTexts(raw.cats) || !isTexts(raw.fields) || !Array.isArray(raw.items)) return refused('This is not a list of items in the layout Studio knows.');
  if (!raw.items.length) return refused('The list has no items in it.');

  const { mods, cats, fields } = raw; const prices = new Map<string, unknown>();
  for (const [k, p] of Object.entries(raw.prices)) {
    if (prices.has(k.toLowerCase())) return refused(`The list has two prices for ${k}.`);
    prices.set(k.toLowerCase(), p);
  }
  if (!prices.size) return refused('The list has no prices in it.');
  const byClass = new Map<string, ListItem>(); const byName = new Map<string, string[]>();
  for (const [i, it] of raw.items.entries()) {
    const odd = () => refused(`Item ${i + 1} of the list is not written the way Studio knows.`);
    if (!isObject(it) || !isText(it.k) || !isText(it.n) || !isObject(it.s)) return odd();
    const category = at(cats, it.c), mod = at(mods, it.m);
    if (category === undefined || mod === undefined) return odd();
    const facts: [string, string][] = [];
    for (const [no, value] of Object.entries(it.s)) {
      const field = /^\d+$/.test(no) ? at(fields, Number(no)) : undefined;
      if (field === undefined || typeof value !== 'string') return odd();
      if (!TRADING.has(field)) facts.push([field, value]);
    }
    const key = it.k.toLowerCase();
    if (byClass.has(key)) return refused(`The list has the item ${it.k} twice.`);
    const price = priceOf(prices.get(key));
    if (price === undefined) return refused(`The price of ${it.k} in the list is not written the way Studio knows.`);
    byClass.set(key, { className: it.k, name: it.n, category, mod, facts: Object.fromEntries(facts), price });
    const shown = it.n.toLowerCase(); const same = byName.get(shown);
    if (same) same.push(it.k); else byName.set(shown, [it.k]);
  }
  // Some prices are for items that server no longer lists. When most are, the prices go by another name now, and without this nearly every item would quietly have no price.
  if ([...prices.keys()].filter((k) => byClass.has(k)).length * 2 < prices.size) return refused('Most of the prices in the list belong to no item in it.');
  return {
    ok: true, issues: [], madeBy: text(raw.meta.madeBy), date: text(raw.meta.date), items: [...byClass.values()],
    find: (className) => byClass.get(className.toLowerCase()),
    named: (line) => split(line, byName),
  };
}

/** [lowest, highest, sell percentage, stock mark]: null where there is none, undefined where it is not as expected. */
function priceOf(p: unknown): ListItem['price'] | undefined {
  if (p === undefined) return null;
  if (!Array.isArray(p)) return undefined;
  const [low, high] = p as unknown[];
  return typeof low === 'number' && typeof high === 'number' && low >= 0 && low <= high ? { low, high } : undefined;
}

/** Some shown names have a comma in them, so the longest run of pieces that is a known name is taken first. */
function split(line: string, byName: Map<string, string[]>): NamedItems[] {
  const pieces = line.split(', ').filter((p) => p !== ''); const out: NamedItems[] = [];
  for (let i = 0; i < pieces.length;) {
    let end = pieces.length;
    while (end > i + 1 && !byName.has(pieces.slice(i, end).join(', ').toLowerCase())) end--;
    const name = pieces.slice(i, end).join(', ');
    out.push({ name, classNames: byName.get(name.toLowerCase()) ?? [] });
    i = end;
  }
  return out;
}
