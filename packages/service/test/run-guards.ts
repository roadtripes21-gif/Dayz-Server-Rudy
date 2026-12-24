// Step P2 (automatic checks 1 and 2): started by global-setup.ts for every test run, finished by its teardown.
//   1. No-write: hashes server-copy/ and studio/item-facts.sqlite before the run and again after it; any difference fails the run.
//   2. Test-count baseline: on a FULL run (no file or name filter, not watch mode, not --changed or --related, not a shard) compares the finished results with
//      docs/records/test-baseline.json and fails the run when tests were lost, skipped without being listed, or failed; also fails when a test file contains .only( .
// A failure is reported on stderr, sets exit code 1 and throws (Vitest then ends with exit code 1; both are proved in automatic-checks-run.test.ts).
// On GitHub everything this run prints is thrown away (X-5), so what these checks found is also written, in a form fit for a public log, to the file named in STUDIO_GUARDS (scripts/github-tests.mjs).
// What these checks do not catch is written at the top of scripts/checks/no-write.mjs and scripts/checks/test-baseline.mjs.
import type { TestProject } from 'vitest/node';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { publicProblem } from '../../../scripts/checks/public-log.mjs';
import { trySnapshot, differences } from '../../../scripts/checks/no-write.mjs';
import { compareBaseline, fromModules, findOnly, testSourceFiles, type Baseline } from '../../../scripts/checks/test-baseline.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));

/** True when this run covers the whole suite, so its counts can be compared with the baseline. */
export function isFullRun(project: TestProject): boolean {
  const cfg = (project.vitest as unknown as { config: Record<string, unknown> }).config;
  const positional = process.argv.slice(2).filter((a, i, all) => !a.startsWith('-') && a !== 'run' && !(i > 0 && /^-(t|-testNamePattern|-project|-reporter|-config|c|-outputFile|-shard)$/.test(all[i - 1] ?? '')));
  const filters = Array.isArray(cfg._cliFilters) ? (cfg._cliFilters as unknown[]) : positional; // _cliFilters is internal to Vitest; the command line is the fallback
  const related = cfg.related as unknown[] | undefined;
  const include = Array.isArray(cfg.include) ? (cfg.include as unknown[]).map(String) : [];
  if (include.length && include.some((g) => g.startsWith('packages/ui/browser'))) return false; // the browser suite (vitest.browser.config.ts) is a different, smaller run: the baseline covers the main suite only
  return cfg.run === true && cfg.watch !== true && !filters.length && !cfg.changed && !(related && related.length) && !cfg.shard && !cfg.testNamePattern;
}

/** Takes the "before" snapshot now (synchronously) and returns the function that judges the run; global-setup.ts calls it from its teardown. */
export function startGuards(project: TestProject): () => Promise<void> {
  const found = process.env.STUDIO_GUARDS; delete process.env.STUDIO_GUARDS; // a test that starts a test run of its own must not write there
  const before = trySnapshot(root);
  return async () => {
    const problems: string[] = []; const notes: string[] = [];
    if (before.problem) problems.push(before.problem);
    const after = trySnapshot(root);
    if (after.problem && after.problem !== before.problem) problems.push(after.problem);
    if (before.snap && after.snap) problems.push(...differences(before.snap, after.snap));
    const vitest = (project as { vitest?: { state?: { getTestModules?: () => unknown[] } } }).vitest;
    if (vitest?.state?.getTestModules && isFullRun(project)) { // a stand-in project (a unit test of the setup itself) has no results to judge
      const file = join(root, 'docs', 'records', 'test-baseline.json');
      if (!existsSync(file)) problems.push('docs/records/test-baseline.json is missing: the test-count baseline cannot be checked.');
      else try {
        const res = compareBaseline(JSON.parse(readFileSync(file, 'utf8')) as Baseline, fromModules(vitest.state.getTestModules(), root));
        problems.push(...res.problems);
        notes.push(...res.notes); for (const n of res.notes) console.warn(`test baseline: ${n}`);
        for (const f of findOnly(testSourceFiles(root))) problems.push(`.only( found in ${f}: it silently leaves the other tests out.`);
      } catch (e) { problems.push(`docs/records/test-baseline.json could not be compared: ${e instanceof Error ? e.message : String(e)}`); }
    }
    if (found) writeFileSync(found, JSON.stringify({ problems: problems.map(publicProblem), notes: notes.map(publicProblem) }));
    if (problems.length) {
      const text = `AUTOMATIC CHECKS FAILED (step P2, docs/records/review-routine.md):\n${problems.map((p) => `  - ${p}`).join('\n')}`;
      console.error(text); process.exitCode = 1; throw new Error(text);
    }
  };
}
