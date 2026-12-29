// A pull request that loses a test, or swaps it for another, is red, also when the lowest number in docs/records/test-baseline.json is behind (Codex X-5, 28 Dec 2026).
// First the comparison by itself (goneTests in scripts/checks/test-baseline.mjs), then the real scripts in two small scratch projects: the branch, and the pull request into it. What ci.yml does is compared word for word in test-parts.test.ts.
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { goneTests, type Counted, type GoneTests } from '../../../scripts/checks/test-baseline.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));

describe('comparing with the branch, file by file and name by name', () => {
  const t = (...names: string[]) => names.map((full, n) => ({ full, title: full, line: n + 1 })); const f = (file: string, names: string[], broke = false) => ({ file, broke, names: t(...names) });
  const counted = (...files: ReturnType<typeof f>[]) => ({ files, unhandled: 0 }); const show = (file: string, title: string) => `<${file} ${title}>`;
  const code = (file: string, ...names: string[]) => createHash('sha256').update(JSON.stringify(names.map((n) => `${show(file, n)}#1`).sort())).digest('hex').slice(0, 8);
  const before = () => counted(f('a', ['1', '2', '3']), f('b', ['1', '2', '3', '4', '5'])); const less = counted(f('a', ['1', '2', '3']), f('b', ['1', '2', '4', '5']));
  const line = (over: Partial<GoneTests> = {}): GoneTests => ({ file: 'b', gone: 1, tests: code('b', '3'), reason: 'said twice', ...over });
  const judge = (now: Counted, lines?: unknown, used?: unknown, there: Counted = before()) => goneTests(there, now, lines, used, show);
  it('the same tests, in any order, more tests and new files need nothing', () => {
    for (const now of [counted(f('b', ['5', '4', '3', '2', '1']), f('a', ['1', '2', '3'])), counted(f('a', ['0', '1', '2', '3']), f('b', ['1', '2', '3', '4', '5', '5']), f('c', ['1']))]) expect(judge(now)).toEqual({ ok: true, tests: 8, files: 2, notes: [], problems: [] });
  });
  it('one test less in a file is red and names it, however many there are elsewhere', () => {
    const r = judge(counted(f('a', ['1', '2', '3', '4', '5']), f('b', ['1', '2', '4', '5']), f('c', ['3']))); expect(r.ok).toBe(false); expect(r.problems).toEqual([expect.stringMatching(/^b: 1 test\(s\) of the branch this goes into are not here \(a name includes the headings it stands under\): line 3: <b 3>\. .*\{ "file": "b", "gone": 1, "tests": "[0-9a-f]{8}", "reason": "\.\.\." \}$/)]);
  });
  it('a test swapped for another, a renamed one, and one of two with the same name are red, although the number is the same or higher', () => {
    expect(judge(counted(f('a', ['1', '2', '3']), f('b', ['1', '2', 'wording', '4', '5', '6']))).problems).toEqual([expect.stringMatching(/^b: 1 test\(s\).*line 3: <b 3>/)]);
    expect(judge(counted(f('a', ['1', '1', '2'])), undefined, undefined, counted(f('a', ['1', '1', '1']))).problems).toEqual([expect.stringMatching(/^a: 1 test\(s\)/)]);
  });
  it('a file that is gone, or has another name, is red; ten names are shown and the rest is counted', () => {
    expect(judge(counted(f('a', ['1', '2', '3']), f('b2', ['1', '2', '3', '4', '5']))).problems).toEqual([expect.stringMatching(/^b: 5 test\(s\).*"gone": 5/)]);
    const many = judge(counted(f('b', ['1'])), undefined, undefined, counted(f('a', Array.from({ length: 12 }, (_, n) => `n${n}`)))).problems[0]!; expect(many).toContain('line 10: <a n9>; and 2 more.'); expect(many).not.toContain('n10');
  });
  it('a test marked as expected to fail is red, new or not, and no line helps (F-628)', () => {
    const marked = { files: before()!.files.map((x) => ({ ...x, names: x.names.map((n) => ({ ...n, ...(x.file === 'b' && n.full === '3' && { fails: true }) })) })), unhandled: 0 };
    for (const lines of [[], [line()]]) expect(judge(marked, lines)).toMatchObject({ ok: false, problems: [expect.stringMatching(/^b: 1 test\(s\) marked as expected to fail \(\.fails\), line 3: /)] });
    expect(judge(before(), [], [], marked).ok).toBe(true); // taking the mark out is fine
  });
  it('a new line with a reason allows exactly that, and it is said', () => {
    expect(judge(less, [line()])).toMatchObject({ ok: true, problems: [], notes: ['b: 1 test(s) of the branch this goes into are not here (a name includes the headings it stands under): line 3: <b 3>. A new line in docs/records/test-baseline.json lets this through. This check cannot see whether the owner agreed to that line: whoever reviews or merges this has to find the owner\'s typed yes to it first.'] });
    expect(judge(counted(f('a', ['1', '2', '3'])), [line({ gone: 5, tests: code('b', '5', '4', '3', '2', '1') })]).ok).toBe(true); for (const older of [{ reason: 'an earlier one' }, { tests: code('b', '1') }]) expect(judge(less, [line()], [line(older)]).ok).toBe(true); // an older line beside it does not matter
    const turned = counted(f('a', ['3', '2', '1'])); const two = [line({ file: 'a', gone: 2, tests: code('a', '1', '3') })]; for (const there of [counted(f('a', ['1', '2', '3'])), turned]) expect(judge(counted(f('a', ['2'])), two, [], there).ok).toBe(true); // in any order
  });
  it('a line never covers another test, also when the log shows the same words for both', () => {
    const hidden = (names: string[]) => ({ files: [{ file: 'a', broke: false, names: t(...names) }], unhandled: 0 }); const there = hidden(['1', '2', '3']); const run = (now: string[], lines: unknown) => goneTests(there, hidden(now), lines, [], () => 'not shown');
    const lineFor = (now: string[]) => [{ ...JSON.parse(/\{ "file".*\}/.exec(run(now, []).problems[0]!)![0]), reason: 'x' }];
    const each = [['2', '3'], ['1', '3'], ['1', '2']]; for (const gone of each) for (const yes of each) expect(run(gone, lineFor(yes)).ok).toBe(gone === yes);
    expect(run(['3'], lineFor(['1'])).ok).toBe(false); expect(run(['3'], lineFor(['3'])).ok).toBe(true);
  });
  it.each<[string, unknown, unknown]>([
    ['for another file', [line({ file: 'a' })], []], ['with a lower number', [line({ gone: 0 })], []], ['with a higher number', [line({ gone: 2 })], []], ['without a number', [{ ...line(), gone: undefined }], []], ['for another test of the file', [line({ tests: code('b', '4') })], []], ['without the code of the tests', [{ ...line(), tests: undefined }], []],
    ['without a reason', [line({ reason: ' ' })], []], ['with no reason at all', [{ ...line(), reason: undefined }], []], ['with a reason that is no text', [{ ...line(), reason: ['x'] }], []], ['that the branch has already', [line()], [line()]],
  ])('a line %s allows nothing', (_what, lines, used) => { expect(judge(less, lines, used).ok).toBe(false); });
  it.each([undefined, null, {}, 'x', 5, [null], ['x'], [[]], { file: 'b', gone: 1, tests: '00000000', reason: 'not in a list' }])('something else than a list of lines (%j) allows nothing and breaks nothing', (wrong) => {
    expect(judge(less, wrong).ok).toBe(false); expect(judge(less, [line()], wrong).ok).toBe(true);
  });
  it('without a whole count of both sides it is red', () => {
    for (const none of [undefined, counted(), { ...before(), unhandled: 1 }]) { expect(goneTests(none, before(), [], [], show)).toMatchObject({ ok: false, problems: [expect.stringMatching(/of the branch this goes into could not be counted/)] }); expect(judge(none)).toMatchObject({ ok: false, problems: [expect.stringMatching(/tests here could not be counted/)] }); }
  });
  it('a file that does not load there, or holds no test there, is red until a new line says that somebody looked', () => {
    for (const [names, broke, gone] of [[['1'], true, []], [['9'], true, ['9']], [[], true, []], [[], false, []]] as const) {
      const there = counted(f('b', [...names], broke)); const now = counted(f('b', ['1', '2']));
      expect(judge(now, [], [], there)).toMatchObject({ ok: false, problems: [expect.stringMatching(/^b does not load on the branch this goes into/)] }); expect(judge(now, [line({ gone: gone.length, tests: code('b', ...gone) })], [], there).ok).toBe(true);
    }
  });
  it('a file that does not load here is red, and no line helps', () => { const now = counted(f('a', ['1', '2', '3']), f('b', [], true)); for (const lines of [[], [line({ gone: 5 })]]) expect(judge(now, lines)).toMatchObject({ ok: false, problems: ['b does not load, so its tests could not be compared.'] }); });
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
    const dir = mkdtempSync(join(tmpdir(), 'gonetests-')); dirs.push(dir);
    project(join(dir, 'before'), { a: file(`it('one more', () => {});\n`), b: file(''), [SCREEN]: screen(2) }, theirs); project(join(dir, 'pr'), { [SCREEN]: screen(2), ...mine }, baseline);
    mkdirSync(join(dir, 'pr/server-copy')); writeFileSync(join(dir, 'pr/server-copy/names.txt'), 'x\ny\nPRIVATE\n'); return dir; // 5 tests in a, 4 in b, 2 for the browser
  }
  function run(dir: string, more: Record<string, string> = { STUDIO_BEFORE: '../before' }) {
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VITEST|NODE_OPTIONS|GITHUB_|STUDIO_)/i.test(k))), CI: 'true', GITHUB_ACTIONS: 'true', ...more };
    const r = spawnSync(process.execPath, [join(dir, 'pr/scripts/github-tests.mjs')], { cwd: join(dir, 'pr'), encoding: 'utf8', env, timeout: 100000 }); const out = `${r.stdout}\n${r.stderr}`; expect(out).not.toMatch(/PRIVATE/); return { code: r.status, out };
  }
  const same = { a: file(`it('one more', () => {});\n`), b: file('') };

  it('a pull request that adds a test is green, and says with how many it was compared, also when the branch has another script that counts, or none', () => {
    const more = { ...same, b: file(`it('new', () => {});\n`) }; const old = both(more); writeFileSync(join(old, 'before/scripts/count-tests.mjs'), 'process.exit(0);\n'); const other = run(old); expect(other.code, other.out).toBe(0);
    const dir = both(more); rmSync(join(dir, 'before/scripts/count-tests.mjs')); const r = run(dir); expect(r.code, r.out).toBe(0); expect(r.out).toContain('ALL TESTS PASSED: 10 passed'); expect(r.out).toContain('The branch this goes into has 11 tests in 3 files, with the browser tests');
  }, 120000);
  it('a pull request that swaps one for another is red, although the number is higher than on the branch, and the log names it; a line with a reason makes it green, once', () => {
    const lost = { a: file(`it('another', () => {});\n`), b: file(`it('new', () => {}); it('newer', () => {});\n`) };
    const r = run(both(lost)); expect(r.code, r.out).not.toBe(0); expect(r.out).toMatch(/NOT PASSED: 11 passed, 0 failed/); expect(r.out).toContain(`  - ${A}: 1 test(s) of the branch this goes into are not here (a name includes the headings it stands under): line 6: one more. Put them back`); expect(r.out).not.toContain('all of them are here too');
    const line = { ...JSON.parse(/\{ "file".*?\}/.exec(r.out)![0]), reason: 'here' }; expect(line).toMatchObject({ file: A, gone: 1 }); // as the log gives it
    const said = run(both(lost, { ...low, goneTests: [line] })); expect(said.code, said.out).toBe(0); expect(said.out).toContain(`  note: ${A}: 1 test(s) of the branch this goes into are not here (a name includes the headings it stands under): line 6: one more. A new line in docs/records/test-baseline.json lets this through. This check cannot see whether the owner agreed`);
    const other = run(both({ ...lost, a: `${lost.a.replace('has none of', 'has nothing of')}it('one more', () => {});\n` }, { ...low, goneTests: [line] })); expect(other.code, other.out).not.toBe(0); expect(other.out).toContain(`${A}: 1 test(s)`); // the yes was for another test
    const used = run(both(lost, { ...low, goneTests: [line] }, { ...low, goneTests: [line] })); expect(used.code, used.out).not.toBe(0);
  }, 240000);
  it('the name of a test that was made from a private file is not shown, only its line', () => {
    const r = run(both({ ...same, a: `import { it } from 'vitest';\nit('has none of the settings of the run', () => {}); it('one more', () => {});\n` })); expect(r.code, r.out).not.toBe(0);
    expect(r.out).toContain(`${A}: 3 test(s) of the branch this goes into are not here (a name includes the headings it stands under): line 4: a check whose title is made while it runs, so it is not shown here; line 4:`); // run() looks for the word itself
  }, 120000);
  it('a test under another heading is another test', () => {
    const under = (heading: string) => `import { describe, it } from 'vitest';\ndescribe('${heading}', () => { it('one', () => {}); });\n`; const dir = both({ ...same, b: under('new') }); writeFileSync(join(dir, 'before/packages/service/test/b.test.ts'), under('old'));
    const r = run(dir); expect(r.code, r.out).not.toBe(0); expect(r.out).toContain('b.test.ts: 1 test(s) of the branch this goes into are not here (a name includes the headings it stands under): line 2: one. Put them back');
  }, 120000);
  it('a test turned into one that is expected to fail is red, in the main tests and in the browser tests, by any way of marking it', () => {
    const b = same.b.replace("it('has none", "it.concurrent.fails('has none"); const whole = `import { describe, it } from 'vitest';\ndescribe('x', { fails: true }, () => { for (const n of [1, 2]) it('is only counted here ' + n, () => {}); });\n${screen(2).split('\n').slice(1).join('\n')}`;
    const r = run(both({ ...same, b, [SCREEN]: whole })); expect(r.code, r.out).not.toBe(0); expect(r.out).toContain('b.test.ts: 1 test(s) marked as expected to fail (.fails), line 5: '); expect(r.out).toContain(`${SCREEN}: 2 test(s) marked as expected to fail (.fails), line 2, 2: `);
  }, 120000);
  it('a listed skipped test counts as there', () => {
    const r = run(both({ ...same, b: same.b.replace("it('has none", "it.skip('has none") }, { ...low, allowedSkips: [{ file: 'packages/service/test/b.test.ts', name: 'has none of the settings of the run', reason: 'here' }] })); expect(r.code, r.out).toBe(0); expect(r.out).toContain('8 passed, 0 failed, 1 skipped');
  }, 120000);
  it('a browser test less is red too, and so is a browser test file that is gone (F-625)', () => {
    const less = run(both({ ...same, [SCREEN]: screen(1) })); expect(less.code, less.out).not.toBe(0); expect(less.out).toContain(`  - ${SCREEN}: 1 test(s) of the branch this goes into are not here (a name includes the headings it stands under): line 3: `);
    const dir = both({ ...same, 'packages/ui/browser/other.browser.test.ts': screen(3) }); rmSync(join(dir, 'pr', SCREEN)); const file = run(dir); expect(file.code, file.out).not.toBe(0); expect(file.out).toContain(`  - ${SCREEN}: 2 test(s)`);
    const more = run(both({ ...same, [SCREEN]: screen(3) })); expect(more.code, more.out).toBe(0);
  }, 240000);
  it('it is red when the branch is not there or cannot be counted, whole', () => {
    const missing = run(both(same), { STUDIO_BEFORE: '../nothing' }); expect(missing.code, missing.out).not.toBe(0); expect(missing.out).toMatch(/could not be counted, so it is not certain that no test got lost/);
    const change = (rel: string, text: string) => { const d = both(same); mkdirSync(dirname(join(d, rel)), { recursive: true }); writeFileSync(join(d, rel), text); return d; }; const stop = `throw new Error(${MARK});\n`;
    for (const d of [change('before/vitest.config.ts', stop), change('before/vitest.browser.config.ts', stop), change('pr/vitest.browser.config.ts', stop),
      change('before/packages/service/test/b.test.ts', `process.kill(process.pid, 'SIGKILL');\n`), // the counting itself is hit, as by a machine without memory
      change('before/reference', 'a file where the folder of private files has to go')]) { mkdirSync(join(d, 'pr/reference'), { recursive: true }); const r = run(d); expect(r.code, r.out).not.toBe(0); expect(r.out).toMatch(/NOT PASSED: 9 passed, 0 failed[\s\S]*could not be counted/); }
    const lame = run(change(`before/${A}`, stop)); expect(lame.code, lame.out).not.toBe(0); expect(lame.out).toContain(`${A} does not load on the branch this goes into`);
  }, 400000);
  it('a copy that somebody works in is never overwritten: a folder that has server files is not counted', () => {
    const dir = both(same); mkdirSync(join(dir, 'before/server-copy')); writeFileSync(join(dir, 'before/server-copy/names.txt'), 'mine\n'); const r = run(dir); expect(r.code, r.out).not.toBe(0); expect(r.out).toMatch(/could not be counted/); expect(readFileSync(join(dir, 'before/server-copy/names.txt'), 'utf8')).toBe('mine\n');
  }, 120000);
  it('a test file that does not load here is said once as that; a part and a run on a PC compare nothing', () => {
    const broke = run(both({ ...same, b: `import './nothing-here';\n` })); expect(broke.code, broke.out).not.toBe(0); expect(broke.out).toContain('FAIL packages/service/test/b.test.ts'); expect(broke.out).toContain('b.test.ts does not load, so its tests could not be compared.'); expect(broke.out).not.toContain('Put them back');
    const dir = both(same); for (const more of [{}, { STUDIO_BEFORE: '../nothing', STUDIO_TEST_PART: '1/2' }]) { const r = run(dir, more as Record<string, string>); expect(r.code, r.out).toBe(0); expect(r.out).not.toMatch(/branch this goes into/); }
  }, 240000);
});
