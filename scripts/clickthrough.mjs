// npm run clickthrough: build the screens, run every scripted browser check (real Chromium, 2560 x 1440, throw-away
// copies, never the live server) and print a plain-English result. Screenshots go to the folder named at the end.
// Plain Node, so it runs the same in Windows PowerShell. Does not touch server-copy/ or the facts database.
// On GitHub the log is public and the checks read the owner's private files, so there nothing the build or the test run prints is shown (X-5; the rules are in scripts/checks/public-log.mjs).
import { build } from 'vite';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { brokeOutsideChecks, judgeRun } from './clickthrough-result.mjs';
import { faultLines, isPublicLog, privateEnv } from './checks/public-log.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-clickthrough');
const json = join(tmpdir(), `studio-clickthrough-${process.pid}.json`);
const faultsFile = join(tmpdir(), `studio-clickthrough-${process.pid}-faults.json`);
const guardsFile = join(tmpdir(), `studio-clickthrough-${process.pid}-guards.json`);
const onGitHub = isPublicLog();
if (onGitHub && process.env.STUDIO_DOCUMENTS_ONLY === 'true') { // set in ci.yml; the check has to report, because GitHub requires it
  console.log('NOT RUN: this pull request changes only documents, so no screen can be different. No browser test was run.');
  process.exit(0);
}
mkdirSync(shots, { recursive: true });

console.log('Building the screens...');
try { await build({ root: join(root, 'packages', 'ui'), logLevel: onGitHub ? 'silent' : 'warn' }); }
catch (e) { console.error(onGitHub ? '\nThe screens could not be built. The step "Build the screens" shows why.' : `\nThe screens could not be built: ${e instanceof Error ? e.message : String(e)}\nIf this is a fresh download, run "npm install" once first.\n`); process.exit(1); }

console.log('Running the scripted click-through (a few minutes)...');
const run = spawnSync(process.execPath, [join(root, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--config', 'vitest.browser.config.ts', '--includeTaskLocation', '--reporter=json', `--reporter=${join(root, 'scripts', 'test-faults.mjs')}`, `--outputFile=${json}`],
  { cwd: root, stdio: ['ignore', 'ignore', onGitHub ? 'ignore' : 'inherit'], timeout: onGitHub ? 20 * 60_000 : undefined, env: { ...(onGitHub ? privateEnv() : process.env), STUDIO_SHOTS: shots, STUDIO_FAULTS: faultsFile, STUDIO_GUARDS: guardsFile } });

const result = (file) => { // read and removed; a file that cannot be removed now is left in the temporary folder
  let found; try { found = JSON.parse(readFileSync(file, 'utf8')); } catch { /* not written */ }
  try { rmSync(file, { force: true }); } catch { /* still in use */ }
  return found;
};
const report = result(json);
const faults = result(faultsFile) ?? { files: [], unhandled: [] }; // what failed and why, by test file
const outside = faults.unhandled.map((why) => `an error outside every check: ${why}`);
const guards = result(guardsFile)?.problems ?? []; // what the no-write check around the run found
const nameOf = (file) => file.replace(/^.*[\\/]browser[\\/]/, '').replace('.browser.test.ts', '');
if (!report) {
  for (const f of faults.files) for (const line of faultLines(f)) console.log(`  FAIL  ${nameOf(f.file)}: ${line}`);
  const busy = faults.files.filter((f) => !f.done).map((f) => nameOf(f.file));
  console.error(`\nThe checks did not produce a result${run.error?.code === 'ETIMEDOUT' ? ': they took too long and were stopped' : ''}.${busy.length ? ` Still busy: ${busy.join(', ')}.` : ''} Run "npm run clickthrough" again, or ask Claude to look.`);
  for (const p of [...outside, ...guards]) console.log(`  - ${p}`);
  process.exit(1);
}

const files = report.testResults.map((f) => ({ name: nameOf(f.name), tests: f.assertionResults, broke: brokeOutsideChecks(f) }));
console.log('\nResult by screen:');
for (const f of files) {
  const failed = f.tests.filter((t) => t.status === 'failed');
  const skipped = f.tests.filter((t) => t.status !== 'passed' && t.status !== 'failed').length;
  console.log(`  ${failed.length || f.broke ? 'FAIL' : ' ok '}  ${f.name}: ${f.tests.length - failed.length - skipped} passed${failed.length ? `, ${failed.length} FAILED` : ''}${skipped ? `, ${skipped} skipped` : ''}${f.broke ? '; its set-up or clean-up FAILED' : ''}`);
  const details = faults.files.find((x) => nameOf(x.file) === f.name);
  if (failed.length || f.broke) for (const line of details ? faultLines(details) : ['no reason was recorded']) console.log(`        - ${line}`);
}
// X-11: a pass needs a clean exit, a successful report, no failed or skipped checks and every browser test file reporting (see clickthrough-result.mjs)
const expectedFiles = readdirSync(join(root, 'packages', 'ui', 'browser')).filter((n) => n.endsWith('.browser.test.ts')).map((n) => n.replace('.browser.test.ts', ''));
const verdict = judgeRun(run, report, expectedFiles);
const skippedAll = report.numPendingTests ?? 0;
console.log(`\n${verdict.ok ? 'ALL CHECKS PASSED' : verdict.failed > 0 ? `${verdict.failed} CHECK(S) FAILED` : 'NOT COMPLETE: this run cannot be counted as a pass'}: ${report.numPassedTests} passed, ${verdict.failed} failed, ${skippedAll} skipped.`);
for (const p of [...verdict.problems, ...outside, ...guards]) console.log(`  - ${p}`);
console.log(`Screenshots: ${shots}`);
console.log('Still for you to judge by eye: the look and feel (colours, spacing, wording) in the screenshots, and anything on the guide\'s "your eyes only" list.');
process.exit(verdict.ok ? 0 : 1);
