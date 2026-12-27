// Writes a category and tiers into the entries of a loot file, and touches nothing else: not one byte outside those lines. The names come from the map's own limits file (D-016);
// any other name is refused, so an undefined category or tier can never be written. A subcategory is Studio's own and never gets here.
import type { ByteEdit } from '../edit';
import { utf8 } from '../edit';
import { saysOneThing } from '../types-doc';
import { tokenizeXml, type XmlToken } from '../xml';

export interface NamesChange { name: string; category?: string; /** All the tiers it is to have, at least one. */ tiers?: readonly string[] }
export interface NamesItem { name: string; field: 'category' | 'tiers'; before: string; after: string; /** Which of the entries with this name, from 0. */ copy: number }
export interface NamesPlan { edits: ByteEdit[]; items: NamesItem[]; errors: string[] }
export interface DefinedNames { categories: ReadonlySet<string>; tiers: ReadonlySet<string> }

/** An element straight inside an entry: its bytes, those of its `name`, and where the white space in front of it starts. */
interface Part { tag: string; lead: number; start: number; end: number; name: { start: number; end: number; text: string } | null; /** It holds nothing but its name. */ plain: boolean }
interface Entry { name: string; parts: Part[]; /** Where a first part would go: straight after the entry's own start tag. */ open: number; whole: boolean }

/** The order the game's own files keep: a new line goes after the last of these that the entry has. */
const BEFORE_CATEGORY = ['nominal', 'lifetime', 'restock', 'min', 'quantmin', 'quantmax', 'cost', 'flags'];
const BEFORE_TIERS = [...BEFORE_CATEGORY, 'category', 'tag', 'usage'];
export const NO_TIERS = 'none';

function read(buf: Uint8Array): { entries: Entry[] } | null {
  const x = tokenizeXml(buf); if (!x.ok) return null;
  const dec = new TextDecoder('utf-8'); const out: Entry[] = []; const stack: { t: XmlToken; at: number; entry?: Entry; part?: Part }[] = [];
  const blank = (t: XmlToken | undefined) => t?.kind === 'text' && dec.decode(buf.subarray(t.start, t.end)).trim() === '';
  for (const [i, t] of x.tokens.entries()) {
    if (t.kind === 'end') { const o = stack.pop()!; if (o.part) { o.part.end = t.end; o.part.plain = saysOneThing(buf, x.tokens, o.at, i); } continue; }
    if (t.kind !== 'start') continue;
    const attr = t.attrs?.find((a) => a.name === 'name'); const name = attr ? { start: attr.valueStart, end: attr.valueEnd, text: dec.decode(buf.subarray(attr.valueStart, attr.valueEnd)) } : null;
    const open: (typeof stack)[number] = { t, at: i };
    if (stack.length === 1 && stack[0]!.t.name === 'types' && t.name === 'type') { open.entry = { name: name?.text ?? '', parts: [], open: t.end, whole: !t.selfClosing && name !== null }; out.push(open.entry); }
    const inside = stack.length === 2 ? stack[1]!.entry : undefined;
    if (inside) { open.part = { tag: t.name!, lead: blank(x.tokens[i - 1]) ? x.tokens[i - 1]!.start : t.start, start: t.start, end: t.end, name, plain: saysOneThing(buf, x.tokens, i, i) }; inside.parts.push(open.part); }
    if (!t.selfClosing) stack.push(open);
  }
  return { entries: out };
}

/** Plan the changes. Every entry with the name gets the same change (a name can stand in a file twice, and it is not known which one the game uses). */
export function planNames(buf: Uint8Array, changes: readonly NamesChange[], defined: DefinedNames): NamesPlan {
  const plan: NamesPlan = { edits: [], items: [], errors: [] };
  const doc = read(buf); if (!doc) { plan.errors.push('This file is read-only (it could not be read safely).'); return plan; }
  const byName = new Map<string, Entry[]>(); for (const e of doc.entries) { const l = byName.get(e.name); if (l) l.push(e); else byName.set(e.name, [e]); }
  const asked = new Set<string>();
  for (const c of changes) {
    if (asked.has(c.name)) { plan.errors.push(`More than one change was asked for "${c.name}".`); continue; }
    asked.add(c.name);
    const entries = byName.get(c.name); const wanted = c.tiers && [...new Set(c.tiers)];
    if (!entries) { plan.errors.push(`"${c.name}" is not in this file.`); continue; }
    if (c.category !== undefined && !defined.categories.has(c.category)) { plan.errors.push(`"${c.name}": the map does not define the category "${c.category}", so it is not written.`); continue; }
    const strange = wanted?.find((t) => !defined.tiers.has(t)); if (strange !== undefined) { plan.errors.push(`"${c.name}": the map does not define the tier "${strange}", so it is not written.`); continue; }
    if (wanted && !wanted.length) { plan.errors.push(`"${c.name}": an item needs at least one tier.`); continue; }
    if ([c.category, ...(wanted ?? [])].some((n) => n !== undefined && /[<>&"'\u0000-\u001f]/.test(n))) { plan.errors.push(`"${c.name}": that name cannot be written into this file safely.`); continue; }
    for (const [copy, e] of entries.entries()) {
      const categories = e.parts.filter((p) => p.tag === 'category'), values = e.parts.filter((p) => p.tag === 'value');
      if (!e.whole || categories.length > 1 || categories.some((p) => !p.name) || values.some((p) => !p.name)) { plan.errors.push(`"${c.name}" has an unusual layout, so it is not edited.`); break; }
      if (c.category !== undefined && categories[0]?.name!.text !== c.category) {
        const old = categories[0]; plan.items.push({ name: c.name, field: 'category', before: old?.name!.text || 'none', after: c.category, copy });
        if (old) plan.edits.push(put(old.name!, c.category)); else insert(plan, buf, e, BEFORE_CATEGORY, null, ['category', [c.category]]);
      }
      if (!wanted) continue;
      const has = values.map((v) => v.name!.text); if (has.length === wanted.length && wanted.every((t) => has.includes(t))) continue;
      // a line that holds more than its name cannot go, take another name or be written again without losing or doubling what it holds (Codex X-1 of 26 December 2026)
      if (values.some((v) => !v.plain)) { plan.errors.push(`"${c.name}" has an unusual layout, so it is not edited.`); break; }
      plan.items.push({ name: c.name, field: 'tiers', before: has.join(' ') || NO_TIERS, after: wanted.join(' '), copy });
      // the lines that stay are not touched; a line that goes gives its place to a tier that comes
      const kept = new Set<string>(); const spare = values.filter((v) => { const t = v.name!.text; if (!wanted.includes(t) || kept.has(t)) return true; kept.add(t); return false; });
      const more = wanted.filter((t) => !kept.has(t));
      for (const v of spare) { const t = more.shift(); plan.edits.push(t === undefined ? { start: v.lead, end: v.end, replacement: utf8('') } : put(v.name!, t)); }
      if (more.length) insert(plan, buf, e, BEFORE_TIERS, values.at(-1) ?? null, ['value', more]);
    }
  }
  if (plan.errors.length) plan.edits = [];
  plan.edits.sort((a, b) => a.start - b.start);
  return plan;
}

const put = (at: { start: number; end: number }, name: string): ByteEdit => ({ start: at.start, end: at.end, replacement: utf8(name) });
/** New lines written like the ones around them: the white space in front is that of the element they follow, and so is the way a line of the same kind is closed. */
function insert(plan: NamesPlan, buf: Uint8Array, e: Entry, before: readonly string[], like: Part | null, [tag, names]: [string, readonly string[]]): void {
  const dec = new TextDecoder('utf-8'); const text = (a: number, b: number) => dec.decode(buf.subarray(a, b));
  const after = like ?? [...e.parts].reverse().find((p) => before.includes(p.tag)) ?? null; const next = after ?? e.parts[0] ?? null;
  const lead = next ? text(next.lead, next.start) : ''; const at = after ? after.end : e.open;
  const line = (n: string) => (like ? text(like.start, like.name!.start) + n + text(like.name!.end, like.end) : `<${tag} name="${n}"/>`);
  plan.edits.push({ start: at, end: at, replacement: utf8(names.map((n) => lead + line(n)).join('')) });
}
