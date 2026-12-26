// Tells whether a file Studio read before is still the same one, so that an answer worked out from it is never kept longer than the file itself.
import { readFileSync, statSync } from 'node:fs';
import { sha256Hex } from '@studio/core';

const NONE = 'none';
/** For a large file. Its size and the time it was changed are not enough: copying another file over it can keep both. When its entry on the disk last changed is not among the things a copy brings along. */
export const fileStamp = (path: string | undefined): string => { try { const s = path ? statSync(path) : null; return s ? `${s.ino} ${s.size} ${s.mtimeMs} ${s.ctimeMs}` : NONE; } catch { return NONE; } };
export const isThere = (path: string | undefined): boolean => fileStamp(path) !== NONE;
const last = new Map<string, { file: string; said: string }>();
/** For a file that is quick to read: what it says. While another program (OneDrive, an antivirus) keeps it locked for a moment, that is what it said last, as long as it was not changed. */
export function contentStamp(path: string | undefined): string {
  if (!path) return NONE; const file = fileStamp(path);
  try { const said = sha256Hex(readFileSync(path)); last.set(path, { file, said }); return said; } catch (e) { const was = last.get(path); return file !== NONE && was?.file === file ? was.said : (e as NodeJS.ErrnoException).code ?? NONE; }
}
