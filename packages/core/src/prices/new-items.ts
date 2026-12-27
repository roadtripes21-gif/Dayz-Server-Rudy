// A new item in a Market file, written the way that file writes its others. Bytes are only put in, never changed, and the result is read again: it has to hold what was there, and the new items after it.
// The numbers of a new entry that are no price (stock limits, own sell percentage) are those most of the file's items have. What the game does with a field Studio does not know is not guessed: then nothing is added.
import { applyEdits, utf8, type ByteEdit } from '../edit';
import { jsonNodeToValue, parseJson, type JsonNode } from '../json';
import { dec, member } from '../json-fields';
import { MAX_PRICE, parseMarketCategory } from '../market';

export interface NewItem { name: string; /** Its other colours: they follow its price. */ variants: readonly string[]; price: number }

const KNOWN = ['ClassName', 'MaxPriceThreshold', 'MinPriceThreshold', 'SellPricePercent', 'MaxStockThreshold', 'MinStockThreshold', 'QuantityPercent', 'SpawnAttachments', 'Variants'];
const CLASS_NAME = /^[A-Za-z0-9_]+$/;
const refused = (why: string) => ({ error: why });

interface Style { eol: string; item: string; member: string; list: string; close: string; model: JsonNode; lower: boolean; items: JsonNode[]; open: number; end: number }
/** How the file writes an item: one member on a line, the same line end and indent throughout. Anything else is refused. */
function styleOf(buf: Uint8Array): Style | { error: string } {
  const doc = parseMarketCategory(buf); if (!doc.ok) return refused(doc.issues[0]?.message ?? 'The file cannot be read safely.');
  const node = member(parseJson(buf).root!, 'Items')!.value; const items = node.items!; if (!items.length) return refused('The file has no item yet, so Studio does not know how it writes one.');
  const odd = refused('The items in the file are not written the way Studio knows, one line for each value, so it adds none.');
  const before = (at: number) => { let i = at; while (i > 0 && buf[i - 1] !== 10) i--; return dec(buf, i, at); }; // from the start of the line
  const blank = (s: string) => /^[ \t]*$/.test(s);
  // most items have the same limits: the first of those is the example
  const rest = (n: JsonNode) => n.members!.filter((m) => m.value.kind !== 'array' && !/^(ClassName|M(ax|in)PriceThreshold)$/.test(m.key)).map((m) => `${m.key}=${dec(buf, m.value.start, m.value.end)}`).join();
  const count = new Map<string, number>(); for (const n of items) count.set(rest(n), (count.get(rest(n)) ?? 0) + 1);
  const most = Math.max(...count.values()); const at = items.findIndex((n, i) => count.get(rest(n)) === most && !doc.items[i]!.locked); const model = items[at]; if (!model) return odd;
  const keys = model.members!.map((m) => m.key); if (keys.length !== KNOWN.length || !KNOWN.every((k) => keys.includes(k))) return odd;
  const item = before(model.start), first = before(model.members![0]!.keyStart), close = before(node.end - 1); if (!blank(item) || !blank(first) || !blank(close) || !first.startsWith(item) || first === item) return odd;
  const eol = dec(buf, model.start + 1, model.members![0]!.keyStart - first.length); if (eol !== '\n' && eol !== '\r\n') return odd;
  if (dec(buf, items.at(-1)!.end, node.end - 1) !== eol + close) return odd;
  const names = doc.items.flatMap((i) => [i.className, ...i.variants]);
  return { eol, item, member: first, list: first + first.slice(item.length), close, model, lower: names.every((n) => n === n.toLowerCase()), items, open: node.start + 1, end: items.at(-1)!.end };
}

function entryOf(buf: Uint8Array, s: Style, i: NewItem): string {
  const name = (n: string) => JSON.stringify(s.lower ? n.toLowerCase() : n);
  const list = (all: readonly string[]) => (all.length ? `[${s.eol}${all.map((n) => s.list + name(n)).join(`,${s.eol}`)}${s.eol}${s.member}]` : '[]');
  const value: Record<string, string> = { ClassName: name(i.name), MaxPriceThreshold: String(i.price), MinPriceThreshold: String(i.price), SpawnAttachments: '[]', Variants: list(i.variants) };
  const lines = s.model.members!.map((m) => `${s.member}${dec(buf, m.keyStart, m.value.start)}${value[m.key] ?? dec(buf, m.value.start, m.value.end)}`);
  return `${s.item}{${s.eol}${lines.join(`,${s.eol}`)}${s.eol}${s.item}}`;
}

function problem(items: readonly NewItem[]): string | null {
  const seen = new Set<string>(); if (!items.length) return 'There is no item to add.';
  for (const i of items) {
    if (!Number.isSafeInteger(i.price) || i.price < 0 || i.price > MAX_PRICE) return `The price must be a whole number from 0 to ${MAX_PRICE}.`;
    for (const n of [i.name, ...i.variants]) { const k = n.toLowerCase(); if (!CLASS_NAME.test(n)) return `"${n}" is not a name of an item.`; if (seen.has(k)) return `"${n}" is listed twice.`; seen.add(k); }
  }
  return null;
}
const valueOf = (buf: Uint8Array) => { const r = parseJson(buf); return r.ok ? jsonNodeToValue(buf, r.root!) as Record<string, unknown> & { Items: Record<string, unknown>[] } : null; };
/** Is the result what it should be: everything that was there, the new ones after it, each with its price twice and nothing in it that Studio did not mean? */
function wrong(after: Uint8Array, before: Record<string, unknown> & { Items: unknown[] }, items: readonly NewItem[]): boolean {
  const v = valueOf(after); if (!v || !parseMarketCategory(after).ok) return true;
  const { Items: now, ...head } = v; const { Items: was, ...had } = before; const added = now.slice(was.length); const same = (a: unknown, b: unknown) => String(a).toLowerCase() === String(b).toLowerCase();
  return JSON.stringify(head) !== JSON.stringify(had) || JSON.stringify(now.slice(0, was.length)) !== JSON.stringify(was) || added.length !== items.length
    || !added.every((a, k) => { const i = items[k]!; return same(a.ClassName, i.name) && a.MinPriceThreshold === i.price && a.MaxPriceThreshold === i.price && Array.isArray(a.SpawnAttachments) && !a.SpawnAttachments.length && same(a.Variants, i.variants); });
}

/** Puts the items after the last one of the file. */
export function planNewItems(buf: Uint8Array, items: readonly NewItem[]): { edits: ByteEdit[] } | { error: string } {
  const no = problem(items); if (no) return refused(no);
  const s = styleOf(buf); if ('error' in s) return s;
  const edits = [{ start: s.end, end: s.end, replacement: utf8(items.map((i) => `,${s.eol}${entryOf(buf, s, i)}`).join('')) }];
  return wrong(applyEdits(buf, edits), valueOf(buf)!, items) ? refused('The file would not hold what was meant. Nothing was changed.') : { edits };
}

/** A whole new Market file like `model`, with these items only, and a name of its own for players. */
export function newMarketFile(model: Uint8Array, shown: string, items: readonly NewItem[]): { text: string } | { error: string } {
  const no = problem(items); if (no) return refused(no);
  const s = styleOf(model); if ('error' in s) return s;
  const title = member(parseJson(model).root!, 'DisplayName')?.value; if (title?.kind !== 'string') return refused('The file has no name for players, so Studio does not know how to write one.');
  const bytes = applyEdits(model, [{ start: title.start, end: title.end, replacement: utf8(JSON.stringify(shown)) }, { start: s.open, end: s.end, replacement: utf8(s.eol + items.map((i) => entryOf(model, s, i)).join(`,${s.eol}`)) }]);
  return wrong(bytes, { ...valueOf(model)!, DisplayName: shown, Items: [] }, items) ? refused('The file would not hold what was meant. Nothing was changed.') : { text: dec(bytes, 0, bytes.length) };
}
