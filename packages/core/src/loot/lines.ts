// cfgeconomycore.xml in the mission folder names the extra loot files the game reads: <ce folder="..."><file name="..." type="types"/></ce>. The folder is one inside the mission folder.
// Only whole lines are added here, or taken out again. Nothing else that is there changes, and not one other byte of the file moves.
import { HELPER } from '../words';
import { applyEdits, utf8, type ByteEdit } from '../edit';
import type { FileProfile } from '../profile';
import type { Issue } from '../types';
import { tokenizeXml, type XmlToken } from '../xml';
import { lineKey, loose } from './places';

export interface LootLine { folder: string; file: string; /** What the game takes it for: "types" is a loot file (`isLootLine`). */ type: string }
/** Something that looks like a line, of which Studio cannot say what the game makes of it. `folder`, `file`: null when that is what it cannot make out. It is never taken for "names nothing": see `mayName`. */
export interface LootDoubt { /** As it stands in the file. */ text: string; /** The tag of the folder it stands in, as it stands in the file. Empty outside one. */ block: string; folder: string | null; file: string | null; /** It has no folder, no name or no type at all. False: it has them, written in a way that can be read as two things. */ missing: boolean }
/** One <ce>: where a further line goes (null: it has no end tag of its own), and the white space in front of its last line (null: something else stands there). */
interface Block { folder: string | null; start: XmlToken; close: XmlToken | null; lead: string | null }
export interface EconomyCore {
  ok: boolean; issues: Issue[]; profile: FileProfile; /** In the order of the file. */ lines: LootLine[];
  /** Lines that miss a folder, a name or a type, or have them written so that nobody can tell what is meant, as they stand in the file. */ odd: string[]; /** The same ones, with what Studio does know of them. */ doubts: LootDoubt[];
}
interface Read extends EconomyCore { blocks: Block[]; /** Where each of `lines` stands, and in which block. `plain`: it holds its name and its type and nothing else. */ spans: { start: number; end: number; block: Block; plain: boolean }[]; /** The root's end tag. */ close: XmlToken | null; tokens: XmlToken[] }

const dec = new TextDecoder('utf-8', { ignoreBOM: true });
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
/** The signs XML allows, also when they are written as a number. */
const allowed = (c: number) => c === 9 || c === 10 || c === 13 || (c >= 0x20 && c <= 0xd7ff) || (c >= 0xe000 && c <= 0xfffd) || (c >= 0x10000 && c <= 0x10ffff);
/**
 * What a value in the file means, by the rules of XML: a sign can be written as its name or its number, and a line break or a tab counts as a space. This is the only place where Studio works that out for
 * these lines, so reading, placing, taking out and checking never mean two things by one line. `clear`: false when a & stands there that means nothing; then it is left as it is.
 */
export function meaning(raw: string): { text: string; clear: boolean } {
  let clear = true; const text = raw.replace(/\r\n|[\t\r\n]/g, ' ').replace(/&(?:(amp|lt|gt|quot|apos)|#(\d+)|#x([0-9a-fA-F]+));|&/g, (whole, name?: string, dec10?: string, hex?: string) => {
    if (name) return ENTITIES[name]!; const c = dec10 ? parseInt(dec10, 10) : hex ? parseInt(hex, 16) : NaN; if (allowed(c)) return String.fromCodePoint(c); clear = false; return whole;
  }); return { text, clear };
}
/** The game takes the file for a loot file. */
export const isLootLine = (l: Pick<LootLine, 'type'>): boolean => l.type.toLowerCase() === 'types';

/**
 * Can this line, or one Studio cannot make out, mean the file at this path in the mission folder? Only "no" is certain. For what must not go wrong when Studio is mistaken: a file is not to be deleted
 * while a line may name it. So a dot or a space at the end of a folder makes no difference here, and of a folder that is not known, or that leaves the mission folder, only the file's own name counts.
 * Of a line whose file is not known nothing is certain, whatever its folder: a name can hold a way to another folder ("../Demo_Gear/gear_types.xml").
 */
export function mayName(l: { folder: string | null; file: string | null }, path: string): boolean {
  const at = loose(path); const key = l.folder === null || l.file === null ? null : lineKey(l.folder, l.file); if (key !== null) return loose(key).join('/') === at.join('/');
  return l.file === null || loose(l.file).at(-1) === at.at(-1);
}

/** The lines, as they stand in the file, of which nobody can say that they do not name the file at this path: the doubts, and the lines of which it is not clear where they lead. */
export const mayNameToo = (doc: Pick<EconomyCore, 'lines' | 'doubts'>, path: string): string[] =>
  [...doc.doubts.filter((d) => mayName(d, path)).map((d) => `${d.block}${d.text}`), ...doc.lines.filter((l) => { const key = lineKey(l.folder, l.file); return (key === null || key !== lineKey(path, '')) && mayName(l, path); }).map((l) => `${l.folder}/${l.file}`)];

export const parseEconomyCore = (buf: Uint8Array): EconomyCore => { const { ok, issues, profile, lines, odd, doubts } = read(buf); return { ok, issues, profile, lines, odd, doubts }; };

function read(buf: Uint8Array): Read {
  const x = tokenizeXml(buf); const r: Read = { ok: false, issues: [...x.issues], profile: x.profile, lines: [], odd: [], doubts: [], blocks: [], spans: [], close: null, tokens: x.tokens };
  if (!x.ok) return r;
  const text = (t: { start: number; end: number }) => dec.decode(buf.subarray(t.start, t.end)); const stack: XmlToken[] = []; let block: Block | null = null;
  /** One setting of a tag. `text` null: not there, or not clear. Twice, or in other capitals, is not clear: some readers take it and others do not. */
  const attr = (t: XmlToken, name: string): { text: string | null; missing: boolean } => {
    const all = t.attrs?.filter((q) => q.name.toLowerCase() === name) ?? []; if (!all.length) return { text: null, missing: true }; const v = meaning(text({ start: all[0]!.valueStart, end: all[0]!.valueEnd }));
    if (all.length > 1 || all[0]!.name !== name || !v.clear) return { text: null, missing: false }; return v.text.trim() ? { text: v.text, missing: false } : { text: null, missing: true };
  };
  const folders = new Map<Block, boolean>();
  for (const [i, t] of x.tokens.entries()) {
    if (t.kind === 'end') { const o = stack.pop()!; if (!stack.length) r.close = t; else if (stack.length === 1 && o.name === 'ce') { block!.close = t; block = null; } const s = r.spans.at(-1); if (s?.start === o.start) s.end = t.end; continue; }
    if (stack.length === 3 && r.spans.at(-1)?.start === stack[2]!.start && !blankText(t, text)) r.spans.at(-1)!.plain = false;
    if (t.kind !== 'start') continue;
    if (!stack.length && t.name !== 'economycore') { r.issues.push({ code: 'unsupported-schema', message: `The root element is <${t.name}>, not <economycore>.` }); return r; }
    if (stack.length === 1 && t.name === 'ce') { const folder = attr(t, 'folder'); const b: Block = { folder: folder.text, start: t, close: null, lead: null }; folders.set(b, folder.missing); r.blocks.push(b); if (!t.selfClosing) block = b; }
    if (t.name!.toLowerCase() === 'file') {
      const file = attr(t, 'name'), type = attr(t, 'type'); const inPlace = stack.length === 2 && block !== null; const usual = inPlace && t.name === 'file';
      if (usual && block!.folder !== null && file.text !== null && type.text !== null) { r.lines.push({ folder: block!.folder, file: file.text, type: type.text }); r.spans.push({ start: t.start, end: t.end, block: block!, plain: t.attrs!.length === 2 }); }
      else { r.odd.push(text(t)); r.doubts.push({ text: text(t), block: stack.length > 1 ? text(stack.at(-1)!) : '', folder: inPlace ? block!.folder : null, file: file.text, missing: usual && (folders.get(block!)! || file.missing || type.missing) }); }
      const before = x.tokens[i - 1]!; if (inPlace && before.kind === 'text') { const lead = /[^\r\n]*$/.exec(text(before))![0]; block!.lead = /^[ \t]*$/.test(lead) ? lead : null; }
    }
    if (!t.selfClosing) stack.push(t);
  }
  r.ok = r.issues.length === 0; return r;
}
const blankText = (t: XmlToken, text: (t: XmlToken) => string) => t.kind === 'text' && /^[ \t\r\n]*$/.test(text(t));
/** Everything in the file but the white space between the tags, without the elements that start at one of these places. To see that a change took or brought what it says, and nothing else. */
function content(r: Read, buf: Uint8Array, without: readonly { start: number; end: number }[] = []): string {
  return r.tokens.filter((t) => !without.some((w) => t.start >= w.start && t.end <= w.end)).map((t) => { const s = dec.decode(buf.subarray(t.start, t.end)); return t.kind === 'text' ? s.replace(/[ \t\r\n]+/g, '') : s; }).join('');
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
    if (has.has(key)) { const other = r.lines.find((h) => lineKey(h.folder, h.file) === key && !isLootLine(h)); return no(`${l.folder}/${l.file} is already in the file${other && isLootLine(l) ? `, as "${other.type}" and not as a loot file. Ask ${HELPER}, to look at that line first` : ''}.`); }
    const doubt = r.doubts.find((d) => d.folder !== null && mayName({ folder: d.folder, file: d.file ?? l.file }, key)); if (doubt) return no(`it has a line for ${l.folder} already that Studio cannot make out: ${doubt.text}. Ask ${HELPER}, to put that line right first.`);
    const near = r.lines.find((h) => lineKey(h.folder, h.file) !== null && mayName(h, key)); if (near) return no(`it has a line for ${near.folder}/${near.file} already, and Windows takes that for the same file as ${l.folder}/${l.file}. Ask ${HELPER}, to put that line right first.`);
    if (asked.has(key)) return no(`${l.folder}/${l.file} was asked for twice.`);
    asked.add(key); const at = l.folder.toLowerCase(); const list = byFolder.get(at); if (list) list.push(l); else byFolder.set(at, [l]);
  }
  const eol = r.profile.eol === 'crlf' ? '\r\n' : '\n'; const step = r.profile.indent.style === 'spaces' ? ' '.repeat(r.profile.indent.unit) : '\t';
  const element = (l: LootLine) => `<file name="${l.file}" type="${l.type}" />`; const line = (l: LootLine, lead: string) => `${lead}${element(l)}${eol}`;
  /** In front of an end tag: on lines of their own, so the end tag keeps its place. */
  const put = (close: XmlToken, body: string): ByteEdit => {
    let at = close.start; while (at > 0 && (buf[at - 1] === 32 || buf[at - 1] === 9)) at--;
    const alone = at > 0 && buf[at - 1] === 10; return { start: alone ? at : close.start, end: alone ? at : close.start, replacement: utf8(alone ? body : eol + body) };
  };
  const edits: ByteEdit[] = []; let fresh = ''; let grown = add.reduce((n, l) => n + element(l).length, 0);
  for (const [folder, lines] of byFolder) {
    const there = r.blocks.find((b) => b.close && b.folder !== null && lineKey(b.folder, 'x') === lineKey(folder, 'x'));
    if (there) edits.push(put(there.close!, lines.map((l) => line(l, there.lead ?? step + step)).join('')));
    else { grown += `<ce folder="${lines[0]!.folder}"></ce>`.length; fresh += `${step}<ce folder="${lines[0]!.folder}">${eol}${lines.map((l) => line(l, step + step)).join('')}${step}</ce>${eol}`; }
  }
  if (fresh) edits.push(put(r.close, fresh));
  edits.sort((a, b) => a.start - b.start);
  const out = applyEdits(buf, edits); const after = read(out); const left = [...add];
  // what was there comes back in the same order, and each line asked for once
  const kept = after.lines.filter((l) => { const i = left.findIndex((a) => a.file === l.file && a.type === l.type && lineKey(a.folder, a.file) === lineKey(l.folder, l.file)); if (i < 0) return true; left.splice(i, 1); return false; });
  if (!after.ok || left.length || kept.length !== r.lines.length || !kept.every((l, i) => same(l, r.lines[i]!)) || after.odd.length !== r.odd.length || content(after, out).length !== content(r, buf).length + grown) return no('The lines could not be added safely.');
  return { edits };
}

/**
 * Takes out every line that names one of these files, and the block of a folder when that says nothing but its folder and nothing else is left in it. A line that holds more than its name and type, or that
 * names the file as something else than loot, is not touched: then there is no plan. What comes out is read again: it holds all that was there without these lines, or there is no plan.
 */
export function planDrop(buf: Uint8Array, drop: readonly Pick<LootLine, 'folder' | 'file'>[]): LinesPlan {
  const r = read(buf); const no = (error: string): LinesPlan => ({ edits: [], error });
  if (!r.ok) return no(r.issues[0]!.message); if (!drop.length) return no('No line was asked for.');
  const keys = new Set<string | null>(drop.map((l) => lineKey(l.folder, l.file))); const goes = r.lines.map((l) => { const k = lineKey(l.folder, l.file); return k !== null && keys.has(k); });
  const absent = drop.find((d) => !r.lines.some((l, i) => goes[i] && lineKey(l.folder, l.file) === lineKey(d.folder, d.file))); if (absent) return no(`${absent.folder}/${absent.file} is not in the file.`);
  const other = r.lines.find((l, i) => goes[i] && !isLootLine(l)); if (other) return no(`${other.folder}/${other.file} is named as "${other.type}", not as a loot file, so Studio leaves that line alone. If you do not want it, ask ${HELPER}, to take it out.`);
  const full = r.lines.find((_, i) => goes[i] && !r.spans[i]!.plain); if (full) return no(`the line for ${full.folder}/${full.file} holds more than its name and type, such as a remark, and that would be lost. Ask ${HELPER}, to take the line out.`);
  const blank = (at: number) => buf[at] === 32 || buf[at] === 9;
  /** With the whole line it stands on, when there is nothing else on it. */
  const cut = (start: number, end: number): ByteEdit => {
    let a = start, b = end; while (a > 0 && blank(a - 1)) a--; while (blank(b)) b++; const next = buf[b] === 13 ? b + 1 : b;
    return (a === 0 || buf[a - 1] === 10) && buf[next] === 10 ? { start: a, end: next + 1, replacement: new Uint8Array(0) } : { start, end, replacement: new Uint8Array(0) };
  };
  const edits: ByteEdit[] = []; const gone: { start: number; end: number }[] = [];
  for (const b of r.blocks) {
    const mine = r.spans.filter((s, i) => s.block === b && goes[i]); if (!mine.length) continue; let left = ''; let at = b.start.end;
    for (const s of mine) { left += dec.decode(buf.subarray(at, s.start)); at = s.end; } left += dec.decode(buf.subarray(at, b.close!.start));
    const whole = /^[ \t\r\n]*$/.test(left) && b.start.attrs!.length === 1; const out = whole ? [{ start: b.start.start, end: b.close!.end }] : mine; gone.push(...out); edits.push(...out.map((s) => cut(s.start, s.end)));
  }
  const out = applyEdits(buf, edits); const after = read(out); const want = r.lines.filter((_, i) => !goes[i]);
  if (!after.ok || after.lines.length !== want.length || !want.every((l, i) => same(l, after.lines[i]!)) || after.odd.length !== r.odd.length || content(after, out) !== content(r, buf, gone)) return no('The lines could not be taken out safely.');
  return { edits };
}
