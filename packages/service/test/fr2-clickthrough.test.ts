// Step FR2 (X-11): the click-through script counts a run as a pass only when the whole run is clean. Pure logic, no browser.
import { describe, it, expect } from 'vitest';
import { brokeOutsideChecks, judgeRun, safeReason } from '../../../scripts/clickthrough-result.mjs';

const file = (name: string, n = 1) => ({ name: `/x/browser/${name}.browser.test.ts`, assertionResults: Array.from({ length: n }, () => ({ status: 'passed' })) });
const good = () => ({ success: true, numFailedTests: 0, numFailedTestSuites: 0, numPassedTests: 3, numPendingTests: 0, numTotalTests: 3, testResults: [file('a'), file('b', 2)] });
const ran = { status: 0 };
const files = ['a', 'b'];

describe('X-11: judging a click-through run', () => {
  it('a clean run passes', () => { expect(judgeRun(ran, good(), files)).toEqual({ ok: true, failed: 0, problems: [] }); });
  it('Codex\'s case: runner exit 1, report not successful, a failed suite, nothing passed, one skipped: NOT a pass', () => {
    const r = judgeRun({ status: 1 }, { success: false, numFailedTestSuites: 1, numPassedTests: 0, numFailedTests: 0, numPendingTests: 1, numTotalTests: 1, testResults: [{ name: 'screen', assertionResults: [{ status: 'pending' }] }] }, files);
    expect(r.ok).toBe(false); expect(r.problems.length).toBeGreaterThan(3);
  });
  it('each reason alone is enough to refuse', () => {
    const cases: [string, (r: any, run: any) => void][] = [
      ['exit code', (_r, run) => { run.status = 1; }],
      ['killed', (_r, run) => { run.status = null; run.signal = 'SIGKILL'; }],
      ['start error', (_r, run) => { run.error = new Error('spawn failed'); }],
      ['report not successful', (r) => { r.success = false; }],
      ['failed suite', (r) => { r.numFailedTestSuites = 1; }],
      ['failed check', (r) => { r.numFailedTests = 1; }],
      ['no checks at all', (r) => { r.numTotalTests = 0; }],
      ['a skipped check', (r) => { r.numPendingTests = 1; }],
      ['a test file did not report', (r) => { r.testResults.pop(); }],
      ['a test file ran no checks', (r) => { r.testResults[1].assertionResults = []; }],
    ];
    for (const [name, change] of cases) { const r = good(); const run: any = { status: 0 }; change(r, run); expect(judgeRun(run, r, files).ok, name).toBe(false); }
  });
  it('X-24: counts that do not add up are NOT a pass (fixed seed, 1,000 reports with fewer passes than the declared total)', () => {
    let seed = 1712; let wrong = 0;
    for (let i = 0; i < 1000; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const n = seed % 8;
      const r = { success: true, numTotalTests: 8, numPassedTests: n, numFailedTests: 0, numFailedTestSuites: 0, numPendingTests: 0, testResults: [{ name: 'a.browser.test.ts', assertionResults: Array(n).fill({ status: 'passed' }) }] };
      if (judgeRun({ status: 0 }, r, ['a']).ok) wrong++;
    }
    expect(wrong).toBe(0);
  });
  it('X-24: an individual result that is not a pass makes the run not a pass even when the counts claim otherwise', () => {
    const r = good(); r.testResults[0]!.assertionResults = [{ status: 'failed' }];
    expect(judgeRun(ran, r, files).ok).toBe(false);
    const x = good(); x.testResults[0]!.assertionResults.push({ status: 'skipped' }); // counts still agree with the passes, but one result is not a pass
    expect(judgeRun(ran, x, files).problems.join(' ')).toMatch(/not passes/);
    const q = good(); q.numPassedTests = 4; // reported passed more than the total
    expect(judgeRun(ran, q, files).ok).toBe(false);
  });
  it('a file that broke in its set-up or clean-up is named, although every check in it passed or was skipped', () => {
    expect(brokeOutsideChecks({ status: 'failed', assertionResults: [{ status: 'passed' }] })).toBe(true);
    expect(brokeOutsideChecks({ status: 'failed', assertionResults: [] })).toBe(true);
    expect(brokeOutsideChecks({ status: 'failed', assertionResults: [{ status: 'passed' }, { status: 'failed' }] })).toBe(false); // the failed check is already named
    expect(brokeOutsideChecks({ status: 'passed', assertionResults: [{ status: 'passed' }] })).toBe(false);
  });
  it('the reason names the code, the file in the throw-away folder and the line, and never quotes the message (the log is public)', () => {
    const stacks = [{ file: 'node:fs', line: 1 }, { file: 'D:\\a\\Rudy\\packages\\service\\test\\helpers.ts', line: 81 }];
    const busy = { name: 'Error', code: 'EBUSY', syscall: 'rmdir', path: 'C:\\Users\\RUNNER~1\\AppData\\Local\\Temp\\studio-test-Ab12Cd', message: "EBUSY: resource busy or locked, rmdir 'C:\\Users\\someone'", stacks };
    expect(safeReason(busy)).toBe('EBUSY (rmdir) on the folder itself in studio-test at packages/service/test/helpers.ts:81');
    expect(safeReason({ ...busy, path: '/tmp/studio-db-x/pending.sqlite', stacks: [] })).toBe('EBUSY (rmdir) on pending.sqlite in studio-db');
    expect(safeReason({ name: 'Error', message: 'Hook timed out in 120000ms.\nIf this is a long-running hook' })).toBe('timed out in 120000ms');
    expect(safeReason({ name: 'AssertionError', message: 'expected <type name="SECRET"> to be' })).toBe('AssertionError');
    expect(safeReason({ name: 'a "quoted" name', code: 'not a code', path: 'C:\\Users\\someone\\file.xml', message: 'x' })).toBe('Error');
    expect(safeReason(undefined)).toBe('Error');
  });
  it('a missing report counts as not complete, not as a pass', () => { expect(judgeRun(ran, undefined, files).ok).toBe(false); });
});
