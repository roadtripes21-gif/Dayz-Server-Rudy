// Tells whether a file Studio read before is still the same one, so that an answer worked out from it is never kept longer than the file itself.
import { readFileSync, statSync } from 'node:fs';
import { sha256Hex } from '@studio/core';

const NONE = 'none';
/** For a large file. Its size and the time it was changed are not enough: copying another file over it can keep both. When its entry on the disk last changed cannot be set by a program that copies. */
export const fileStamp = (path: string | undefined): string => { try { const s = path ? statSync(path) : null; return s ? `${s.ino} ${s.size} ${s.mtimeMs} ${s.ctimeMs}` : NONE; } catch { return NONE; } };
export const isThere = (path: string | undefined): boolean => fileStamp(path) !== NONE;
/** For a file that is quick to read: what it says. */
export const contentStamp = (path: string | undefined): string => { try { return path ? sha256Hex(readFileSync(path)) : NONE; } catch (e) { return (e as NodeJS.ErrnoException).code ?? NONE; } };
