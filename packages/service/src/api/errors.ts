export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); this.name = 'ApiError'; }
}
export const bad = (m: string, code = 'bad-request') => new ApiError(400, code, m);
export const notFound = (m: string) => new ApiError(404, 'not-found', m);
export const conflict = (code: string, m: string) => new ApiError(409, code, m);
export const unprocessable = (code: string, m: string) => new ApiError(422, code, m);
/** F-176: only a real overlap or a file that no longer fits the edits is a conflict; any other number problem says what it is. */
export function rangeErrorToApi(e: RangeError): ApiError {
  if (/^Edits overlap|^Edit out of range/.test(e.message)) return new ApiError(409, 'conflict', `Two changes overlap and cannot both be applied: ${e.message}`);
  return new ApiError(422, 'invalid', e.message);
}
