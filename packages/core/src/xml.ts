import { profileBytes, type FileProfile } from './profile';
import type { Issue, Span } from './types';

export interface XmlAttr {
  name: string;
  nameStart: number;
  /** Value span, excluding the quotes. */
  valueStart: number;
  valueEnd: number;
}
export interface XmlToken extends Span {
  kind: 'bom' | 'decl' | 'comment' | 'start' | 'end' | 'text';
  name?: string;
  selfClosing?: boolean;
  attrs?: XmlAttr[];
}
export interface XmlResult {
  ok: boolean;
  tokens: XmlToken[];
  issues: Issue[];
  profile: FileProfile;
}

const isWs = (c: number | undefined) => c === 32 || c === 9 || c === 10 || c === 13;
/** Nothing but the white space of XML: a space, a tab or a line break. Any other sign is text, also one that looks empty, such as a non-breaking space (F-554). */
export const onlySpace = (buf: Uint8Array, from: number, to: number): boolean => { for (let i = from; i < to; i++) if (!isWs(buf[i])) return false; return true; };
const isNameStart = (c: number | undefined) =>
  c !== undefined && ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 58 || c >= 0x80);
const isNameChar = (c: number | undefined) =>
  isNameStart(c) || (c !== undefined && ((c >= 48 && c <= 57) || c === 45 || c === 46));

/**
 * Tokenizer for the XML subset used by DayZ economy files. It never rewrites anything: tokens are
 * byte spans that tile the whole buffer. Anything outside the supported subset (CDATA, DOCTYPE,
 * processing instructions other than the declaration, non UTF-8 encodings, malformed markup) is reported
 * as an issue and the file is "unsafe" (ok = false).
 */
export function tokenizeXml(buf: Uint8Array): XmlResult {
  const profile = profileBytes(buf);
  const issues: Issue[] = [...profile.issues];
  const tokens: XmlToken[] = [];
  const dec = new TextDecoder('utf-8');
  const text = (s: number, e: number) => dec.decode(buf.subarray(s, e));
  const fail = (code: Issue['code'], message: string, offset: number) => {
    issues.push({ code, message, offset });
    return { ok: false, tokens, issues, profile };
  };
  if (!profile.encodingOk) return { ok: false, tokens, issues, profile };

  let pos = profile.bodyStart;
  if (profile.hasBom) tokens.push({ kind: 'bom', start: 0, end: 3 });
  const stack: string[] = [];
  let rootSeen = false;
  let rootClosed = false;

  while (pos < buf.length) {
    if (buf[pos] !== 0x3c) {
      let e = pos;
      while (e < buf.length && buf[e] !== 0x3c) e++;
      if (stack.length === 0) {
        for (let k = pos; k < e; k++) if (!isWs(buf[k])) return fail('syntax', 'Text outside the root element.', k);
      }
      tokens.push({ kind: 'text', start: pos, end: e });
      pos = e;
      continue;
    }
    const n1 = buf[pos + 1];
    if (n1 === 0x3f) {
      // <? ... ?>
      let e = pos + 2;
      while (e + 1 < buf.length && !(buf[e] === 0x3f && buf[e + 1] === 0x3e)) e++;
      if (e + 1 >= buf.length) return fail('syntax', 'Unterminated processing instruction.', pos);
      const body = text(pos + 2, e);
      if (!/^xml(\s|$)/.test(body) || rootSeen || tokens.some((t) => t.kind === 'decl')) {
        return fail('unsupported-xml-construct', 'Processing instructions other than the XML declaration are not supported.', pos);
      }
      const m = /encoding\s*=\s*["']([^"']+)["']/i.exec(body);
      if (m && !/^utf-?8$/i.test(m[1]!)) {
        return fail('unsupported-encoding', `The declared encoding "${m[1]}" is not supported (only UTF-8).`, pos);
      }
      tokens.push({ kind: 'decl', start: pos, end: e + 2 });
      pos = e + 2;
      continue;
    }
    if (n1 === 0x21) {
      if (buf[pos + 2] === 0x2d && buf[pos + 3] === 0x2d) {
        let e = pos + 4;
        while (e + 2 < buf.length && !(buf[e] === 0x2d && buf[e + 1] === 0x2d && buf[e + 2] === 0x3e)) e++;
        if (e + 2 >= buf.length) return fail('syntax', 'Unterminated comment.', pos);
        tokens.push({ kind: 'comment', start: pos, end: e + 3 });
        pos = e + 3;
        continue;
      }
      return fail('unsupported-xml-construct', 'CDATA sections and DOCTYPE declarations are not supported.', pos);
    }
    if (n1 === 0x2f) {
      let e = pos + 2;
      if (!isNameStart(buf[e])) return fail('syntax', 'Malformed end tag.', pos);
      const ns = e;
      while (isNameChar(buf[e])) e++;
      const name = text(ns, e);
      while (isWs(buf[e])) e++;
      if (buf[e] !== 0x3e) return fail('syntax', 'Malformed end tag.', pos);
      if (stack.pop() !== name) return fail('syntax', `Mismatched end tag </${name}>.`, pos);
      tokens.push({ kind: 'end', start: pos, end: e + 1, name });
      if (stack.length === 0) rootClosed = true;
      pos = e + 1;
      continue;
    }
    // start tag
    let e = pos + 1;
    if (!isNameStart(buf[e])) return fail('syntax', 'Malformed start tag.', pos);
    const ns = e;
    while (isNameChar(buf[e])) e++;
    const name = text(ns, e);
    const attrs: XmlAttr[] = [];
    let selfClosing = false;
    for (;;) {
      const hadWs = isWs(buf[e]);
      while (isWs(buf[e])) e++;
      const c = buf[e];
      if (c === undefined) return fail('syntax', 'Unterminated start tag.', pos);
      if (c === 0x3e) { e++; break; }
      if (c === 0x2f && buf[e + 1] === 0x3e) { selfClosing = true; e += 2; break; }
      if (!hadWs || !isNameStart(c)) return fail('syntax', 'Malformed attribute list.', e);
      const as = e;
      while (isNameChar(buf[e])) e++;
      const aname = text(as, e);
      while (isWs(buf[e])) e++;
      if (buf[e] !== 0x3d) return fail('syntax', `Attribute "${aname}" has no value.`, e);
      e++;
      while (isWs(buf[e])) e++;
      const q = buf[e];
      if (q !== 0x22 && q !== 0x27) return fail('syntax', `Attribute "${aname}" value is not quoted.`, e);
      e++;
      const vs = e;
      while (e < buf.length && buf[e] !== q) {
        if (buf[e] === 0x3c) return fail('syntax', 'Unescaped < in an attribute value.', e);
        e++;
      }
      if (e >= buf.length) return fail('syntax', 'Unterminated attribute value.', vs);
      attrs.push({ name: aname, nameStart: as, valueStart: vs, valueEnd: e });
      e++;
    }
    if (rootClosed) return fail('syntax', 'More than one root element.', pos);
    rootSeen = true;
    tokens.push({ kind: 'start', start: pos, end: e, name, selfClosing, attrs });
    if (selfClosing) {
      if (stack.length === 0) rootClosed = true;
    } else stack.push(name);
    pos = e;
  }
  if (stack.length > 0) return fail('syntax', `Unclosed element <${stack[stack.length - 1]}>.`, buf.length);
  if (!rootSeen) return fail('empty', 'No root element.', 0);
  return { ok: issues.length === 0, tokens, issues, profile };
}
