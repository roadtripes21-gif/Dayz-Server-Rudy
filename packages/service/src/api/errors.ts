export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); this.name = 'ApiError'; }
}
export const bad = (m: string, code = 'bad-request') => new ApiError(400, code, m);
export const notFound = (m: string) => new ApiError(404, 'not-found', m);
/** A file that is there, and that Studio could not look into just now: another program holds it, or Windows does not allow it. That says nothing about the file, so nobody may take it for "gone" or "changed" (F-685). */
export class CouldNotLook extends ApiError {
  constructor(public path: string, message: string) { super(404, 'not-found', message); }
}
/** Windows and Linux say so with one of these; any other fault is about what is on the disk, like a folder in the place of a file. */
const HELD = new Set(['EBUSY', 'EPERM', 'EACCES', 'EMFILE', 'ENFILE', 'EAGAIN', 'EIO', 'UNKNOWN']);
export const isHeld = (code: string | undefined): boolean => code !== undefined && HELD.has(code);
/** Was this only a look that did not succeed? Then the file it was about, or null when that is not known. Undefined: it is an answer. */
export function couldNotLook(e: unknown): string | null | undefined {
  if (e instanceof CouldNotLook) return e.path;
  return isHeld((e as NodeJS.ErrnoException | undefined)?.code) ? null : undefined;
}
export const conflict = (code: string, m: string) => new ApiError(409, code, m);
export const unprocessable = (code: string, m: string) => new ApiError(422, code, m);
/** F-176: only a real overlap or a file that no longer fits the edits is a conflict; any other number problem says what it is. */
export function rangeErrorToApi(e: RangeError): ApiError {
  if (/^Edits overlap|^Edit out of range/.test(e.message)) return new ApiError(409, 'conflict', `Two changes overlap and cannot both be applied: ${e.message}`);
  return new ApiError(422, 'invalid', e.message);
}
