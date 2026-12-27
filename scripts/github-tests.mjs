// The whole test suite as GitHub runs it: the same tests and the same judgement as "npx vitest run", but the log is public and the tests read the owner's private server files.
// So nothing the run prints is shown (X-5). What failed, where and what kind of error is shown, in the words that scripts/checks/public-log.mjs allows. To see a full message, run the test on a PC or in a thread.
// With STUDIO_DOCUMENTS_ONLY=true (ci.yml, when a pull request changes only documents) it runs only the tests that read documents, and says so.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { judgeTests } from './clickthrough-result.mjs';
import { faultLines, privateEnv } from './checks/public-log.mjs';
import { DOCUMENT_TESTS } from './checks/documents-only.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = mkdtempSync(join(tmpdir(), 'github-tests-')); const faults = join(out, 'faults.json'), guards = join(out, 'guards.json');
const read = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return undefined; } };
const LIMIT = 60; // minutes; Windows needs 29 to over 40 (owner's yes, 25 Dec 2026). The job itself is stopped after 65, and then nothing could be reported

const only = process.env.STUDIO_DOCUMENTS_ONLY === 'true' ? DOCUMENT_TESTS : [];
const env = privateEnv(); delete env.STUDIO_DOCUMENTS_ONLY; // a test that starts this script itself must not get it
console.log(`Running ${only.length ? 'only the tests that read documents: this pull request changes nothing else' : 'every test'}. Nothing is shown until the end, because this log is public...`);
const run = spawnSync(process.execPath, [join(root, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--includeTaskLocation', `--reporter=${join(root, 'scripts', 'test-faults.mjs')}`, ...only],
  { cwd: root, stdio: 'ignore', timeout: LIMIT * 60_000, env: { ...env, STUDIO_FAULTS: faults, STUDIO_GUARDS: guards } });
const summary = read(faults), checks = read(guards) ?? { problems: [], notes: [] };
try { rmSync(out, { recursive: true, force: true }); } catch { /* still in use: it holds only what is shown below */ }

for (const f of summary?.files ?? []) if (f.failed.length || f.broke.length) { console.log(`\nFAIL ${f.file}`); for (const line of faultLines(f)) console.log(`  - ${line}`); }
const verdict = judgeTests(run, summary);
for (const f of only) if (!summary?.files?.some((x) => x.file === f && x.done && x.passed)) { verdict.ok = false; verdict.problems.push(`${f} did not run`); }
console.log(`\n${verdict.ok ? (only.length ? 'THE TESTS THAT READ DOCUMENTS PASSED, the others were not run' : 'ALL TESTS PASSED') : 'NOT PASSED'}: ${verdict.passed} passed, ${verdict.failed} failed, ${verdict.skipped} skipped, in ${summary?.files.length ?? 0} files.`);
for (const p of [...verdict.problems, ...checks.problems]) console.log(`  - ${p}`);
for (const n of checks.notes) console.log(`  note: ${n}`);
if (!verdict.ok) console.log('The full messages are not shown here because this log is public. Run the failed test in a thread or on a PC to see them.');
process.exit(verdict.ok && !checks.problems.length ? 0 : 1);
