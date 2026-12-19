import { profileBytes, type FileProfile } from './profile';
import type { Issue, Span } from './types';

export interface JsonToken extends Span {
  kind: 'bom' | 'ws' | 'punct' | 'string' | 'number' | 'literal';
}
export interface JsonMember {
  key: string;
  keyStart: number; // includes the opening quote
  keyEnd: number; // includes the closing quote
  value: JsonNode;
}
export interface JsonNode extends Span {
  kind: 'object' | 'array' | 'string' | 'number' | 'true' | 'false' | 'null';
  members?: JsonMember[];
  items?: JsonNode[];
}
export interface JsonResult {
  ok: boolean;
  tokens: JsonToken[];
  root?: JsonNode;
  issues: Issue[];
  profile: FileProfile;
}

class Stop extends Error {}
const MAX_DEPTH = 512;

/**
 * Strict JSON tokenizer/parser that keeps byte spans (and so the exact number text such as -1.0 or
 * 10511.400390625). Comments, trailing commas, single quotes and duplicate keys are reported as issues:
 * the file is then "unsafe" and read-only.
 */
export function parseJson(buf: Uint8Array): JsonResult {
  const profile = profileBytes(buf);
  const issues: Issue[] = [...profile.issues];
  const tokens: JsonToken[] = [];
  if (!profile.encodingOk) return { ok: false, tokens, issues, profile };
  const dec = new TextDecoder('utf-8');
  let pos = profile.bodyStart;
  if (profile.hasBom) tokens.push({ kind: 'bom', start: 0, end: 3 });

  const fail = (code: Issue['code'], message: string, offset: number): never => {
    issues.push({ code, message, offset });
    throw new Stop();
  };
  const ws = () => {
    const s = pos;
    while (pos < buf.length && (buf[pos] === 32 || buf[pos] === 9 || buf[pos] === 10 || buf[pos] === 13)) pos++;
    if (pos > s) tokens.push({ kind: 'ws', start: s, end: pos });
  };
  const punct = () => {
    tokens.push({ kind: 'punct', start: pos, end: pos + 1 });
    pos++;
  };
  const isDigit = (c: number | undefined) => c !== undefined && c >= 48 && c <= 57;
  const isHex = (c: number | undefined) =>
    c !== undefined && ((c >= 48 && c <= 57) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102));

  const str = (): { start: number; end: number } => {
    const s = pos;
    pos++; // opening quote
    for (;;) {
      const c = buf[pos];
      if (c === undefined) return fail('syntax', 'Unterminated string.', s);
      if (c === 0x22) { pos++; break; }
      if (c < 0x20) return fail('syntax', 'Control character in string.', pos);
      if (c === 0x5c) {
        const n = buf[pos + 1];
        if (n === 0x75) {
          if (!(isHex(buf[pos + 2]) && isHex(buf[pos + 3]) && isHex(buf[pos + 4]) && isHex(buf[pos + 5]))) return fail('syntax', 'Bad \\u escape.', pos);
          pos += 6;
        } else if (n !== undefined && '"\\/bfnrt'.includes(String.fromCharCode(n))) pos += 2;
        else return fail('syntax', 'Bad escape in string.', pos);
      } else pos++;
    }
    tokens.push({ kind: 'string', start: s, end: pos });
    return { start: s, end: pos };
  };

  const value = (depth: number): JsonNode => {
    if (depth > MAX_DEPTH) return fail('syntax', 'Nesting is too deep.', pos);
    const c = buf[pos];
    if (c === 0x7b) {
      const start = pos;
      punct();
      const members: JsonMember[] = [];
      const seen = new Set<string>();
      ws();
      if (buf[pos] === 0x7d) { punct(); return { kind: 'object', start, end: pos, members }; }
      for (;;) {
        ws();
        if (buf[pos] !== 0x22) return fail('syntax', 'Expected a quoted key.', pos);
        const k = str();
        let key: string;
        try { key = JSON.parse(dec.decode(buf.subarray(k.start, k.end))) as string; }
        catch { return fail('syntax', 'Invalid key string.', k.start); }
        if (seen.has(key)) issues.push({ code: 'duplicate-key', message: `Duplicate key "${key}".`, offset: k.start });
        seen.add(key);
        ws();
        if (buf[pos] !== 0x3a) return fail('syntax', 'Expected ":".', pos);
        punct();
        ws();
        const v = value(depth + 1);
        members.push({ key, keyStart: k.start, keyEnd: k.end, value: v });
        ws();
        if (buf[pos] === 0x2c) { punct(); continue; }
        if (buf[pos] === 0x7d) { punct(); break; }
        return fail('syntax', 'Expected "," or "}".', pos);
      }
      return { kind: 'object', start, end: pos, members };
    }
    if (c === 0x5b) {
      const start = pos;
      punct();
      const items: JsonNode[] = [];
      ws();
      if (buf[pos] === 0x5d) { punct(); return { kind: 'array', start, end: pos, items }; }
      for (;;) {
        ws();
        items.push(value(depth + 1));
        ws();
        if (buf[pos] === 0x2c) { punct(); continue; }
        if (buf[pos] === 0x5d) { punct(); break; }
        return fail('syntax', 'Expected "," or "]".', pos);
      }
      return { kind: 'array', start, end: pos, items };
    }
    if (c === 0x22) {
      const s = str();
      return { kind: 'string', start: s.start, end: s.end };
    }
    if (c === 0x2d || isDigit(c)) {
      const s = pos;
      if (buf[pos] === 0x2d) pos++;
      if (buf[pos] === 0x30) pos++;
      else if (isDigit(buf[pos])) while (isDigit(buf[pos])) pos++;
      else return fail('syntax', 'Invalid number.', s);
      if (isDigit(buf[pos])) return fail('syntax', 'Leading zero in number.', s);
      if (buf[pos] === 0x2e) {
        pos++;
        if (!isDigit(buf[pos])) return fail('syntax', 'Invalid number.', s);
        while (isDigit(buf[pos])) pos++;
      }
      if (buf[pos] === 0x65 || buf[pos] === 0x45) {
        pos++;
        if (buf[pos] === 0x2b || buf[pos] === 0x2d) pos++;
        if (!isDigit(buf[pos])) return fail('syntax', 'Invalid number.', s);
        while (isDigit(buf[pos])) pos++;
      }
      tokens.push({ kind: 'number', start: s, end: pos });
      return { kind: 'number', start: s, end: pos };
    }
    for (const [lit, kind] of [['true', 'true'], ['false', 'false'], ['null', 'null']] as const) {
      if (dec.decode(buf.subarray(pos, pos + lit.length)) === lit) {
        const s = pos;
        pos += lit.length;
        if (isNameLike(buf[pos])) return fail('syntax', 'Invalid literal.', s);
        tokens.push({ kind: 'literal', start: s, end: pos });
        return { kind, start: s, end: pos };
      }
    }
    return fail('syntax', 'Unexpected character (comments, single quotes and other non-JSON syntax are not supported).', pos);
  };
  const isNameLike = (c: number | undefined) =>
    c !== undefined && ((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95);

  let root: JsonNode | undefined;
  try {
    ws();
    if (pos >= buf.length) fail('empty', 'The file has no JSON value.', pos);
    root = value(0);
    ws();
    if (pos < buf.length) fail('syntax', 'Unexpected content after the JSON value.', pos);
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    root = undefined;
  }
  return { ok: issues.length === 0 && root !== undefined, tokens, root, issues, profile };
}

/** Convert a span tree back to a JS value (used as the oracle in tests). */
export function jsonNodeToValue(buf: Uint8Array, n: JsonNode): unknown {
  const dec = new TextDecoder('utf-8');
  const raw = () => dec.decode(buf.subarray(n.start, n.end));
  switch (n.kind) {
    case 'object': return Object.fromEntries((n.members ?? []).map((m) => [m.key, jsonNodeToValue(buf, m.value)]));
    case 'array': return (n.items ?? []).map((i) => jsonNodeToValue(buf, i));
    case 'string': return JSON.parse(raw()) as string;
    case 'number': return Number(raw());
    case 'true': return true;
    case 'false': return false;
    case 'null': return null;
  }
}
