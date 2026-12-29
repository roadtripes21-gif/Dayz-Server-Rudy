// X-5 (Codex, 24 Dec 2026): GitHub's log is public and the tests read the owner's private server files, so nothing a test prints or an error says may reach it, and a red run must stay red.
// The second half runs the real scripts (scripts/github-tests.mjs and scripts/clickthrough.mjs) in a small scratch project whose tests try every ordinary way of printing a marker word.
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { faultLines, isPublicLog, privateEnv, publicProblem, publicTitle, safeReason } from '../../../scripts/checks/public-log.mjs';
import { judgeTests } from '../../../scripts/clickthrough-result.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));

describe('what a public log may say', () => {
  const stacks = [{ file: 'node:fs', line: 1 }, { file: 'D:\\a\\Rudy\\packages\\service\\test\\helpers.ts', line: 81 }];
  const busy = { name: 'Error', code: 'EBUSY', syscall: 'rmdir', path: 'C:\\Users\\RUNNER~1\\AppData\\Local\\Temp\\studio-test-Ab12Cd', message: "EBUSY: resource busy or locked, rmdir 'C:\\Users\\someone'", stacks };
  it('a reason names the code, Studio\'s own file in the throw-away folder and the line, or the time limit', () => {
    expect(safeReason(busy)).toBe('EBUSY (rmdir) on the folder itself in studio-test at packages/service/test/helpers.ts:81');
    expect(safeReason({ ...busy, path: '/tmp/studio-db-x/pending.sqlite', stacks: [] })).toBe('EBUSY (rmdir) on pending.sqlite in studio-db');
    expect(safeReason({ ...busy, path: 'C:\\Temp\\studio-facts-x\\studio\\item-facts.sqlite-wal', stacks: [] })).toBe('EBUSY (rmdir) on item-facts.sqlite-wal in studio-facts');
    expect(safeReason({ name: 'Error', message: 'Hook timed out in 120000ms.\nIf this is a long-running hook' })).toBe('timed out in 120000ms');
    expect(safeReason({ name: 'AssertionError', message: 'expected 3 to be 4', stacks })).toBe('AssertionError at packages/service/test/helpers.ts:81');
    expect(safeReason({ name: 'Error', code: 'UNKNOWN', syscall: 'open' })).toBe('UNKNOWN (open)'); // Windows, for some locked files
    expect(safeReason({ name: 'TypeError', message: 'x', stack: 'TypeError: x\n    at node:fs:1:1\n    at Timeout._onTimeout (D:/a/Rudy/packages/ui/test/a.test.tsx:7:9)' })).toBe('TypeError in packages/ui/test/a.test.tsx');
    const like = 'x\n    at packages/PRIVATE.ts:1:1'; expect(safeReason({ name: 'Error', message: like, stack: `Error: ${like}\n    at node:fs:1:1` })).toBe('Error'); // the stack starts with the message
    expect(safeReason(undefined)).toBe('Error');
  });
  it('a reason never holds a message, a name, a code or a path that somebody else made', () => {
    for (const e of [
      { name: 'AssertionError', message: 'expected <type name="PRIVATE"> to be' }, { name: 'PRIVATE', message: 'PRIVATE' }, { name: 'PRIVATEError' }, { name: 'Error', code: 'PRIVATE', syscall: 'PRIVATE', message: 'x' },
      { ...busy, syscall: 'PRIVATE' }, { ...busy, path: '/tmp/studio-test-x/server-copy/PRIVATE.json' }, { ...busy, path: '/tmp/studio-test-x/PRIVATE/PRIVATE.xml' }, { ...busy, path: '/srv/PRIVATE/file.xml' },
      { name: 'Error', stacks: [{ file: '/srv/PRIVATE/packages/PRIVATE.xml', line: 3 }] }, { name: 'Error', stack: 'Error: PRIVATE\n    at PRIVATE (/srv/PRIVATE.ts:1:1)' },
    ]) expect(safeReason(e), JSON.stringify(e)).not.toMatch(/PRIVATE/);
  });
  it('a page the browser could not open is named with the browser\'s own code, without the address and only where the browser said it (F-396)', () => {
    const at = 'page.goto: net::ERR_NETWORK_CHANGED at http://127.0.0.1:4180/#/PRIVATE\nCall log:\n\u001b[2m  - navigating to "http://127.0.0.1:4180/#/PRIVATE", waiting until "load"\u001b[22m\n'; // as Playwright 1.63 writes it
    expect(safeReason({ name: 'Error', message: at, stacks: [{ file: '/a/packages/ui/browser/f013.browser.test.ts', line: 47 }] })).toBe('net::ERR_NETWORK_CHANGED at packages/ui/browser/f013.browser.test.ts:47');
    expect(safeReason({ name: 'Error', message: 'page.reload: net::ERR_INTERNET_DISCONNECTED\nCall log:\n  - waiting for navigation until "load"\n' })).toBe('net::ERR_INTERNET_DISCONNECTED');
    expect(safeReason({ name: 'Error', message: 'page.goto: net::ERR_ABORTED; maybe frame was detached?\nCall log:\n  - navigating to "http://127.0.0.1:4180/PRIVATE"\n' })).toBe('net::ERR_ABORTED');
    for (const message of ['PRIVATE page.goto: net::ERR_PRIVATE at x', 'x\npage.goto: net::ERR_PRIVATE at x', 'expected "page.goto: net::ERR_PRIVATE at x" to be 1', 'page.goto: net::ERR_X-PRIVATE', 'page.goto: net::ERR_X PRIVATE', 'page.goto: net::ERR_X; PRIVATE', 'page.goto: PRIVATE', 'locator.click: net::ERR_PRIVATE']) expect(safeReason({ name: 'Error', message }), message).toBe('Error');
  });
  it('a database that is not Studio\'s own is "a file", whatever it is called and wherever it is (Codex X-7 of 25 Dec)', () => {
    for (const path of ['server-copy/example-private.sqlite', 'example-private.sqlite', 'studio/example-private.sqlite-wal', 'server-copy/pending.sqlite', 'server-copy/studio/item-facts.sqlite', 'pending.sqlite/example-private', 'studio/example-private/pending.sqlite', 'x-pending.sqlite'])
      for (const p of [`/tmp/studio-test-x/${path}`, `C:\\Temp\\studio-test-x\\${path.replaceAll('/', '\\')}`]) expect(safeReason({ ...busy, path: p, stacks: [] }), p).toBe('EBUSY (rmdir) on a file in studio-test');
  });
  it('a title is shown only when it stands word for word in the public test file; otherwise the line is', () => {
    const source = "it('reads the file', () => {});\nit('Studio\\'s own', () => {});\nit.each(names)('reads %s', () => {});\n";
    expect(publicTitle('reads the file', source, 1)).toBe('line 1: reads the file');
    expect(publicTitle("Studio's own", source, 2)).toBe("line 2: Studio's own");
    expect(publicTitle('reads PRIVATE', source, 3)).toBe('line 3: a check whose title is made while it runs, so it is not shown here');
    expect(publicTitle('', source)).toBe('a check whose title is made while it runs, so it is not shown here');
  });
  it('the checks around a run are quoted only in sentences that are known here', () => {
    for (const same of ['Only 3 tests were registered; the baseline has 4. A test was deleted or stopped registering.', 'server-copy/ changed during the test run (its contents, names or number of files are different).', '.only( found in packages/service/test/a.test.ts: it silently leaves the other tests out.', '2 test(s) failed.']) expect(publicProblem(same)).toBe(same);
    expect(publicProblem('Skipped or todo test not on the allowlist: packages/service/test/a.test.ts > reads PRIVATE. Run it, or list it')).toBe('A skipped or todo test in packages/service/test/a.test.ts is not listed in docs/records/test-baseline.json.');
    for (const other of ['The no-write check could not read server-copy/PRIVATE.xml (EBUSY) after 5 tries', 'something new: PRIVATE', '2 test(s) failed.\nPRIVATE', 'Skipped or todo test not on the allowlist: PRIVATE > x']) expect(publicProblem(other)).not.toMatch(/PRIVATE/);
  });
  it('the log counts as public on GitHub, and the run gets none of GitHub\'s own settings', () => {
    expect([isPublicLog({ GITHUB_ACTIONS: 'true' }), isPublicLog({ CI: 'true' }), isPublicLog({})]).toEqual([true, true, false]);
    expect(privateEnv({ PATH: 'p', CI: 'true', GITHUB_STEP_SUMMARY: 'f', GITHUB_ENV: 'f', ACTIONS_RUNTIME_TOKEN: 't' })).toEqual({ PATH: 'p', CI: 'true' });
  });
  it('a failed file is described line by line', () => {
    expect(faultLines({ broke: ['EBUSY'], failed: [{ title: 'line 3: one', why: ['Error', 'TypeError'] }, { title: 'line 4: two', why: [] }] })).toEqual(['its set-up or clean-up: EBUSY', 'line 3: one [Error; TypeError]', 'line 4: two']);
  });
});

describe('judging the main test run: each reason alone is enough for red', () => {
  const file = () => ({ file: 'a.test.ts', done: true, passed: 2, skipped: 0, broke: [] as string[], failed: [] as { title: string; why: string[] }[] });
  const good = () => ({ finished: true, files: [file()], unhandled: [] as string[] });
  it('a clean run passes', () => { expect(judgeTests({ status: 0 }, good())).toEqual({ ok: true, passed: 2, failed: 0, skipped: 0, problems: [] }); });
  it.each<[string, (s: any, run: any) => unknown]>([
    ['the exit code', (_s, run) => { run.status = 1; }],
    ['the run was killed', (_s, run) => { run.status = null; run.signal = 'SIGKILL'; }],
    ['the run did not start', (_s, run) => { run.error = new Error('x'); }],
    ['the run took too long', (_s, run) => { run.error = Object.assign(new Error('x'), { code: 'ETIMEDOUT' }); }],
    ['the run did not finish', (s) => { s.finished = false; }],
    ['a failed test', (s) => { s.files[0].failed.push({ title: 't', why: [] }); }],
    ['a failed set-up', (s) => { s.files[0].broke.push('Error'); }],
    ['an error outside every test', (s) => { s.unhandled.push('Error'); }],
    ['no test passed', (s) => { s.files[0].passed = 0; }],
    ['no files', (s) => { s.files = []; }],
  ])('%s', (_name, change) => { const s = good(); const run = { status: 0 }; change(s, run); expect(judgeTests(run, s).ok).toBe(false); });
  it('no result at all is red, and a stopped run says which files were still busy', () => {
    expect(judgeTests({ status: 0 }, undefined).ok).toBe(false);
    expect(judgeTests({ status: null }, { finished: false, files: [file(), { ...file(), file: 'slow.test.ts', done: false }], unhandled: [] }).problems.join()).toMatch(/still busy with slow\.test\.ts/);
  });
});

describe('the real scripts in a scratch project whose tests print a marker word', () => {
  const dirs: string[] = [];
  afterEach(async () => { for (const d of dirs.splice(0)) { try { rmSync(join(d, 'node_modules'), { force: true }); } catch { /* a junction is unlinked first so the repo's node_modules can never be walked */ } await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } }); // F-285: on Windows the folder can still be in use for a moment
  // Split, so that the word itself does not stand in the scratch test file: a title that does is public already.
  const MARK = "['PRI', 'VATE'].join('')";
  const PRINTS = `
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
const mark = ${MARK};
console.log(mark); console.error(mark); process.stdout.write(mark); process.stderr.write(mark); console.log('::error::' + mark);
spawnSync(process.execPath, ['-e', 'console.log("' + mark + '"); console.error("' + mark + '")'], { stdio: 'inherit' });
for (const k of ['GITHUB_STEP_SUMMARY', 'GITHUB_OUTPUT']) if (process.env[k]) appendFileSync(process.env[k], mark);
`;
  function scratch(kind: 'main' | 'browser', test: string, baseline = { testFiles: 1, tests: 2, allowedSkips: [] }) {
    const dir = mkdtempSync(join(tmpdir(), 'publiclog-')); dirs.push(dir);
    const put = (rel: string, text: string) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); };
    for (const f of ['vitest.config.ts', 'vitest.browser.config.ts', 'packages/service/test/global-setup.ts', 'packages/service/test/run-guards.ts', 'packages/service/test/gitcfg.ts', 'scripts/github-tests.mjs', 'scripts/test-faults.mjs', 'scripts/clickthrough.mjs', 'scripts/clickthrough-result.mjs',
      ...readdirSync(join(root, 'scripts', 'checks')).filter((n) => n.endsWith('.mjs')).map((n) => `scripts/checks/${n}`)]) { mkdirSync(dirname(join(dir, f)), { recursive: true }); copyFileSync(join(root, f), join(dir, f)); }
    put('package.json', '{"type":"module"}'); put('server-copy/mpmissions/types.xml', '<types/>'); put('docs/records/test-baseline.json', JSON.stringify(baseline)); put('packages/ui/index.html', '<p>a screen</p>');
    put(kind === 'main' ? 'packages/service/test/a.test.ts' : 'packages/ui/browser/a.browser.test.ts', test);
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction');
    return dir;
  }
  function run(dir: string, script: string) {
    const page = join(dir, 'public-page.md'); writeFileSync(page, '');
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VITEST|NODE_OPTIONS|GITHUB_|STUDIO_)/i.test(k))), CI: 'true', GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: page, GITHUB_OUTPUT: page, STUDIO_SHOTS: join(dir, 'shots') };
    const r = spawnSync(process.execPath, [join(dir, script)], { cwd: dir, encoding: 'utf8', env, timeout: 100000 });
    return { code: r.status, out: `${r.stdout}\n${r.stderr}`, page: readFileSync(page, 'utf8') };
  }
  const GREEN = `import { it } from 'vitest';${PRINTS}it('one', () => { console.error(mark); });\nit('two', () => { if (process.env.STUDIO_FAULTS || process.env.STUDIO_GUARDS) throw new Error('a test could write in the result'); });\n`;
  const RED = `import { it, expect, describe, afterAll } from 'vitest';${PRINTS}
it('a plain title', () => { expect(mark).toBe('x'); });
it.each([mark])('reads %s', (m) => { throw Object.assign(new Error(m), { name: m, code: m, path: '/tmp/studio-test-x/' + m }); });
describe('set', () => { it('fine', () => {}); afterAll(() => { throw new TypeError(mark); }); });
`;

  it.each([['main', 'scripts/github-tests.mjs', /ALL TESTS PASSED: 2 passed, 0 failed, 0 skipped, in 1 files\./], ['browser', 'scripts/clickthrough.mjs', /ALL CHECKS PASSED: 2 passed, 0 failed, 0 skipped\./]] as const)('%s tests: a green run that prints the word is green, and the word is not in the log or on the page of the run', (kind, script, said) => {
    const r = run(scratch(kind, GREEN), script); expect(r.code, r.out).toBe(0); expect(r.out).toMatch(said); expect(r.out + r.page).not.toMatch(/PRIVATE/);
  }, 120000);
  it.each([['main', 'scripts/github-tests.mjs'], ['browser', 'scripts/clickthrough.mjs']] as const)('%s tests: a red run is red and says which lines failed and what kind of error, without the word', (kind, script) => {
    const r = run(scratch(kind, RED, { testFiles: 1, tests: 3, allowedSkips: [] }), script); expect(r.code, r.out).not.toBe(0); expect(r.out + r.page).not.toMatch(/PRIVATE/);
    expect(r.out).toMatch(/line 9: a plain title \[AssertionError at packages\/[\w/.]+:9\]/); expect(r.out).toMatch(/line 10: a check whose title is made while it runs, so it is not shown here \[Error on a file in studio-test at /); expect(r.out).toMatch(/its set-up or clean-up: TypeError at packages\/[\w/.]+:11/);
  }, 120000);
  it('a test file that cannot be loaded, a run that ends itself and a run without tests are all red', () => {
    for (const test of [`import './nothing-here';\n`, `import { it } from 'vitest';\nit('one', () => {}); it('two', () => {});\nPromise.reject(new Error(${MARK}));\n`, `export {};\n`]) {
      const r = run(scratch('main', test), 'scripts/github-tests.mjs'); expect(r.code, r.out).not.toBe(0); expect(r.out).toMatch(/NOT PASSED/); expect(r.out).not.toMatch(/PRIVATE/);
    }
  }, 300000);
  it('a test run that breaks before any test is red and says so, without its message', () => {
    for (const [kind, config, script, said] of [['main', 'vitest.config.ts', 'scripts/github-tests.mjs', /NOT PASSED[\s\S]*did not get to its end/], ['browser', 'vitest.browser.config.ts', 'scripts/clickthrough.mjs', /The checks did not produce a result/]] as const) {
      const dir = scratch(kind, GREEN); writeFileSync(join(dir, config), `throw new Error(${MARK});\n`);
      const r = run(dir, script); expect(r.code, r.out).not.toBe(0); expect(r.out).toMatch(said); expect(r.out + r.page).not.toMatch(/PRIVATE/);
    }
  }, 240000);
  it.each([['main', 'scripts/github-tests.mjs'], ['browser', 'scripts/clickthrough.mjs']] as const)('%s tests: an error outside every test is red, with its kind and its file', (kind, script) => {
    const r = run(scratch(kind, `import { it } from 'vitest';\nit('one', () => {});\nit('two', async () => { setTimeout(() => { throw new TypeError(${MARK}); }, 1); await new Promise((done) => setTimeout(done, 200)); });\n`), script);
    expect(r.code, r.out).not.toBe(0); expect(r.out).toMatch(/an error outside every (test|check): TypeError (at|in) packages\/[\w/.]+\.test\.ts/); expect(r.out).not.toMatch(/PRIVATE/);
  }, 120000);
  it('a stopped browser run still names what had failed and what was busy', () => {
    const dir = scratch('browser', `import { it, expect } from 'vitest';\nit('one', () => { expect(${MARK}).toBe(1); });\n`);
    // the test runner is stopped from inside, as a crash or a time limit would, once the summary has both the failure of the first file and the start of the second
    writeFileSync(join(dir, 'packages/ui/browser/b.browser.test.ts'), `import { it } from 'vitest';\nimport { readFileSync } from 'node:fs';\nconst sofar = () => { try { return readFileSync(process.env.RUNNER_FAULTS, 'utf8'); } catch { return ''; } };\nit('waits', async () => {
  for (let i = 0; i < 600 && !(sofar().includes('AssertionError') && sofar().includes('b.browser')); i++) await new Promise((done) => setTimeout(done, 100));
  process.kill(Number(process.env.RUNNER_PID), 'SIGKILL'); await new Promise((done) => setTimeout(done, 5000));\n});\n`);
    writeFileSync(join(dir, 'vitest.browser.config.ts'), `process.env.RUNNER_PID = String(process.pid); process.env.RUNNER_FAULTS = process.env.STUDIO_FAULTS;\n${readFileSync(join(root, 'vitest.browser.config.ts'), 'utf8').replace('test: {', 'test: { maxWorkers: 2,')}`); // two at once, also on a machine with one processor
    const r = run(dir, 'scripts/clickthrough.mjs'); expect(r.code, r.out).not.toBe(0); expect(r.out).not.toMatch(/PRIVATE/);
    expect(r.out).toMatch(/FAIL {2}a: line 2: one \[AssertionError at packages\/ui\/browser\/a\.browser\.test\.ts:2\]/); expect(r.out).toMatch(/did not produce a result.* Still busy: b\./);
  }, 120000);
  it('the checks around the run still make it red and are named: a changed server file, a lost test, a skipped test', () => {
    const change = "import { it } from 'vitest';\nimport { writeFileSync } from 'node:fs';\nit('one', () => {}); it('two', () => { writeFileSync('server-copy/mpmissions/types.xml', 'x'); });\n";
    const wrote = run(scratch('main', change), 'scripts/github-tests.mjs'); expect(wrote.code, wrote.out).not.toBe(0); expect(wrote.out).toMatch(/server-copy\/ changed during the test run/);
    const seen = run(scratch('browser', change), 'scripts/clickthrough.mjs'); expect(seen.code, seen.out).not.toBe(0); expect(seen.out).toMatch(/server-copy\/ changed during the test run/);
    const skip = run(scratch('main', `import { it } from 'vitest';\nit('one', () => {}); it.skip('two ' + ${MARK}, () => {});\n`, { testFiles: 1, tests: 3, allowedSkips: [] }), 'scripts/github-tests.mjs');
    expect(skip.code, skip.out).not.toBe(0); expect(skip.out).toMatch(/Only 2 tests were registered; the baseline has 3/); expect(skip.out).toMatch(/A skipped or todo test in packages\/service\/test\/a\.test\.ts is not listed/); expect(skip.out).not.toMatch(/PRIVATE/);
    const list = scratch('main', GREEN); writeFileSync(join(list, 'docs/records/test-baseline.json'), 'PRIVATE');
    const broken = run(list, 'scripts/github-tests.mjs'); expect(broken.code, broken.out).not.toBe(0); expect(broken.out).toMatch(/test-baseline\.json could not be read or compared/); expect(broken.out).not.toMatch(/PRIVATE/);
  }, 300000);
  it('GitHub runs the tests only through these scripts, as the last step of the job, with the private files put in place just before; it uploads nothing', () => {
    const lines = readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8').split(/\r?\n/).filter((l) => l.trim() && !/^\s*#/.test(l));
    expect(lines.filter((l) => /vitest|upload|artifact|actions\/cache|continue-on-error/i.test(l))).toEqual([]);
    const jobs = lines.join('\n').split(/\n(?=  [\w-]+:$)/m).filter((j) => /FIXTURES_TOKEN/.test(j));
    const steps = jobs.map((j) => j.split(/\n(?=      - )/).slice(-3).map((s, i) => i === 2 ? s.trim() : s.trim().split('\n')[0])); // the test step is compared whole: nothing may be added to it
    expect(steps).toEqual(['- id: tests\n        run: node scripts/github-tests.mjs', '- run: npm run clickthrough'].map((tests) => ['- name: Fetch private fixtures', '- name: Place fixtures', tests]));
    for (const j of jobs) expect(j.match(/FIXTURES_TOKEN/g)).toHaveLength(1);
  });
});
