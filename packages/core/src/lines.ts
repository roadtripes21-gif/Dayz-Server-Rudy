import { profileBytes, type FileProfile } from './profile';
import type { Issue, Span } from './types';

export interface LineToken extends Span {
  kind: 'bom' | 'line' | 'eol';
}
export interface LinesResult {
  ok: boolean;
  tokens: LineToken[];
  /** Content spans of each line, excluding its line ending. */
  lines: Span[];
  issues: Issue[];
  profile: FileProfile;
}

/** Tokenizer for line-based files such as Expansion's traders.map. Tiles the buffer, keeping every line ending. */
export function tokenizeLines(buf: Uint8Array): LinesResult {
  const profile = profileBytes(buf);
  const issues: Issue[] = [...profile.issues];
  const tokens: LineToken[] = [];
  const lines: Span[] = [];
  if (!profile.encodingOk) return { ok: false, tokens, lines, issues, profile };
  let pos = profile.bodyStart;
  if (profile.hasBom) tokens.push({ kind: 'bom', start: 0, end: 3 });
  while (pos < buf.length) {
    let e = pos;
    while (e < buf.length && buf[e] !== 10 && buf[e] !== 13) e++;
    if (e > pos) {
      tokens.push({ kind: 'line', start: pos, end: e });
      lines.push({ start: pos, end: e });
    }
    if (e >= buf.length) { pos = e; break; }
    const eolEnd = buf[e] === 13 && buf[e + 1] === 10 ? e + 2 : e + 1;
    tokens.push({ kind: 'eol', start: e, end: eolEnd });
    pos = eolEnd;
  }
  return { ok: issues.length === 0, tokens, lines, issues, profile };
}
