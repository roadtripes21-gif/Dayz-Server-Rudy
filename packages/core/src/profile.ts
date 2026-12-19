import { createHash } from 'node:crypto';
import type { Issue } from './types';

export type EolStyle = 'none' | 'lf' | 'crlf' | 'mixed';
export type IndentInfo =
  | { style: 'none' }
  | { style: 'tabs' }
  | { style: 'mixed' }
  | { style: 'spaces'; unit: number };
export type DetectedFormat = 'xml' | 'json' | 'pipe-lines' | 'binary' | 'unknown';

export interface FileProfile {
  byteLength: number;
  sha256: string;
  hasBom: boolean;
  /** Byte offset where content starts (3 when a UTF-8 BOM is present). */
  bodyStart: number;
  eol: EolStyle;
  finalNewline: boolean;
  indent: IndentInfo;
  encodingOk: boolean;
  issues: Issue[];
}

export function sha256Hex(buf: Uint8Array): string {
  return createHash('sha256').update(buf).digest('hex');
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

export function profileBytes(buf: Uint8Array): FileProfile {
  const issues: Issue[] = [];
  const hasBom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
  const bodyStart = hasBom ? 3 : 0;

  let encodingOk = true;
  const utf16 = buf.length >= 2 && ((buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff));
  if (utf16) {
    encodingOk = false;
    issues.push({ code: 'unsupported-encoding', message: 'The file is UTF-16; only UTF-8 is supported.', offset: 0 });
  } else {
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch {
      encodingOk = false;
      issues.push({ code: 'invalid-utf8', message: 'The file is not valid UTF-8.' });
    }
  }

  let crlf = 0;
  let bareLf = 0;
  let bareCr = 0;
  for (let i = 0; i < buf.length; i++) {
    const c = buf[i];
    if (c === 13) {
      if (buf[i + 1] === 10) {
        crlf++;
        i++;
      } else bareCr++;
    } else if (c === 10) bareLf++;
  }
  let eol: EolStyle = 'none';
  if (bareCr > 0 || (crlf > 0 && bareLf > 0)) {
    eol = 'mixed';
    issues.push({ code: 'mixed-eol', message: 'The file mixes line-ending styles (or has bare CR characters).' });
  } else if (crlf > 0) eol = 'crlf';
  else if (bareLf > 0) eol = 'lf';

  // Indentation: look at the leading whitespace of non-blank lines.
  let sawTab = false;
  let sawSpace = false;
  let mixedLine = false;
  let unit = 0;
  let lineStart = bodyStart;
  for (let i = bodyStart; i <= buf.length; i++) {
    if (i === buf.length || buf[i] === 10) {
      let j = lineStart;
      let sp = 0;
      let tb = 0;
      while (j < i && (buf[j] === 32 || buf[j] === 9)) {
        if (buf[j] === 32) sp++;
        else tb++;
        j++;
      }
      const blank = j >= i || (buf[j] === 13 && j + 1 >= i);
      if (!blank && (sp > 0 || tb > 0)) {
        if (sp > 0 && tb > 0) mixedLine = true;
        if (tb > 0) sawTab = true;
        if (sp > 0) {
          sawSpace = true;
          unit = unit === 0 ? sp : gcd(unit, sp);
        }
      }
      lineStart = i + 1;
    }
  }
  let indent: IndentInfo = { style: 'none' };
  if (mixedLine || (sawTab && sawSpace)) indent = { style: 'mixed' };
  else if (sawTab) indent = { style: 'tabs' };
  else if (sawSpace) indent = { style: 'spaces', unit };

  return {
    byteLength: buf.length,
    sha256: sha256Hex(buf),
    hasBom,
    bodyStart,
    eol,
    finalNewline: buf.length > 0 && buf[buf.length - 1] === 10,
    indent,
    encodingOk,
    issues,
  };
}

/** Detect the file format from its content (GR-099), never from its extension. */
export function detectFormat(buf: Uint8Array): DetectedFormat {
  for (let i = 0; i < buf.length; i++) if (buf[i] === 0) return 'binary';
  let p = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf ? 3 : 0;
  while (p < buf.length && (buf[p] === 32 || buf[p] === 9 || buf[p] === 10 || buf[p] === 13)) p++;
  if (p >= buf.length) return 'unknown';
  const c = buf[p];
  if (c === 0x3c) return 'xml';
  if (c === 0x7b || c === 0x5b) return 'json';
  // pipe-delimited lines: every non-blank line contains a pipe
  let nonBlank = 0;
  let lineStart = p;
  for (let i = p; i <= buf.length; i++) {
    if (i === buf.length || buf[i] === 10) {
      let end = i;
      if (end > lineStart && buf[end - 1] === 13) end--;
      if (end > lineStart) {
        nonBlank++;
        let pipe = false;
        for (let k = lineStart; k < end; k++) if (buf[k] === 0x7c) { pipe = true; break; }
        if (!pipe) return 'unknown';
      }
      lineStart = i + 1;
    }
  }
  return nonBlank > 0 ? 'pipe-lines' : 'unknown';
}
