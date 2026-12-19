// Shared settings for the Stage 1 property tests (tooling, D-027). Test-only; nothing here is used by Studio itself.
// Every property runs with a FIXED seed and a bounded number of cases, so a failure can be repeated exactly:
// fast-check prints the seed, the path and the shortest failing example, and the same seed gives the same cases again.
// To explore with other cases, run once with  PROPERTY_SEED=<number> PROPERTY_RUNS=<cases> npx vitest run <file>  (the defaults stay fixed and small).
import fc from 'fast-check';
import { performance } from 'node:perf_hooks';

export const SEED = process.env.PROPERTY_SEED ? Number(process.env.PROPERTY_SEED) : 20261212;
/** Cases per property. Small on purpose: the whole property suite adds only a few seconds. */
export const RUNS = 200;
/** One case must finish within this many milliseconds (generous, because the full suite runs many test files at once).
 *  Measured AFTER the case returns: it catches a slow case, but it cannot interrupt synchronous code that never returns (that would hang the test worker). */
export const CASE_LIMIT_MS = 5000;

export const params = (numRuns = RUNS): fc.Parameters<unknown> => ({ seed: SEED, numRuns: process.env.PROPERTY_RUNS ? Number(process.env.PROPERTY_RUNS) : numRuns, endOnFailure: false });

/** Runs `fn` and fails the case if it throws anything that is not one of `allowed`, or takes longer than the limit. Returns the value, or the allowed error. */
export function attempt<T>(fn: () => T, allowed: (abstract new (...a: never[]) => Error)[]): { ok: true; value: T } | { ok: false; error: Error } {
  const t0 = performance.now();
  let out: { ok: true; value: T } | { ok: false; error: Error };
  try { out = { ok: true, value: fn() }; }
  catch (e) {
    if (e instanceof Error && allowed.some((c) => e instanceof c)) out = { ok: false, error: e };
    else throw new Error(`unexpected error type: ${e instanceof Error ? `${e.constructor.name}: ${e.message}` : String(e)}`, { cause: e });
  }
  const ms = performance.now() - t0;
  if (ms > CASE_LIMIT_MS) throw new Error(`one case took ${Math.round(ms)} ms (limit ${CASE_LIMIT_MS} ms): it ran away`);
  return out;
}
