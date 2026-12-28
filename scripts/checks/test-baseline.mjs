// Automatic check 2 (step P2, item 9.2): the number of tests must not fall, and nothing may be skipped without being listed.
// The baseline is docs/records/test-baseline.json. Raising or lowering it needs a deliberate commit that changes that file, which a reviewer sees.
//
// Run inside every full `npx vitest run` by packages/service/test/global-setup.ts (it reads the finished results and sets a failing exit code),
// or by hand on a vitest JSON report:  npx vitest run --reporter=json --outputFile=report.json ; node scripts/checks/test-baseline.mjs report.json
//
// WHAT IT CATCHES: the number of test files or of registered tests falling below the baseline (a deleted file or test, a test turned into a comment, a describe that
//   stopped registering its tests); a test that is skipped, todo, or left out by .only and is not on the allowlist; `.only(` left in a test file; a failed test.
// WHAT IT DOES NOT CATCH: a test whose assertions were weakened or removed (the test still passes); a test replaced by a different one (the count is the same);
//   a baseline that was lowered on purpose in the same commit (that shows in the diff, it is the reviewer's check); a filtered run (`vitest run <file>`), which is not
//   judged because only a full run can be compared; the browser suite (its own config and its own CI job; fewerTests() below counts it on GitHub); the count can rise without the baseline being raised (a notice is printed;
//   on GitHub fewerTests() below then compares with the branch the pull request goes into).
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/** A test is { file, name, state } with state 'passed' | 'failed' | 'skipped' | 'todo'. The run is { files, tests }. */
export function compareBaseline(baseline, run) {
  const problems = []; const notes = [];
  const count = (s) => run.tests.filter((t) => t.state === s).length;
  const failed = count('failed');
  if (failed) problems.push(`${failed} test(s) failed.`);
  if (run.files < baseline.testFiles) problems.push(`Only ${run.files} test files ran; the baseline has ${baseline.testFiles}. A test file was deleted, renamed or not collected. Raising or lowering the baseline is a deliberate edit of docs/records/test-baseline.json.`);
  if (run.tests.length < baseline.tests) problems.push(`Only ${run.tests.length} tests were registered; the baseline has ${baseline.tests}. A test was deleted or stopped registering.`);
  const allowed = new Set((baseline.allowedSkips ?? []).map((s) => `${s.file}::${s.name}`));
  for (const t of run.tests) if ((t.state === 'skipped' || t.state === 'todo') && !allowed.has(`${t.file}::${t.name}`)) problems.push(`Skipped or todo test not on the allowlist: ${t.file} > ${t.name}. Run it, or list it in docs/records/test-baseline.json with a reason.`);
  const passed = count('passed');
  const floor = baseline.tests - (baseline.allowedSkips ?? []).length;
  if (passed < floor) problems.push(`Only ${passed} tests passed; at least ${floor} must (baseline ${baseline.tests} tests minus ${(baseline.allowedSkips ?? []).length} allowed skips).`);
  if (run.tests.length > baseline.tests || run.files > baseline.testFiles) notes.push(`There are more tests than the baseline (${run.tests.length} tests in ${run.files} files, baseline ${baseline.tests} in ${baseline.testFiles}). Raise docs/records/test-baseline.json in a deliberate commit.`);
  return { ok: problems.length === 0, problems, notes };
}

/** The listed skips that did not occur (optional ones, such as the test that needs root, are fine) are not an error; this is for the report. */
export function unusedSkips(baseline, run) {
  const seen = new Set(run.tests.filter((t) => t.state === 'skipped' || t.state === 'todo').map((t) => `${t.file}::${t.name}`));
  return (baseline.allowedSkips ?? []).filter((s) => !seen.has(`${s.file}::${s.name}`));
}

/**
 * X-5 (Codex, 28 Dec 2026): the lowest number in the baseline falls behind when later pull requests add tests, and then as many can get lost unseen. So on GitHub scripts/github-tests.mjs also counts
 * the tests of the branch a pull request goes into, file by file (scripts/count-tests.mjs). A file with fewer tests than there is a problem, unless this pull request adds a line for it with a reason:
 *   "fewerTests": [{ "file": "packages/core/test/a.test.ts", "from": 12, "to": 10, "reason": "..." }]   in docs/records/test-baseline.json, which needs the owner's yes. A file that goes, or gets another name: "to": 0.
 * A line that the branch has already was used by an earlier pull request and allows nothing any more. More tests need no line.
 * The browser tests are compared the same way (F-625). NOT SEEN: a test replaced by another one in the same file, a test that checks less.
 * @param {{ files: { file: string, tests: number, broke: boolean }[] } | undefined} before  what scripts/count-tests.mjs wrote for that branch
 * @param {{ file: string, tests: number }[]} now  what this run had
 * @param {object[]} lines  "fewerTests" here   @param {object[]} used  "fewerTests" on that branch
 * Every sentence holds only counts and names of public test files: it is shown in the public log.
 */
export function fewerTests(before, now, lines = [], used = []) {
  if (!before?.files?.length) return { ok: false, tests: 0, files: 0, notes: [], problems: ['The tests of the branch this goes into could not be counted, so it is not certain that no test got lost.'] };
  const problems = []; const notes = []; const have = new Map(now.map((f) => [f.file, f.tests]));
  const same = (a, b) => ['file', 'from', 'to', 'reason'].every((k) => a[k] === b[k]);
  const fresh = lines.filter((l) => typeof l.reason === 'string' && l.reason.trim() && !used.some((u) => same(u, l)));
  for (const f of before.files) {
    const n = have.get(f.file) ?? 0;
    if (f.broke) notes.push(`${f.file} could not be counted on the branch this goes into, so nobody compared it.`);
    else if (n < f.tests) {
      if (fresh.some((l) => l.file === f.file && l.from === f.tests && l.to === n)) notes.push(`${f.file} has ${n} tests, ${f.tests} before: allowed by a new line in docs/records/test-baseline.json.`);
      else problems.push(`${f.file} has ${n} tests; on the branch this goes into it has ${f.tests}. Put them back, or, when they go on purpose, add a line to "fewerTests" in docs/records/test-baseline.json with "from": ${f.tests}, "to": ${n} and the reason (the owner's yes).`);
    }
  }
  return { ok: !problems.length, tests: before.files.reduce((n, f) => n + f.tests, 0), files: before.files.length, notes, problems };
}

/** `.only(` in a test file leaves the other tests silently out. */
export function findOnly(files) {
  const out = [];
  for (const [path, src] of files) if (/\b(?:it|test|describe|suite)\.only\s*\(|\b(?:fit|fdescribe)\s*\(/.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1'))) out.push(path);
  return out;
}
export function testSourceFiles(root) {
  const out = [];
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = join(d, e.name); if (e.isDirectory()) { if (e.name !== 'node_modules') walk(f); } else if (/\.test\.(ts|tsx)$/.test(e.name)) out.push([relative(root, f).replace(/\\/g, '/'), readFileSync(f, 'utf8')]); } };
  for (const p of readdirSync(join(root, 'packages'), { withFileTypes: true })) if (p.isDirectory()) { try { walk(join(root, 'packages', p.name, 'test')); } catch { /* no test folder */ } }
  return out;
}

/** From the finished results held by Vitest (vitest.state.getTestModules()). */
export function fromModules(modules, root) {
  const tests = [];
  for (const m of modules) {
    const file = relative(root, m.moduleId).replace(/\\/g, '/');
    for (const t of m.children.allTests()) {
      const r = t.result().state; // 'passed' | 'failed' | 'skipped' | 'pending'
      tests.push({ file, name: t.fullName, state: r === 'pending' ? 'todo' : r });
    }
  }
  return { files: modules.length, tests };
}
/** From a Vitest JSON report (--reporter=json). */
export function fromJsonReport(report, root) {
  const tests = [];
  for (const f of report.testResults ?? []) {
    const file = relative(root, f.name).replace(/\\/g, '/');
    for (const a of f.assertionResults ?? []) tests.push({ file, name: [...(a.ancestorTitles ?? []), a.title].join(' > '), state: a.status === 'pending' ? 'skipped' : a.status });
  }
  return { files: (report.testResults ?? []).length, tests };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = process.cwd();
  const baseline = JSON.parse(readFileSync(join(root, 'docs', 'records', 'test-baseline.json'), 'utf8'));
  const run = fromJsonReport(JSON.parse(readFileSync(process.argv[2], 'utf8')), root);
  const r = compareBaseline(baseline, run);
  for (const n of r.notes) console.log(`note: ${n}`);
  for (const p of r.problems) console.error(`FAIL: ${p}`);
  const only = findOnly(testSourceFiles(root)); for (const f of only) { console.error(`FAIL: .only( in ${f}`); r.ok = false; }
  process.exit(r.ok ? 0 : 1);
}
