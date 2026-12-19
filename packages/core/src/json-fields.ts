import { parseJson, type JsonNode, type JsonMember, type JsonResult } from './json';
import type { ByteEdit } from './edit';
import { utf8 } from './edit';

export interface NumRef {
  value: number;
  start: number;
  end: number;
  lexeme: string;
}

export const dec = (buf: Uint8Array, s: number, e: number): string => new TextDecoder('utf-8').decode(buf.subarray(s, e));

export function member(node: JsonNode | undefined, key: string): JsonMember | undefined {
  return node?.kind === 'object' ? node.members!.find((m) => m.key === key) : undefined;
}

export function numRef(buf: Uint8Array, node: JsonNode | undefined): NumRef | undefined {
  if (!node || node.kind !== 'number') return undefined;
  const lexeme = dec(buf, node.start, node.end);
  return { value: Number(lexeme), start: node.start, end: node.end, lexeme };
}

export const isIntegerLexeme = (l: string): boolean => /^-?\d+$/.test(l);

/**
 * Format a number in the same style as the lexeme it replaces: a float-style lexeme ("75.0", "-1.0")
 * stays float style ("65.0"); an integer-style lexeme stays integer style.
 */
export function formatNumberLike(oldLexeme: string, value: number): string {
  if (!Number.isFinite(value)) throw new RangeError('The value must be a finite number.');
  if (/[.eE]/.test(oldLexeme)) {
    const s = String(value);
    if (/e/i.test(s)) throw new RangeError('The value is too large or too small to write plainly.');
    return s.includes('.') ? s : `${s}.0`;
  }
  if (!Number.isSafeInteger(value)) throw new RangeError('The value must be a whole number.');
  return String(value);
}

export const numberEdit = (ref: NumRef, value: number): ByteEdit => ({
  start: ref.start,
  end: ref.end,
  replacement: utf8(formatNumberLike(ref.lexeme, value)),
});

/** Parse JSON and check m_Version is exactly the verified one (GR-028). */
export function parseVersioned(buf: Uint8Array, version: number, label: string): JsonResult {
  const r = parseJson(buf);
  if (!r.ok || !r.root) return r;
  const v = numRef(buf, member(r.root, 'm_Version')?.value);
  if (r.root.kind !== 'object') {
    r.issues.push({ code: 'unsupported-schema', message: `${label}: the file is not a JSON object.` });
  } else if (!v || v.value !== version || !isIntegerLexeme(v.lexeme)) {
    r.issues.push({ code: 'unsupported-schema', message: `${label}: m_Version ${v ? v.lexeme : '(missing)'} is not the verified version ${version}; the file is read-only.` });
  }
  r.ok = r.issues.length === 0;
  return r;
}
