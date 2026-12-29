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
//   judged because only a full run can be compared; the browser suite (its own config and its own CI job; goneTests() below counts it on GitHub); the count can rise without the baseline being raised (a notice is printed;
//   on GitHub goneTests() below then compares with the branch the pull request goes into).
import { createHash } from 'node:crypto';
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
 * X-5 (Codex, 28 Dec 2026): the lowest number in the baseline falls behind when later pull requests add tests, and then as many can get lost unseen; and a number does not see a test that was swapped for
 * another. So on GitHub scripts/github-tests.mjs also compares with the branch a pull request goes into, file by file and name by name, the browser tests too (F-625). A test of that branch that is not here is a
 * problem: taken out, renamed, or moved to another file. When it is on purpose, the pull request adds a line, which needs the owner's yes:
 *   "goneTests": [{ "file": "packages/core/test/a.test.ts", "gone": 2, "tests": "3f2a91c0", "reason": "..." }]   in docs/records/test-baseline.json
 * "tests" is a short code made from the names of exactly those tests, and which one it is among tests with the same words, so that a yes for one test never covers another; the log gives the line to copy. A line that the branch has already was used by an earlier pull request and allows nothing any more. New tests need no line.
 * IT IS A REMINDER, NOT A PERMISSION (Codex X-9, 29 Dec 2026): the pull request writes the line itself, and any reason will do. Whether the owner said yes is for the review and for whoever merges (docs/records/review-guide.md). No check here can prove it, because Claude works on GitHub under the owner's own name.
 * What was counted only in part is never green: a crash while counting, or a file that does not load, would hide what got lost. A test here that is marked as expected to fail (it.fails) is a problem too, and no line helps: it keeps its name and passes when Studio is broken (F-628). NOT SEEN: any other
 * test that keeps its name and checks less.
 * @typedef {{ files: { file: string, broke: boolean, names: { full: string, title: string, line?: number, fails?: boolean }[] }[], unhandled: number } | undefined} Counted  what scripts/count-tests.mjs wrote
 * @param {Counted} before  that branch   @param {Counted} now  this copy
 * @param {unknown} lines  "goneTests" here   @param {unknown} used  "goneTests" on that branch; a line that is not written as above allows nothing
 * @param {(file: string, title: string) => string} show  what the public log may say about the name of a test of that branch, which can be made from a private file; the code is made from the same words
 */
export function goneTests(before, now, lines, used, show) {
  const whole = (c) => c?.files?.length && !c.unhandled;
  if (!whole(before) || !whole(now)) return { ok: false, tests: 0, files: 0, notes: [], problems: [`The tests ${whole(before) ? 'here' : 'of the branch this goes into'} could not be counted, so it is not certain that no test got lost.`] };
  const problems = []; const notes = []; const here = new Map(now.files.map((f) => [f.file, f]));
  const list = (l) => (Array.isArray(l) ? l.filter(Boolean) : []); const same = (a, b) => ['file', 'gone', 'tests', 'reason'].every((k) => a[k] === b[k]);
  const fresh = list(lines).filter((l) => typeof l.reason === 'string' && l.reason.trim() && !list(used).some((u) => same(u, l)));
  for (const f of now.files) { const turned = f.names.filter((t) => t.fails); if (turned.length) problems.push(`${f.file}: ${turned.length} test(s) marked as expected to fail (.fails), line ${turned.slice(0, 10).map((t) => t.line).join(', ')}: they pass when Studio is broken. Take the mark out.`); }
  for (const f of before.files) {
    const mine = here.get(f.file); const left = (mine?.names ?? []).map((t) => t.full);
    const gone = f.names.filter((t) => { const at = left.indexOf(t.full); if (at >= 0) left.splice(at, 1); return at < 0; }); // two tests can have the same name: each is looked for once
    if (mine?.broke) { problems.push(`${f.file} does not load, so its tests could not be compared.`); continue; }
    const unsure = f.broke || !f.names.length; // a test file without a test is one that did not load
    if (!unsure && !gone.length) continue;
    const words = new Map(); const times = {}; for (const t of f.names) { const w = show(f.file, t.title); times[w] = (times[w] ?? 0) + 1; words.set(t, [w, times[w]]); } // many tests of a file can have the same words, above all the hidden ones: the first, the second...
    const code = createHash('sha256').update(JSON.stringify(gone.map((t) => words.get(t).join('#')).sort())).digest('hex').slice(0, 8);
    const allowed = fresh.some((l) => l.file === f.file && l.gone === gone.length && l.tests === code); const which = gone.slice(0, 10).map((t) => `line ${t.line}: ${words.get(t)[0]}`).join('; ') + (gone.length > 10 ? `; and ${gone.length - 10} more` : '');
    const what = unsure ? `${f.file} does not load on the branch this goes into, so it is not certain that none of its tests got lost` : `${f.file}: ${gone.length} test(s) of the branch this goes into are not here (a name includes the headings it stands under): ${which}`;
    if (allowed) notes.push(`${what}. A new line in docs/records/test-baseline.json lets this through. This check cannot see whether the owner agreed to that line: whoever reviews or merges this has to find the owner's typed yes to it first.`);
    else problems.push(`${what}. ${unsure ? 'When that is looked into' : 'Put them back, or, when they go or get another name on purpose'}, add a line to "goneTests" in docs/records/test-baseline.json with the reason (the owner's yes): { "file": "${f.file}", "gone": ${gone.length}, "tests": "${code}", "reason": "..." }`);
  }
  return { ok: !problems.length, tests: before.files.reduce((n, f) => n + f.names.length, 0), files: before.files.length, notes, problems };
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
