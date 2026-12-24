// FR2 (X-11): decides whether a browser click-through run counts as a pass. A pass needs everything below; anything else is reported as NOT COMPLETE or FAILED and the exit code is 1.
// Plain Node, no dependencies, so scripts/clickthrough.mjs and its tests share it.

/** True when a test file failed although none of its checks did: its set-up or clean-up broke (on Windows usually a file still in use). The report does not say why; scripts/test-faults.mjs does. */
export function brokeOutsideChecks(f) {
  return f?.status === 'failed' && !(f.assertionResults ?? []).some((t) => t?.status === 'failed');
}
/**
 * @param {{ status: number | null, error?: unknown, signal?: string | null }} run  the finished child process
 * @param {any} report  the parsed JSON report of the test runner
 * @param {string[]} expectedFiles  the browser test files that exist on disk (base names); every one must appear in the report
 * @returns {{ ok: boolean, failed: number, problems: string[] }}
 */
export function judgeRun(run, report, expectedFiles) {
  const problems = [];
  const results = Array.isArray(report?.testResults) ? report.testResults : [];
  const failed = Number(report?.numFailedTests ?? 0);
  if (run.error) problems.push(`the test runner could not be started or stopped early (${run.error instanceof Error ? run.error.message : String(run.error)})`);
  else if (run.signal) problems.push(`the test runner was stopped by ${run.signal}`);
  else if (run.status !== 0) problems.push(`the test runner finished with exit code ${run.status}`);
  if (report?.success === false) problems.push('the test runner reported that the run was not successful');
  if (Number(report?.numFailedTestSuites ?? 0) > 0) problems.push(`${report.numFailedTestSuites} test file(s) failed to run (a set-up or loading error, not a single check)`);
  if (failed > 0) problems.push(`${failed} check(s) failed`);
  const total = Number(report?.numTotalTests ?? 0);
  if (!total) problems.push('no checks ran at all');
  const skipped = Number(report?.numPendingTests ?? 0) + Number(report?.numTodoTests ?? 0);
  if (skipped > 0) problems.push(`${skipped} check(s) were skipped, so part of the click-through did not run`);
  // FR3 (X-24): the counts must agree with each other and with the individual results, and every individual result must be a pass
  const all = results.flatMap((f) => (Array.isArray(f.assertionResults) ? f.assertionResults : []));
  const passedEach = all.filter((t) => t?.status === 'passed').length;
  const notPassed = all.length - passedEach;
  if (notPassed > 0) problems.push(`${notPassed} individual result(s) are not passes`);
  if (passedEach !== Number(report?.numPassedTests ?? -1) || passedEach !== total) problems.push(`the counts do not add up (${passedEach} individual passes, ${report?.numPassedTests ?? 'no number'} reported passed, ${total} in total)`);
  const seen = new Set(results.map((f) => String(f.name).replace(/^.*[\\/]/, '').replace('.browser.test.ts', '')));
  const missing = expectedFiles.filter((n) => !seen.has(n));
  if (missing.length) problems.push(`these test files did not report: ${missing.join(', ')}`);
  const noChecks = results.filter((f) => !(f.assertionResults?.length)).map((f) => String(f.name).replace(/^.*[\\/]/, ''));
  if (noChecks.length) problems.push(`these test files ran no checks: ${noChecks.join(', ')}`);
  return { ok: problems.length === 0, failed, problems };
}

/**
 * The same for the main tests on GitHub (scripts/github-tests.mjs). Lost and skipped tests are judged inside the run itself (packages/service/test/run-guards.ts), which then ends with exit code 1.
 * @param {{ status: number | null, error?: any, signal?: string | null }} run  the finished child process
 * @param {any} summary  what scripts/test-faults.mjs wrote, or undefined
 * @returns {{ ok: boolean, passed: number, failed: number, skipped: number, problems: string[] }}
 */
export function judgeTests(run, summary) {
  const files = Array.isArray(summary?.files) ? summary.files : []; const sum = (pick) => files.reduce((n, f) => n + pick(f), 0);
  const passed = sum((f) => f.passed), failed = sum((f) => f.failed.length), skipped = sum((f) => f.skipped), broke = files.filter((f) => f.broke.length).length;
  const problems = [];
  if (run.error?.code === 'ETIMEDOUT') problems.push('the tests took too long and were stopped');
  else if (run.error) problems.push('the test runner could not be started or stopped early');
  else if (run.signal) problems.push(`the test runner was stopped by ${run.signal}`);
  else if (run.status !== 0) problems.push(`the test runner finished with exit code ${run.status}`);
  if (!summary?.finished) { const open = files.filter((f) => !f.done).map((f) => f.file); problems.push(`the run did not get to its end${open.length ? `; still busy with ${open.join(', ')}` : ''}`); }
  if (failed) problems.push(`${failed} test(s) failed`);
  if (broke) problems.push(`${broke} test file(s) failed in their set-up or clean-up`);
  if (summary?.unhandled?.length) problems.push(`an error outside every test: ${summary.unhandled.join('; ')}`);
  if (!passed) problems.push('no test passed at all');
  return { ok: problems.length === 0, passed, failed, skipped, problems };
}
