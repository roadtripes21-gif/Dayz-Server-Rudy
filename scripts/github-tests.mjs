// The whole test suite as GitHub runs it: the same tests and the same judgement as "npx vitest run", but the log is public and the tests read the owner's private server files.
// So nothing the run prints is shown (X-5). What failed, where and what kind of error is shown, in the words that scripts/checks/public-log.mjs allows. To see a full message, run the test on a PC or in a thread.
// With STUDIO_TEST_PART=1/8 to 8/8 (the Windows jobs in ci.yml) it runs that part of the tests, and proves that the parts together hold every test (scripts/checks/test-parts.mjs). When it is green it also hands GitHub a code for how it divided them, which has to be the same for all parts (the job "windows" in ci.yml). It also prints how long the slow files took, for docs/records/test-times.json.
// With STUDIO_BEFORE=<folder> (the Linux job) it also counts the tests of the branch the pull request goes into, which ci.yml has put there, and is red when one of them is not here (goneTests in scripts/checks/test-baseline.mjs).
// With STUDIO_DOCUMENTS_ONLY=true (ci.yml, when a pull request changes only documents) it runs only the tests that read documents, and says so.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { judgeTests } from './clickthrough-result.mjs';
import { faultLines, privateEnv, publicTitle } from './checks/public-log.mjs';
import { goneTests, testSourceFiles } from './checks/test-baseline.mjs';
import { divisionCode, judgeParts, readPart } from './checks/test-parts.mjs';
import { DOCUMENT_TESTS } from './checks/documents-only.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = mkdtempSync(join(tmpdir(), 'github-tests-')); const faults = join(out, 'faults.json'), guards = join(out, 'guards.json');
const read = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return undefined; } };
const LIMIT = 60; // minutes (owner's yes, 25 Dec 2026); Windows needed 29 to 57 in one run, and each of its parts far less. The job itself is stopped after 65, and then nothing could be reported

const only = process.env.STUDIO_DOCUMENTS_ONLY === 'true' ? DOCUMENT_TESTS : [];
const job = readPart(process.env.STUDIO_TEST_PART); const part = only.length ? undefined : job; const started = Date.now(); // the few tests that read documents are not divided: each Windows job runs them all
const before = !only.length && !part && process.env.STUDIO_BEFORE ? resolve(root, process.env.STUDIO_BEFORE) : undefined; // only where every test runs in one go
const env = privateEnv(); delete env.STUDIO_TEST_PART; delete env.STUDIO_DOCUMENTS_ONLY; delete env.STUDIO_BEFORE; // a test that starts this script itself must not get them

console.log(`Running ${only.length ? 'only the tests that read documents: this pull request changes nothing else' : part ? `part ${part.index} of ${part.count} of the tests` : 'every test'}. Nothing is shown until the end, because this log is public...`);
function count(folder, which, name, ...config) { // counted first (about 20 seconds in a project thread); the time comes off the same limit
  const file = join(out, `count-${name}.json`);
  spawnSync(process.execPath, [join(folder, 'scripts', 'count-tests.mjs'), which, file, ...config], { cwd: folder, stdio: 'ignore', timeout: 10 * 60_000, env });
  return read(file); // written in one go when the counting is done, so without it, or with half of it, there is no count
}
const others = (part?.others ?? []).map((other, i) => count(root, other, i));
let there, here;
/** Into the other copy: the private files, because some tests are made from them while a test file loads, and this copy's script that counts, because a branch can have none, or an older one. In a process of its own whose output is thrown away: an error names the file it stopped at. */
const PUT = `const { cpSync, existsSync } = require('node:fs'); const { join } = require('node:path'); const [from, to] = process.argv.slice(1);
  if (existsSync(join(to, 'server-copy'))) process.exit(1); // somebody's own copy of Studio, not a fresh one: nothing in it is overwritten
  for (const f of ['server-copy', 'reference', 'packages/core/test/golden/inputs', 'scripts/count-tests.mjs']) if (existsSync(join(from, f))) cpSync(join(from, f), join(to, f), { recursive: true });`;
if (before && existsSync(before) && spawnSync(process.execPath, ['-e', PUT, root, before], { stdio: 'ignore', env }).status === 0) {
  // the browser tests run in another job, which only sees that no file is left out, so they are counted here as well (F-625)
  const whole = (folder, name) => { const kinds = [count(folder, '1/1', name), count(folder, '1/1', `${name}-browser`, 'vitest.browser.config.ts')]; return kinds.every((k) => k?.files.length) ? { files: kinds.flatMap((k) => k.files), unhandled: kinds[0].unhandled + kinds[1].unhandled } : undefined; };
  there = whole(before, 'before'); here = whole(root, 'here');
}
const run = spawnSync(process.execPath, [join(root, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--includeTaskLocation', `--reporter=${join(root, 'scripts', 'test-faults.mjs')}`, ...(part ? [`--shard=${part.index}/${part.count}`] : only)],
  { cwd: root, stdio: 'ignore', timeout: Math.max(1, LIMIT * 60_000 - (Date.now() - started)), env: { ...env, STUDIO_FAULTS: faults, STUDIO_GUARDS: guards } });
const summary = read(faults), checks = read(guards) ?? { problems: [], notes: [] };
try { rmSync(out, { recursive: true, force: true }); } catch { /* still in use: on GitHub the machine is thrown away */ }

for (const f of summary?.files ?? []) if (f.failed.length || f.broke.length) { console.log(`\nFAIL ${f.file}`); for (const line of faultLines(f)) console.log(`  - ${line}`); }
const verdict = judgeTests(run, summary); let together;
for (const f of only) if (!summary?.files?.some((x) => x.file === f && x.done && x.passed)) { verdict.ok = false; verdict.problems.push(`${f} did not run`); }
if (part) {
  try { together = judgeParts(JSON.parse(readFileSync(join(root, 'docs', 'records', 'test-baseline.json'), 'utf8')), (summary?.files ?? []).map((f) => ({ file: f.file, passed: f.passed, tests: f.passed + f.failed.length + f.skipped })), others, testSourceFiles(root).map(([file]) => file)); }
  catch { together = { ok: false, files: 0, tests: 0, notes: [], problems: ['the parts could not be compared with docs/records/test-baseline.json'] }; }
}
const lines = (folder) => read(join(folder, 'docs', 'records', 'test-baseline.json'))?.goneTests; const source = (file) => { try { return readFileSync(join(before, file), 'utf8'); } catch { return ''; } };
const lost = before && goneTests(there, here, lines(root), lines(before), (file, title) => publicTitle(title, source(file)));
const ok = verdict.ok && !checks.problems.length && (!part || together.ok) && (!before || lost?.ok);
console.log(`\n${ok ? (only.length ? 'THE TESTS THAT READ DOCUMENTS PASSED, the others were not run' : part ? `ALL TESTS OF PART ${part.index} OF ${part.count} PASSED` : 'ALL TESTS PASSED') : 'NOT PASSED'}: ${verdict.passed} passed, ${verdict.failed} failed, ${verdict.skipped} skipped, in ${summary?.files.length ?? 0} files.`);
if (together?.ok) console.log(`Together the ${part.count} parts hold ${together.tests} tests in ${together.files} files: every test file, each in one part only.`);
const slow = part ? (summary?.files ?? []).filter((f) => f.seconds >= 5).sort((a, b) => b.seconds - a.seconds).map((f) => [f.file, f.seconds]) : [];
if (slow.length) console.log(`Seconds for each test file that took 5 or more, to divide the parts evenly (docs/records/test-times.json): ${JSON.stringify(Object.fromEntries(slow))}`);
if (ok && job && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `part${job.index}=${part ? divisionCode(part.index, summary.files.map((f) => ({ file: f.file, tests: f.passed + f.failed.length + f.skipped })), others) : 'documents-only'}\n`);
if (lost?.ok) console.log(`The branch this goes into has ${lost.tests} tests in ${lost.files} files, with the browser tests: all of them are here too, except where a line below says so.`);
for (const p of [...verdict.problems, ...checks.problems, ...(together?.problems ?? []), ...(lost?.problems ?? [])]) console.log(`  - ${p}`);
for (const n of [...checks.notes, ...(together?.notes ?? []), ...(lost?.notes ?? [])]) console.log(`  note: ${n}`);
if (!verdict.ok) console.log('The full messages are not shown here because this log is public. Run the failed test in a thread or on a PC to see them.');
process.exit(ok ? 0 : 1);
