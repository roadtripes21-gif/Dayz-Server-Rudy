// A pull request that loses tests is red, also when the lowest number in docs/records/test-baseline.json is behind (Codex X-5, 28 Dec 2026).
// First the comparison by itself (fewerTests in scripts/checks/test-baseline.mjs), then the real scripts in two small scratch projects: the branch, and the pull request into it. What ci.yml does is compared word for word in test-parts.test.ts.
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fewerTests, type FewerTests } from '../../../scripts/checks/test-baseline.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));

describe('comparing with the branch, file by file', () => {
  const before = () => ({ files: [{ file: 'a', tests: 3, broke: false }, { file: 'b', tests: 5, broke: false }] });
  const line = (over: Partial<FewerTests> = {}): FewerTests => ({ file: 'b', from: 5, to: 4, reason: 'said twice', ...over });
  const less = [{ file: 'a', tests: 3 }, { file: 'b', tests: 4 }];
  it('the same tests, more tests and new files need nothing', () => {
    expect(fewerTests(before(), [{ file: 'b', tests: 5 }, { file: 'a', tests: 3 }])).toEqual({ ok: true, tests: 8, files: 2, notes: [], problems: [] });
    expect(fewerTests(before(), [{ file: 'a', tests: 4 }, { file: 'b', tests: 5 }, { file: 'c', tests: 1 }])).toEqual({ ok: true, tests: 8, files: 2, notes: [], problems: [] });
  });
  it('one test fewer in a file is red and names the file and both numbers, however many there are elsewhere', () => {
    const r = fewerTests(before(), [{ file: 'a', tests: 30 }, { file: 'b', tests: 4 }, { file: 'c', tests: 50 }]); expect(r.ok).toBe(false); expect(r.problems).toEqual([expect.stringMatching(/^b has 4 tests; on the branch this goes into it has 5\. .*"from": 5, "to": 4 and the reason/)]);
  });
  it('a file that is gone, or has another name, is red', () => { expect(fewerTests(before(), [{ file: 'a', tests: 3 }, { file: 'b2', tests: 5 }]).problems).toEqual([expect.stringMatching(/^b has 0 tests; on the branch this goes into it has 5/)]); });
  it('a new line with a reason allows exactly that, and it is said', () => {
    expect(fewerTests(before(), less, [line()])).toMatchObject({ ok: true, problems: [], notes: ['b has 4 tests, 5 before: allowed by a new line in docs/records/test-baseline.json.'] });
    expect(fewerTests(before(), [{ file: 'a', tests: 3 }], [line({ to: 0 })]).ok).toBe(true);
    expect(fewerTests(before(), less, [line()], [line({ reason: 'an earlier one' })]).ok).toBe(true); // an older line beside it does not matter
  });
  it.each<[string, FewerTests[], FewerTests[]]>([
    ['for another file', [line({ file: 'a' })], []], ['from another number', [line({ from: 6 })], []], ['to a lower number', [line({ to: 3 })], []], ['to a higher number', [line({ to: 5 })], []],
    ['without a reason', [line({ reason: ' ' })], []], ['with no reason at all', [{ file: 'b', from: 5, to: 4 } as FewerTests], []], ['that the branch has already', [line()], [line()]],
  ])('a line %s allows nothing', (_what, lines, used) => { expect(fewerTests(before(), less, lines, used).ok).toBe(false); });
  it('without a count of the branch it is red; a file that does not load there is only named', () => {
    for (const none of [undefined, { files: [] }]) expect(fewerTests(none, less)).toMatchObject({ ok: false, problems: [expect.stringMatching(/could not be counted/)] });
    expect(fewerTests({ files: [{ file: 'b', tests: 5, broke: true }] }, less)).toMatchObject({ ok: true, notes: [expect.stringMatching(/^b could not be counted on the branch/)] });
  });
});

describe('the real scripts: a branch, and a pull request into it', () => {
  const dirs: string[] = [];
  afterEach(async () => { for (const d of dirs.splice(0)) { for (const p of ['pr', 'before']) { try { rmSync(join(d, p, 'node_modules'), { force: true }); } catch { /* a junction is unlinked first so the repo's node_modules can never be walked */ } } await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } });
  const MARK = "['PRI', 'VATE'].join('')"; // split, so that the word itself does not stand in the scratch test file
  /** A test for each line of a private file, which is only in the pull request's copy as on GitHub, and one more. It prints a word that may not reach the log. */
  const file = (extra: string) => `import { it, expect } from 'vitest';\nimport { readFileSync } from 'node:fs';\nconsole.log(${MARK});\nit.each(readFileSync('server-copy/names.txt', 'utf8').trim().split('\\n'))('reads %s', () => {});\nit('has none of the settings of the run', () => { expect(process.env.STUDIO_BEFORE).toBeUndefined(); });\n${extra}`;
  const project = (dir: string, tests: Record<string, string>, baseline: object) => {
    const put = (rel: string, text: string) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); };
    for (const f of ['vitest.config.ts', 'vitest.browser.config.ts', 'packages/service/test/global-setup.ts', 'packages/service/test/run-guards.ts', 'packages/service/test/gitcfg.ts', 'scripts/github-tests.mjs', 'scripts/count-tests.mjs', 'scripts/test-faults.mjs', 'scripts/clickthrough-result.mjs',
      ...readdirSync(join(root, 'scripts', 'checks')).filter((n) => n.endsWith('.mjs')).map((n) => `scripts/checks/${n}`)]) { mkdirSync(dirname(join(dir, f)), { recursive: true }); copyFileSync(join(root, f), join(dir, f)); }
    put('package.json', '{"type":"module"}'); put('docs/records/test-baseline.json', JSON.stringify(baseline));
    for (const [name, text] of Object.entries(tests)) put(name.includes('/') ? name : `packages/service/test/${name}.test.ts`, text);
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction');
  };
  const SCREEN = 'packages/ui/browser/s.browser.test.ts'; const screen = (n: number) => `import { it } from 'vitest';\nconsole.log(${MARK});\nfor (const n of [1, 2, 3].slice(0, ${n})) it('is only counted here ' + n, () => { throw new Error('ran'); });\n`;
  const A = 'packages/service/test/a.test.ts'; const low = { testFiles: 1, tests: 1, allowedSkips: [] }; // far behind, as it was
  function both(mine: Record<string, string>, baseline: object = low, theirs: object = low) {
    const dir = mkdtempSync(join(tmpdir(), 'fewertests-')); dirs.push(dir);
    project(join(dir, 'before'), { a: file(`it('one more', () => {});\n`), b: file(''), [SCREEN]: screen(2) }, theirs); project(join(dir, 'pr'), { [SCREEN]: screen(2), ...mine }, baseline);
    mkdirSync(join(dir, 'pr/server-copy')); writeFileSync(join(dir, 'pr/server-copy/names.txt'), 'x\ny\nz\n'); return dir; // 5 tests in a, 4 in b, 2 for the browser
  }
  function run(dir: string, more: Record<string, string> = { STUDIO_BEFORE: '../before' }) {
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VITEST|NODE_OPTIONS|GITHUB_|STUDIO_)/i.test(k))), CI: 'true', GITHUB_ACTIONS: 'true', ...more };
    const r = spawnSync(process.execPath, [join(dir, 'pr/scripts/github-tests.mjs')], { cwd: join(dir, 'pr'), encoding: 'utf8', env, timeout: 100000 }); const out = `${r.stdout}\n${r.stderr}`; expect(out).not.toMatch(/PRIVATE/); return { code: r.status, out };
  }
  const same = { a: file(`it('one more', () => {});\n`), b: file('') };

  it('a pull request that adds a test is green, and says with how many it was compared, also when the branch has another script that counts, or none', () => {
    const dir = both({ ...same, b: file(`it('new', () => {});\n`) }); writeFileSync(join(dir, 'before/scripts/count-tests.mjs'), 'process.exit(0);\n'); const other = run(dir); expect(other.code, other.out).toBe(0);
    rmSync(join(dir, 'before/scripts/count-tests.mjs')); const r = run(dir); expect(r.code, r.out).toBe(0); expect(r.out).toContain('ALL TESTS PASSED: 10 passed'); expect(r.out).toContain('The branch this goes into has 11 tests in 3 files, with the browser tests');
  }, 120000);
  it('a pull request that loses one is red, although it has more tests than the branch and than the lowest number; a line with a reason makes it green', () => {
    const lost = { a: file(''), b: file(`it('new', () => {}); it('newer', () => {});\n`) };
    const r = run(both(lost)); expect(r.code, r.out).not.toBe(0); expect(r.out).toMatch(/NOT PASSED: 10 passed, 0 failed/); expect(r.out).toContain(`  - ${A} has 4 tests; on the branch this goes into it has 5.`); expect(r.out).not.toContain('none of its files has fewer');
    const line = { file: A, from: 5, to: 4, reason: 'here' }; const said = run(both(lost, { ...low, fewerTests: [line] })); expect(said.code, said.out).toBe(0); expect(said.out).toContain(`  note: ${A} has 4 tests, 5 before: allowed by a new line`);
    const used = run(both(lost, { ...low, fewerTests: [line] }, { ...low, fewerTests: [line] })); expect(used.code, used.out).not.toBe(0);
  }, 240000);
  it('a listed skipped test counts as there', () => {
    const r = run(both({ ...same, b: same.b.replace("it('has none", "it.skip('has none") }, { ...low, allowedSkips: [{ file: 'packages/service/test/b.test.ts', name: 'has none of the settings of the run', reason: 'here' }] })); expect(r.code, r.out).toBe(0); expect(r.out).toContain('8 passed, 0 failed, 1 skipped');
  }, 120000);
  it('a browser test less is red too, and so is a browser test file that is gone (F-625)', () => {
    for (const [mine, n] of [[{ ...same, [SCREEN]: screen(1) }, 1], [{ ...same, [SCREEN]: screen(3).replaceAll('it(', 'void (') }, 0]] as const) { const r = run(both(mine)); expect(r.code, r.out).not.toBe(0); expect(r.out).toContain(`  - ${SCREEN} has ${n} tests; on the branch this goes into it has 2.`); }
    const more = run(both({ ...same, [SCREEN]: screen(3) })); expect(more.code, more.out).toBe(0);
  }, 240000);
  it('it is red when the branch is not there or cannot be counted, and no comparison is asked of a part, of a short run or of a run on a PC', () => {
    const dir = both(same); const missing = run(dir, { STUDIO_BEFORE: '../nothing' }); expect(missing.code, missing.out).not.toBe(0); expect(missing.out).toMatch(/could not be counted, so it is not certain that no test got lost/);
    writeFileSync(join(dir, 'before/vitest.config.ts'), `throw new Error(${MARK});\n`); const broken = run(dir); expect(broken.code, broken.out).not.toBe(0); expect(broken.out).toMatch(/could not be counted/);
    for (const side of ['before', 'pr']) { const d = both(same); writeFileSync(join(d, side, 'vitest.browser.config.ts'), `throw new Error(${MARK});\n`); const r = run(d); expect(r.code, r.out).not.toBe(0); expect(r.out).toMatch(/could not be counted/); }
    for (const more of [{}, { STUDIO_BEFORE: '../nothing', STUDIO_TEST_PART: '1/2' }]) { const r = run(dir, more as Record<string, string>); expect(r.code, r.out).toBe(0); expect(r.out).not.toMatch(/branch this goes into/); }
  }, 300000);
});
