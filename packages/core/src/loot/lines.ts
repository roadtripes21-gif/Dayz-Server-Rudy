// cfgeconomycore.xml in the mission folder names the extra loot files the game reads: <ce folder="..."><file name="..." type="types"/></ce>. The folder is one inside the mission folder.
// Only whole lines are added here, or taken out again. Nothing else that is there changes, and not one other byte of the file moves.
import { applyEdits, utf8, type ByteEdit } from '../edit';
import type { FileProfile } from '../profile';
import type { Issue } from '../types';
import { tokenizeXml, type XmlToken } from '../xml';
import { lineKey } from './files';

export interface LootLine { folder: string; file: string; /** What the game takes it for: "types" is a loot file. */ type: string }
/** One <ce>: where a further line goes (null: it has no end tag of its own), and the white space in front of its last line. */
interface Block { folder: string | null; start: XmlToken; close: XmlToken | null; lead: string | null }
export interface EconomyCore {
  ok: boolean; issues: Issue[]; profile: FileProfile; /** In the order of the file. */ lines: LootLine[];
  /** Lines that miss a folder, a name or a type, as they stand in the file. */ odd: string[];
}
interface Read extends EconomyCore { blocks: Block[]; /** Where each of `lines` stands, and in which block. */ spans: { start: number; end: number; block: Block }[]; /** The root's end tag. */ close: XmlToken | null; tokens: XmlToken[] }

const dec = new TextDecoder('utf-8');
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s: string): string => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, n: string) => ENTITIES[n]!);

export const parseEconomyCore = (buf: Uint8Array): EconomyCore => { const { ok, issues, profile, lines, odd } = read(buf); return { ok, issues, profile, lines, odd }; };

function read(buf: Uint8Array): Read {
  const x = tokenizeXml(buf); const r: Read = { ok: false, issues: [...x.issues], profile: x.profile, lines: [], odd: [], blocks: [], spans: [], close: null, tokens: x.tokens };
  if (!x.ok) return r;
  const text = (t: { start: number; end: number }) => dec.decode(buf.subarray(t.start, t.end)); const stack: XmlToken[] = []; let block: Block | null = null;
  const attr = (t: XmlToken, name: string) => { const a = t.attrs?.find((q) => q.name === name); const v = a ? plain(text({ start: a.valueStart, end: a.valueEnd })) : ''; return v.trim() ? v : null; };
  for (const [i, t] of x.tokens.entries()) {
    if (t.kind === 'end') { const o = stack.pop()!; if (!stack.length) r.close = t; else if (stack.length === 1 && o.name === 'ce') { block!.close = t; block = null; } const s = r.spans.at(-1); if (s?.start === o.start) s.end = t.end; continue; }
    if (t.kind !== 'start') continue;
    if (!stack.length && t.name !== 'economycore') { r.issues.push({ code: 'unsupported-schema', message: `The root element is <${t.name}>, not <economycore>.` }); return r; }
    if (stack.length === 1 && t.name === 'ce') { const b: Block = { folder: attr(t, 'folder'), start: t, close: null, lead: null }; r.blocks.push(b); if (!t.selfClosing) block = b; }
    if (stack.length === 2 && block && t.name === 'file') {
      const file = attr(t, 'name'), type = attr(t, 'type'); if (block.folder !== null && file !== null && type !== null) { r.lines.push({ folder: block.folder, file, type }); r.spans.push({ start: t.start, end: t.end, block }); } else r.odd.push(text(t));
      const before = x.tokens[i - 1]!; if (before.kind === 'text') block.lead = /[^\r\n]*$/.exec(text(before))![0];
    }
    if (!t.selfClosing) stack.push(t);
  }
  r.ok = r.issues.length === 0; return r;
}

export interface LinesPlan { edits: ByteEdit[]; /** Then there are no edits. */ error?: string }
const NAME = /^[A-Za-z0-9_.-]+$/;
const same = (a: LootLine, b: LootLine) => a.folder === b.folder && a.file === b.file && a.type === b.type;

/** Adds the lines, each folder's together, after everything that is there. What comes out is read again: it holds what was there and these lines, or there is no plan. */
export function planLines(buf: Uint8Array, add: readonly LootLine[]): LinesPlan {
  const r = read(buf); const no = (error: string): LinesPlan => ({ edits: [], error });
  if (!r.ok || !r.close) return no(r.issues[0]?.message ?? 'The file has no room for a line: its root element is empty.');
  if (!add.length) return no('No line was asked for.');
  const has = new Set(r.lines.map((l) => lineKey(l.folder, l.file))); const asked = new Set<string>(); const byFolder = new Map<string, LootLine[]>();
  for (const l of add) {
    const key = lineKey(l.folder, l.file);
    if (key === null || !NAME.test(l.file) || !NAME.test(l.type) || !l.folder.split('/').every((p) => NAME.test(p))) return no(`"${l.folder}/${l.file}" is not a name that can stand in this file safely.`);
    if (has.has(key)) return no(`${l.folder}/${l.file} is already in the file.`);
    if (asked.has(key)) return no(`${l.folder}/${l.file} was asked for twice.`);
    asked.add(key); const at = l.folder.toLowerCase(); const list = byFolder.get(at); if (list) list.push(l); else byFolder.set(at, [l]);
  }
  const eol = r.profile.eol === 'crlf' ? '\r\n' : '\n'; const step = r.profile.indent.style === 'spaces' ? ' '.repeat(r.profile.indent.unit) : '\t';
  const line = (l: LootLine, lead: string) => `${lead}<file name="${l.file}" type="${l.type}" />${eol}`;
  /** In front of an end tag: on lines of their own, so the end tag keeps its place. */
  const put = (close: XmlToken, body: string): ByteEdit => {
    let at = close.start; while (at > 0 && (buf[at - 1] === 32 || buf[at - 1] === 9)) at--;
    const alone = at > 0 && buf[at - 1] === 10; return { start: alone ? at : close.start, end: alone ? at : close.start, replacement: utf8(alone ? body : eol + body) };
  };
  const edits: ByteEdit[] = []; let fresh = '';
  for (const [folder, lines] of byFolder) {
    const there = r.blocks.find((b) => b.close && b.folder !== null && lineKey(b.folder, 'x') === lineKey(folder, 'x'));
    if (there) edits.push(put(there.close!, lines.map((l) => line(l, there.lead ?? step + step)).join('')));
    else fresh += `${step}<ce folder="${lines[0]!.folder}">${eol}${lines.map((l) => line(l, step + step)).join('')}${step}</ce>${eol}`;
  }
  if (fresh) edits.push(put(r.close, fresh));
  edits.sort((a, b) => a.start - b.start);
  const after = read(applyEdits(buf, edits)); const left = [...add];
  // what was there comes back in the same order, and each line asked for once
  const kept = after.lines.filter((l) => { const i = left.findIndex((a) => a.file === l.file && a.type === l.type && lineKey(a.folder, a.file) === lineKey(l.folder, l.file)); if (i < 0) return true; left.splice(i, 1); return false; });
  if (!after.ok || left.length || kept.length !== r.lines.length || !kept.every((l, i) => same(l, r.lines[i]!)) || after.odd.length !== r.odd.length) return no('The lines could not be added safely.');
  return { edits };
}

/** Takes out every line that names one of these files, and the block of a folder when nothing else is left in it. What comes out is read again: it holds what was there without these lines, or there is no plan. */
export function planDrop(buf: Uint8Array, drop: readonly Pick<LootLine, 'folder' | 'file'>[]): LinesPlan {
  const r = read(buf); const no = (error: string): LinesPlan => ({ edits: [], error });
  if (!r.ok) return no(r.issues[0]!.message); if (!drop.length) return no('No line was asked for.');
  const keys = new Set<string | null>(drop.map((l) => lineKey(l.folder, l.file))); const goes = r.lines.map((l) => { const k = lineKey(l.folder, l.file); return k !== null && keys.has(k); });
  const absent = drop.find((d) => !r.lines.some((l, i) => goes[i] && lineKey(l.folder, l.file) === lineKey(d.folder, d.file))); if (absent) return no(`${absent.folder}/${absent.file} is not in the file.`);
  const blank = (at: number) => buf[at] === 32 || buf[at] === 9;
  /** With the whole line it stands on, when there is nothing else on it. */
  const cut = (start: number, end: number): ByteEdit => {
    let a = start, b = end; while (a > 0 && blank(a - 1)) a--; while (blank(b)) b++; const next = buf[b] === 13 ? b + 1 : b;
    return (a === 0 || buf[a - 1] === 10) && buf[next] === 10 ? { start: a, end: next + 1, replacement: new Uint8Array(0) } : { start, end, replacement: new Uint8Array(0) };
  };
  const edits: ByteEdit[] = [];
  for (const b of r.blocks) {
    const mine = r.spans.filter((s, i) => s.block === b && goes[i]); if (!mine.length) continue; let left = ''; let at = b.start.end;
    for (const s of mine) { left += dec.decode(buf.subarray(at, s.start)); at = s.end; } left += dec.decode(buf.subarray(at, b.close!.start));
    if (left.trim() === '') edits.push(cut(b.start.start, b.close!.end)); else edits.push(...mine.map((s) => cut(s.start, s.end)));
  }
  const after = read(applyEdits(buf, edits)); const want = r.lines.filter((_, i) => !goes[i]);
  if (!after.ok || after.lines.length !== want.length || !want.every((l, i) => same(l, after.lines[i]!)) || after.odd.length !== r.odd.length) return no('The lines could not be taken out safely.');
  return { edits };
}
