// The whole test suite as GitHub runs it: the same tests and the same judgement as "npx vitest run", but the log is public and the tests read the owner's private server files.
// So nothing the run prints is shown (X-5). What failed, where and what kind of error is shown, in the words that scripts/checks/public-log.mjs allows. To see a full message, run the test on a PC or in a thread.
// With STUDIO_TEST_PART=1/2 or 2/2 (the Windows jobs in ci.yml) it runs that part of the tests, and proves that the parts together hold every test (scripts/checks/test-parts.mjs).
// With STUDIO_DOCUMENTS_ONLY=true (ci.yml, when a pull request changes only documents) it runs only the tests that read documents, and says so.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { judgeTests } from './clickthrough-result.mjs';
import { faultLines, privateEnv } from './checks/public-log.mjs';
import { testSourceFiles } from './checks/test-baseline.mjs';
import { judgeParts, readPart } from './checks/test-parts.mjs';
import { DOCUMENT_TESTS } from './checks/documents-only.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = mkdtempSync(join(tmpdir(), 'github-tests-')); const faults = join(out, 'faults.json'), guards = join(out, 'guards.json');
const read = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return undefined; } };
const LIMIT = 60; // minutes (owner's yes, 25 Dec 2026); Windows needed 29 to 57 in one run, and each of its two parts needs about half. The job itself is stopped after 65, and then nothing could be reported

const only = process.env.STUDIO_DOCUMENTS_ONLY === 'true' ? DOCUMENT_TESTS : [];
const part = only.length ? undefined : readPart(process.env.STUDIO_TEST_PART); const started = Date.now(); // the few tests that read documents are not divided: each Windows job runs them all
const env = privateEnv(); delete env.STUDIO_TEST_PART; delete env.STUDIO_DOCUMENTS_ONLY; // a test that starts this script itself must not get them

console.log(`Running ${only.length ? 'only the tests that read documents: this pull request changes nothing else' : part ? `part ${part.index} of ${part.count} of the tests` : 'every test'}. Nothing is shown until the end, because this log is public...`);
const others = (part?.others ?? []).map((other, i) => { // counted first (about 20 seconds in a project thread); the time comes off the same limit
  const file = join(out, `count-${i}.json`);
  spawnSync(process.execPath, [join(root, 'scripts', 'count-tests.mjs'), other, file], { cwd: root, stdio: 'ignore', timeout: 10 * 60_000, env });
  return read(file); // written in one go when the counting is done, so without it, or with half of it, there is no count
});
const run = spawnSync(process.execPath, [join(root, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--includeTaskLocation', `--reporter=${join(root, 'scripts', 'test-faults.mjs')}`, ...(part ? [`--shard=${part.index}/${part.count}`] : only)],
  { cwd: root, stdio: 'ignore', timeout: Math.max(1, LIMIT * 60_000 - (Date.now() - started)), env: { ...env, STUDIO_FAULTS: faults, STUDIO_GUARDS: guards } });
const summary = read(faults), checks = read(guards) ?? { problems: [], notes: [] };
try { rmSync(out, { recursive: true, force: true }); } catch { /* still in use: it holds only what is shown below */ }

for (const f of summary?.files ?? []) if (f.failed.length || f.broke.length) { console.log(`\nFAIL ${f.file}`); for (const line of faultLines(f)) console.log(`  - ${line}`); }
const verdict = judgeTests(run, summary); let together;
for (const f of only) if (!summary?.files?.some((x) => x.file === f && x.done && x.passed)) { verdict.ok = false; verdict.problems.push(`${f} did not run`); }
if (part) {
  try { together = judgeParts(JSON.parse(readFileSync(join(root, 'docs', 'records', 'test-baseline.json'), 'utf8')), (summary?.files ?? []).map((f) => ({ file: f.file, passed: f.passed, tests: f.passed + f.failed.length + f.skipped })), others, testSourceFiles(root).map(([file]) => file)); }
  catch { together = { ok: false, files: 0, tests: 0, notes: [], problems: ['the parts could not be compared with docs/records/test-baseline.json'] }; }
}
const ok = verdict.ok && !checks.problems.length && (!part || together.ok);
console.log(`\n${ok ? (only.length ? 'THE TESTS THAT READ DOCUMENTS PASSED, the others were not run' : part ? `ALL TESTS OF PART ${part.index} OF ${part.count} PASSED` : 'ALL TESTS PASSED') : 'NOT PASSED'}: ${verdict.passed} passed, ${verdict.failed} failed, ${verdict.skipped} skipped, in ${summary?.files.length ?? 0} files.`);
if (together?.ok) console.log(`Together the ${part.count} parts hold ${together.tests} tests in ${together.files} files: every test file, each in one part only.`);
for (const p of [...verdict.problems, ...checks.problems, ...(together?.problems ?? [])]) console.log(`  - ${p}`);
for (const n of [...checks.notes, ...(together?.notes ?? [])]) console.log(`  note: ${n}`);
if (!verdict.ok) console.log('The full messages are not shown here because this log is public. Run the failed test in a thread or on a PC to see them.');
process.exit(ok ? 0 : 1);
