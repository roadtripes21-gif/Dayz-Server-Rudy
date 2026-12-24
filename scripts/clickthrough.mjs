// npm run clickthrough: build the screens, run every scripted browser check (real Chromium, 2560 x 1440, throw-away
// copies, never the live server) and print a plain-English result. Screenshots go to the folder named at the end.
// Plain Node, so it runs the same in Windows PowerShell. Does not touch server-copy/ or the facts database.
import { build } from 'vite';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { brokeOutsideChecks, judgeRun } from './clickthrough-result.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-clickthrough');
const json = join(tmpdir(), `studio-clickthrough-${process.pid}.json`);
const faultsFile = join(tmpdir(), `studio-clickthrough-${process.pid}-faults.json`);
mkdirSync(shots, { recursive: true });

console.log('Building the screens...');
try { await build({ root: join(root, 'packages', 'ui'), logLevel: 'warn' }); }
catch (e) { console.error(`\nThe screens could not be built: ${e instanceof Error ? e.message : String(e)}\nIf this is a fresh download, run "npm install" once first.\n`); process.exit(1); }

console.log('Running the scripted click-through (a few minutes)...');
const run = spawnSync(process.execPath, [join(root, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--config', 'vitest.browser.config.ts', '--reporter=json', `--reporter=${join(root, 'scripts', 'clickthrough-faults.mjs')}`, `--outputFile=${json}`],
  { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, STUDIO_SHOTS: shots, STUDIO_FAULTS: faultsFile } });

let report;
try { report = JSON.parse(readFileSync(json, 'utf8')); } catch { console.error('\nThe checks did not produce a result. Run "npm run clickthrough" again, or ask Claude to look.'); process.exit(1); }
rmSync(json, { force: true });
let faults = {}; // why a set-up or clean-up failed, by test file
try { faults = JSON.parse(readFileSync(faultsFile, 'utf8')); } catch { /* none written */ }
rmSync(faultsFile, { force: true });

const files = report.testResults.map((f) => ({ name: f.name.replace(/^.*[\\/]browser[\\/]/, '').replace('.browser.test.ts', ''), tests: f.assertionResults, broke: brokeOutsideChecks(f) }));
console.log('\nResult by screen:');
for (const f of files) {
  const failed = f.tests.filter((t) => t.status === 'failed');
  const skipped = f.tests.filter((t) => t.status !== 'passed' && t.status !== 'failed').length;
  console.log(`  ${failed.length || f.broke ? 'FAIL' : ' ok '}  ${f.name}: ${f.tests.length - failed.length - skipped} passed${failed.length ? `, ${failed.length} FAILED` : ''}${skipped ? `, ${skipped} skipped` : ''}${f.broke ? '; its set-up or clean-up FAILED' : ''}`);
  if (f.broke) for (const why of faults[f.name] ?? ['no reason was recorded']) console.log(`        - ${why}`);
  for (const t of failed) console.log(`        - ${t.title}`);
}
// X-11: a pass needs a clean exit, a successful report, no failed or skipped checks and every browser test file reporting (see clickthrough-result.mjs)
const expectedFiles = readdirSync(join(root, 'packages', 'ui', 'browser')).filter((n) => n.endsWith('.browser.test.ts')).map((n) => n.replace('.browser.test.ts', ''));
const verdict = judgeRun(run, report, expectedFiles);
const skippedAll = report.numPendingTests ?? 0;
console.log(`\n${verdict.ok ? 'ALL CHECKS PASSED' : verdict.failed > 0 ? `${verdict.failed} CHECK(S) FAILED` : 'NOT COMPLETE: this run cannot be counted as a pass'}: ${report.numPassedTests} passed, ${verdict.failed} failed, ${skippedAll} skipped.`);
for (const p of verdict.problems) console.log(`  - ${p}`);
console.log(`Screenshots: ${shots}`);
console.log('Still for you to judge by eye: the look and feel (colours, spacing, wording) in the screenshots, and anything on the guide\'s "your eyes only" list.');
process.exit(verdict.ok ? 0 : 1);
