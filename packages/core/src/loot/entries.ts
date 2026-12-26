// Entries for items that have none in any loot file, in a file of Studio's own. Nothing in them is made up: each is written like the entry of an item the map has itself, line by line,
// with nothing in stock. How many there are to be is chosen afterwards, like for any other item.
import { applyEdits, utf8, type ByteEdit } from '../edit';
import { parseTypes, type TypesDoc } from '../types-doc';
import { tokenizeXml } from '../xml';
import { planNames, type DefinedNames } from '../sorting/write';

export interface NewEntry { name: string; /** The item of the map's own file it is written like. */ like: string; /** Absent: those of that item. */ category?: string; tiers?: readonly string[] }
export interface EntryPlan { edits: ByteEdit[]; /** Then there are no edits. */ error?: string }
const dec = new TextDecoder('utf-8'); const EMPTY = new Uint8Array(0);
const HEAD = '<?xml version="1.0" encoding="UTF-8"?>';

/** The elements straight inside an entry, as they stand in the file. Comments between them are not taken along. */
function partsOf(buf: Uint8Array, entry: { start: number; end: number }): { tag: string; text: string }[] {
  const piece = buf.subarray(entry.start, entry.end); const out: { tag: string; text: string }[] = []; const open: { tag: string; start: number }[] = [];
  for (const t of tokenizeXml(piece).tokens) {
    if (t.kind !== 'start' && t.kind !== 'end') continue;
    if (t.kind === 'start') open.push({ tag: t.name!, start: t.start }); if (t.kind === 'start' && !t.selfClosing) continue;
    const o = open.pop()!; if (open.length === 1) out.push({ tag: o.tag, text: dec.decode(piece.subarray(o.start, t.end)).replace(/\s*\r?\n\s*/g, ' ') });
  }
  return out;
}

/** `into`: Studio's own file as it is now, null when there is none yet. `own`: the map's own loot file. */
export function planEntries(into: Uint8Array | null, own: Uint8Array, add: readonly NewEntry[], defined: DefinedNames): EntryPlan {
  const no = (error: string): EntryPlan => ({ edits: [], error }); const read = (doc: TypesDoc) => doc.ok ? null : doc.issues[0]?.message ?? 'The file could not be read.';
  const map = parseTypes(own); const now = into && parseTypes(into); const bad = read(map) ?? (now && read(now)); if (bad) return no(bad);
  if (!add.length) return no('No item was asked for.');
  const has = new Set(now?.entries.map((e) => e.name.toLowerCase())); const by = new Map(map.entries.map((e) => [e.name, e])); const asked = new Set<string>();
  const crlf = (now?.profile.eol ?? map.profile.eol) === 'crlf'; const eol = crlf ? '\r\n' : '\n'; const lines: string[] = [];
  for (const { name, like } of add) {
    const key = name.toLowerCase(); const e = by.get(like);
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return no(`"${name}" is not a class name.`);
    if (asked.has(key)) return no(`"${name}" was asked for twice.`); asked.add(key); if (has.has(key)) return no(`"${name}" already has an entry in this file.`);
    if (!e || e.locked) return no(`"${like}" ${e ? 'has an entry Studio cannot use' : 'is not in the map\'s own loot file'}, so nothing can be written like it.`);
    lines.push(`    <type name="${name}">`, ...partsOf(own, e).map((p) => `        ${p.tag === 'nominal' || p.tag === 'min' ? `<${p.tag}>0</${p.tag}>` : p.text}`), '    </type>');
  }
  const body = lines.map((l) => l + eol).join(''); const edit = into ? atEnd(into, body, eol) : { start: 0, end: 0, replacement: utf8(`${HEAD}${eol}<types>${eol}${body}</types>${eol}`) };
  if (!edit) return no('The file has no room for an entry: its root element is empty.');
  // the categories and tiers go through the same writer as the ones of the Sorting screen, which refuses a name the map does not define
  const first = applyEdits(into ?? EMPTY, [edit]); const names = planNames(first, add.map((a) => ({ name: a.name, ...(a.category === undefined ? {} : { category: a.category }), ...(a.tiers === undefined ? {} : { tiers: a.tiers }) })), defined);
  if (names.errors.length) { const of = add.find((a) => names.errors[0] === `"${a.name}" has an unusual layout, so it is not edited.`); return no(of ? `"${of.like}" has an unusual layout in the map's own loot file, so nothing with a category or tiers of its own can be written like it. Choose another item.` : names.errors[0]!); }
  const size = first.length - (into?.length ?? 0); const mine = applyEdits(first, names.edits); const text = mine.subarray(edit.start, edit.start + size + mine.length - first.length);
  const done = parseTypes(mine); const count = (now?.entries.length ?? 0) + add.length; const fresh = done.entries.filter((e) => asked.has(e.name.toLowerCase()));
  for (const e of fresh) {
    const odd = e.category !== null && !defined.categories.has(e.category) ? `category "${e.category}"` : e.tiers.some((t) => !defined.tiers.has(t)) ? `tier "${e.tiers.find((t) => !defined.tiers.has(t))}"` : null;
    if (odd) return no(`"${e.name}": the map does not define the ${odd}, so it is not written.`);
  }
  if (!done.ok || done.entries.length !== count || fresh.length !== add.length || fresh.some((e) => e.locked || e.nominal?.value !== 0 || e.min?.value !== 0)) return no('The entries could not be written safely.');
  return { edits: [{ start: edit.start, end: edit.end, replacement: text.slice() }] };
}

/** In front of the end tag of the file, on lines of their own. Null when it has none. */
function atEnd(into: Uint8Array, body: string, eol: string): ByteEdit | null {
  const close = tokenizeXml(into).tokens.filter((t) => t.kind === 'end').pop(); if (!close) return null;
  let from = close.start; while (from > 0 && (into[from - 1] === 32 || into[from - 1] === 9)) from--;
  const alone = from > 0 && into[from - 1] === 10; const start = alone ? from : close.start; return { start, end: start, replacement: utf8(alone ? body : eol + body) };
}
