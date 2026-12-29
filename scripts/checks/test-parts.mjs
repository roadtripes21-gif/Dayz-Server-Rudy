// The Windows test run on GitHub is split in parts, side by side on as many machines (owner's yes, 26 Dec 2026; more than two since 28 Dec 2026). This proves in each part that no test got lost between them.
// vitest.config.ts divides the test files (--shard) with divide() below, the same way on every machine. Each part RUNS its own files, and COUNTS the other parts' tests by
// loading them without running them (scripts/count-tests.mjs). Together they must hold every test file on disk exactly once, and no fewer files and tests than docs/records/test-baseline.json.
// That is the same comparison as in a run of everything. Whether the other part's tests pass, only that part can say: the check that GitHub requires is green only when all of them are (ci.yml).
// Each part works out by itself what the others run. So it also gives a code made from the whole division, and the last job is green only when all parts give the same one (divisionCode below).
// Failed tests, tests skipped without being listed and .only( are judged inside each part's own run (packages/service/test/run-guards.ts).
import { createHash } from 'node:crypto';
import { compareBaseline } from './test-baseline.mjs';

/**
 * Every file in exactly one part, and the parts about equally long: the slowest file first, each into the part that has the least to do so far.
 * The times (docs/records/test-times.json, in seconds on GitHub's Windows machine) only make it even. A file without a time, or with a wrong one, is still in one part, so the list may be old.
 * @param {string[]} files  names from the root of the project, with "/"   @param {unknown} times   @param {number} count  @returns {string[][]}
 */
export function divide(files, times, count) {
  const time = (f) => { const t = times && Object.hasOwn(times, f) ? times[f] : undefined; return Number.isFinite(t) && t > 0 ? t : 5; }; // most files need less than that
  const parts = Array.from({ length: count }, () => ({ total: 0, files: [] }));
  for (const f of [...files].sort((a, b) => time(b) - time(a) || (a < b ? -1 : a > b ? 1 : 0))) { const least = parts.reduce((x, y) => (y.total < x.total ? y : x)); least.files.push(f); least.total += time(f); }
  return parts.map((p) => p.files);
}

/** "1/2" is { index: 1, count: 2, others: ["2/2"] }. Nothing: the run is not split. Anything else is a mistake, and throws. */
export function readPart(text) {
  if (!text) return undefined;
  const m = /^([1-9])\/([2-9])$/.exec(text); const index = Number(m?.[1]), count = Number(m?.[2]);
  if (!m || index > count) throw new Error('STUDIO_TEST_PART must be a part such as 1/2.');
  return { index, count, others: Array.from({ length: count }, (_, i) => `${i + 1}/${count}`).filter((p) => p !== text) };
}

/**
 * X-13 (Codex, 29 Dec 2026): every part can be right by its own division, and a test can still be in none of them, when one machine divided the tests differently. So each part makes a code from which files are
 * in which part, with their number of tests: for itself what it really ran, for the others what it counted. The same code from every part means that each ran what all the others left to it.
 * @param {number} index  which part this is, from 1   @param {{ file: string, tests: number }[]} own   @param {{ files: { file: string, tests: number }[] }[]} others  in the order of the parts, without this one
 */
export function divisionCode(index, own, others) {
  const parts = others.map((o) => o.files); parts.splice(index - 1, 0, own);
  return createHash('sha256').update(JSON.stringify(parts.map((p) => p.map((f) => `${f.file} ${f.tests}`).sort()))).digest('hex').slice(0, 16);
}

/**
 * @param {{ testFiles: number, tests: number, allowedSkips?: unknown[] }} baseline  docs/records/test-baseline.json
 * @param {{ file: string, passed: number, tests: number }[]} own  what this part ran
 * @param {({ files: { file: string, tests: number, skipped: number, broke: boolean }[], unhandled: number } | undefined)[]} others  what scripts/count-tests.mjs wrote for each other part
 * @param {string[]} onDisk  every test file there is
 * Every sentence holds only counts and names of public test files: it is shown in the public log.
 */
export function judgeParts(baseline, own, others, onDisk) {
  if (others.some((o) => !o || o.unhandled || !o.files.length || o.files.some((f) => f.broke))) return { ok: false, files: own.length, tests: 0, notes: [], problems: ['the tests of the other parts could not be counted, so it is not certain that no test got lost'] };
  const all = [...own, ...others.flatMap((o) => o.files.map((f) => ({ file: f.file, tests: f.tests, passed: f.tests - f.skipped })))]; // "passed" of the other part: what will pass when that part is green
  const problems = []; const names = all.map((f) => f.file); const seen = new Set(names);
  const say = (list, what) => { if (list.length) problems.push(`${list.length} test file(s) ${what}: ${list.join(', ')}`); };
  say(onDisk.filter((f) => !seen.has(f)), 'in none of the parts'); say([...new Set(names.filter((f, i) => names.indexOf(f) !== i))], 'in more than one part'); say([...seen].filter((f) => !onDisk.includes(f)), 'in a part but not on disk');
  const tests = all.flatMap((f) => Array.from({ length: f.tests }, (_, i) => ({ file: f.file, name: '', state: i < f.passed ? 'passed' : 'not passed' })));
  const r = compareBaseline(baseline, { files: seen.size, tests });
  return { ok: !problems.length && r.ok, files: seen.size, tests: tests.length, notes: r.notes, problems: [...problems, ...r.problems] };
}
