import type { ByteEdit } from './edit';
import { utf8 } from './edit';
import { tokenizeLines } from './lines';
import type { Issue, Span } from './types';

export interface TradersMapEntry {
  index: number;
  name: string;
  position: [number, number, number];
  positionSpans: [Span, Span, Span];
  /** Decimal places the file uses for each coordinate; new values keep them. */
  decimalPlaces: [number, number, number];
  locked?: 'malformed-line';
}
export interface TradersMapDoc {
  ok: boolean;
  issues: Issue[];
  entries: TradersMapEntry[];
}

const NUM = /^-?\d+(\.\d+)?$/;
const decimals = (s: string): number => (s.includes('.') ? s.length - s.indexOf('.') - 1 : 0);

/** Parse Expansion traders.map lines: Name|x y z|orientation|loadout,list. Malformed lines are locked, not guessed at. */
export function parseTradersMap(buf: Uint8Array): TradersMapDoc {
  const r = tokenizeLines(buf);
  const doc: TradersMapDoc = { ok: r.ok, issues: [...r.issues], entries: [] };
  if (!r.ok) return doc;
  const dec = new TextDecoder('utf-8');
  r.lines.forEach((line, index) => {
    const bad: TradersMapEntry = { index, name: '', position: [0, 0, 0], positionSpans: [line, line, line], decimalPlaces: [0, 0, 0], locked: 'malformed-line' };
    const text = dec.decode(buf.subarray(line.start, line.end));
    const fields = text.split('|');
    if (fields.length < 4 || !fields[0]) { doc.entries.push(bad); return; }
    // byte offsets: the file is UTF-8 and the pipe/space separators are ASCII; names before the position field may be multi-byte
    const nameBytes = new TextEncoder().encode(fields[0]).length;
    const posStart = line.start + nameBytes + 1;
    const posText = fields[1]!;
    const parts = posText.split(' ');
    if (parts.length !== 3 || !parts.every((p) => NUM.test(p))) { doc.entries.push(bad); return; }
    let o = posStart;
    const spans = parts.map((p) => {
      const s = { start: o, end: o + p.length };
      o += p.length + 1;
      return s;
    }) as [Span, Span, Span];
    doc.entries.push({
      index,
      name: fields[0],
      position: parts.map(Number) as [number, number, number],
      positionSpans: spans,
      decimalPlaces: parts.map(decimals) as [number, number, number],
    });
  });
  return doc;
}

export function planTraderPosition(
  doc: TradersMapDoc,
  index: number,
  pos: [number, number, number],
): { edits: ByteEdit[]; errors: string[] } {
  const errors: string[] = [];
  const entry = doc.entries[index];
  if (!doc.ok) return { edits: [], errors: ['This file is read-only.'] };
  if (!entry) return { edits: [], errors: [`There is no trader on line ${index + 1}.`] };
  if (entry.locked) return { edits: [], errors: [`Line ${index + 1} is not in the expected format and is not edited.`] };
  if (!pos.every((v) => Number.isFinite(v))) return { edits: [], errors: ['Coordinates must be numbers.'] };
  const edits: ByteEdit[] = [];
  pos.forEach((v, i) => {
    const span = entry.positionSpans[i]!;
    if (v === entry.position[i]) return;
    // keep the decimal places the file uses for this number
    const d = entry.decimalPlaces[i]!;
    const fixed = v.toFixed(d);
    const text = Number(fixed) === v ? fixed : String(v);
    if (/e/i.test(text)) { errors.push('A coordinate is too large or too small to write plainly.'); return; }
    edits.push({ start: span.start, end: span.end, replacement: utf8(text) });
  });
  return errors.length ? { edits: [], errors } : { edits, errors };
}
