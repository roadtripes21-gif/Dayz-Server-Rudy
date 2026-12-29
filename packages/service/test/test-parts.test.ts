// The Windows tests on GitHub run in parts (owner's yes, 26 Dec 2026; eight since 28 Dec 2026). Together they must be exactly the tests of one run, so every way of losing one is tried here:
// first how the files are divided and the comparison by itself (scripts/checks/test-parts.mjs), then the real scripts in a small scratch project, then the workflow file.
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { testSourceFiles } from '../../../scripts/checks/test-baseline.mjs';
import { divide, divisionCode, judgeParts, readPart } from '../../../scripts/checks/test-parts.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));

describe('dividing the test files', () => {
  it('the slow ones are spread, each into the part with the least to do, and the slowest comes first', () => {
    expect(divide(['a', 'b', 'c', 'd', 'e'], { a: 30, b: 90, c: 40, d: 60, e: 20 }, 2)).toEqual([['b', 'a'], ['d', 'c', 'e']]);
    expect(divide(['b', 'a', 'c'], { a: 30, b: 90, c: 40 }, 2)).toEqual(divide(['c', 'b', 'a'], { c: 40, b: 90, a: 30 }, 2)); // every machine gets the same answer, in whatever order it finds the files
    expect(divide(['c', 'a', 'd', 'b'], undefined, 2)).toEqual(divide(['b', 'd', 'a', 'c'], undefined, 2)); // also for the many that count the same: no part could see it if two machines divided differently
  });
  it.each<[string, unknown]>([['no list of times', undefined], ['a list that is no list', 'x'], ['wrong times', { a: -1, b: 'long', c: NaN, d: null, e: Infinity, toString: 3 }], ['a file that is gone, and one that is new', { z: 900, a: 30 }]])('with %s every file is still in one part, and no part is empty', (_what, times) => {
    const files = ['a', 'b', 'c', 'd', 'e', 'toString', 'f']; const parts = divide(files, times, 3); expect(parts).toHaveLength(3); expect(parts.flat().sort()).toEqual([...files].sort()); for (const p of parts) expect(p.length).toBeGreaterThan(0);
  });
  it('the real files with the real times: every file in one of the eight parts, and the parts about equally long', () => {
    const { seconds } = JSON.parse(readFileSync(join(root, 'docs/records/test-times.json'), 'utf8')) as { seconds: Record<string, number> }; const files = testSourceFiles(root).map(([f]) => f);
    const parts = divide(files, seconds, 8); expect(parts.flat().sort()).toEqual([...files].sort()); expect(divide([...files].reverse(), seconds, 8)).toEqual(parts);
    expect(Object.keys(seconds).filter((f) => files.includes(f)).length).toBeGreaterThan(50); const long = parts.map((p) => p.reduce((n, f) => n + (seconds[f] ?? 5), 0)); expect(Math.max(...long) - Math.min(...long)).toBeLessThan(60); // added up over the files that run beside each other
  });
});

describe('comparing the parts', () => {
  const baseline = { testFiles: 3, tests: 6, allowedSkips: [{ file: 'c', name: 'x', reason: 'r' }] };
  const own = () => [{ file: 'a', passed: 2, tests: 2 }, { file: 'b', passed: 1, tests: 1 }];
  const other = () => ({ files: [{ file: 'c', tests: 3, skipped: 1, broke: false }], unhandled: 0 });
  it('two parts that hold every file once, and enough tests, are fine', () => {
    expect(judgeParts(baseline, own(), [other()], ['a', 'b', 'c'])).toEqual({ ok: true, files: 3, tests: 6, notes: [], problems: [] });
  });
  it('more tests than the baseline gives the same note as a run of everything', () => {
    expect(judgeParts({ ...baseline, tests: 5 }, own(), [other()], ['a', 'b', 'c'])).toMatchObject({ ok: true, notes: [expect.stringMatching(/^There are more tests than the baseline \(6 tests in 3 files, baseline 5 in 3\)/)] });
  });
  it.each<[string, RegExp, () => ReturnType<typeof judgeParts>]>([
    ['a file in no part', /1 test file\(s\) in none of the parts: d/, () => judgeParts(baseline, own(), [other()], ['a', 'b', 'c', 'd'])],
    ['a file in both parts', /1 test file\(s\) in more than one part: a/, () => judgeParts(baseline, own(), [{ ...other(), files: [...other().files, { file: 'a', tests: 2, skipped: 0, broke: false }] }], ['a', 'b', 'c'])],
    ['a file that is not on disk', /1 test file\(s\) in a part but not on disk: b/, () => judgeParts(baseline, own(), [other()], ['a', 'c'])],
    ['a test less than the baseline', /Only 6 tests were registered; the baseline has 7/, () => judgeParts({ ...baseline, tests: 7 }, own(), [other()], ['a', 'b', 'c'])],
    ['a file less than the baseline', /Only 3 test files ran; the baseline has 4/, () => judgeParts({ ...baseline, testFiles: 4 }, own(), [other()], ['a', 'b', 'c'])],
    ['too many skipped in the other part', /Only 4 tests passed; at least 5 must/, () => judgeParts(baseline, own(), [{ ...other(), files: [{ file: 'c', tests: 3, skipped: 2, broke: false }] }], ['a', 'b', 'c'])],
    ['too many skipped in this part', /Only 4 tests passed; at least 5 must/, () => judgeParts(baseline, [{ file: 'a', passed: 1, tests: 2 }, own()[1]!], [other()], ['a', 'b', 'c'])],
    ['the other part could not be counted', /could not be counted/, () => judgeParts(baseline, own(), [undefined], ['a', 'b'])],
    ['the other part is empty', /could not be counted/, () => judgeParts(baseline, own(), [{ files: [], unhandled: 0 }], ['a', 'b'])],
    ['a file of the other part does not load', /could not be counted/, () => judgeParts(baseline, own(), [{ files: [{ ...other().files[0]!, broke: true }], unhandled: 0 }], ['a', 'b', 'c'])],
    ['an error while counting', /could not be counted/, () => judgeParts(baseline, own(), [{ ...other(), unhandled: 1 }], ['a', 'b', 'c'])],
  ])('%s is red', (_what, says, judge) => { const r = judge(); expect(r.ok).toBe(false); expect(r.problems.join('\n')).toMatch(says); });
  it('a part is named like 1/2; without one everything runs, and a wrong one is refused', () => {
    expect(readPart('1/2')).toEqual({ index: 1, count: 2, others: ['2/2'] }); expect(readPart('2/3')?.others).toEqual(['1/3', '3/3']); expect([readPart(''), readPart(undefined)]).toEqual([undefined, undefined]);
    for (const wrong of ['3/2', '0/2', '1/1', '1', '1/2/3', ' 1/2', 'x']) expect(() => readPart(wrong), wrong).toThrow(/STUDIO_TEST_PART/);
  });
});

describe('the code for how the tests were divided (Codex X-13, F-671)', () => {
  const list = (...names: string[]) => names.map((file) => ({ file, tests: 2 }));
  /** What each part says, when each machine divided as in `machines`: it runs its own files, and counts the others'. */
  const codes = (machines: string[][][]) => machines.map((parts, i) => divisionCode(i + 1, list(...parts[i]!), parts.filter((_, j) => j !== i).map((p) => ({ files: list(...p) }))));
  it('is the same from every part when all divided alike, in whatever order they name the files', () => {
    const same = [['a', 'd'], ['b'], ['c']]; expect(new Set(codes([same, same, [['d', 'a'], ['b'], ['c']]])).size).toBe(1); expect(codes([same, same, same])[0]).toMatch(/^[0-9a-f]{16}$/);
  });
  it('the real files: one machine that divided without the times leaves files out, each part is green by itself, and the codes differ', () => {
    const { seconds } = JSON.parse(readFileSync(join(root, 'docs/records/test-times.json'), 'utf8')); const files = testSourceFiles(root).map(([f]) => f); const good = divide(files, seconds, 8), odd = divide(files, undefined, 8);
    const machines = good.map((_, i) => (i === 0 ? odd : good)); const ran = new Set(machines.flatMap((parts, i) => parts[i]!)); expect(files.filter((f) => !ran.has(f)).length).toBeGreaterThan(0);
    machines.forEach((parts, i) => expect(judgeParts({ testFiles: files.length, tests: files.length * 2, allowedSkips: [] }, list(...parts[i]!).map((f) => ({ ...f, passed: 2 })), parts.filter((_, j) => j !== i).map((p) => ({ files: list(...p).map((f) => ({ ...f, skipped: 0, broke: false })), unhandled: 0 })), files).ok).toBe(true));
    expect(new Set(codes(machines)).size).toBe(2); expect(new Set(codes(good.map(() => good))).size).toBe(1);
  });
  it('another part for a file, a file more or less, and another number of tests all give another code', () => {
    const of = (own: { file: string; tests: number }[], ...others: { file: string; tests: number }[][]) => divisionCode(1, own, others.map((files) => ({ files })));
    const all = [of(list('a', 'b'), list('c')), of(list('a'), list('b', 'c')), of(list('a', 'b'), list('c', 'd')), of(list('a'), list('c')), of([{ file: 'a', tests: 3 }, ...list('b')], list('c')), of(list('c'), list('a', 'b'))]; expect(new Set(all).size).toBe(all.length);
  });
});

describe('the real scripts in a scratch project with four test files', () => {
  const dirs: string[] = [];
  afterEach(async () => { for (const d of dirs.splice(0)) { try { rmSync(join(d, 'node_modules'), { force: true }); } catch { /* a junction is unlinked first so the repo's node_modules can never be walked */ } await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } });
  const file = (n: number) => `import { it } from 'vitest';\nit('one', () => {});\nit.each(['x', 'y'].slice(0, ${n}))('made while it runs: %s', () => {});\n`; // 1 + n tests
  function scratch(over: Record<string, string> = {}, baseline: object = { testFiles: 4, tests: 10, allowedSkips: [] }) {
    const dir = mkdtempSync(join(tmpdir(), 'testparts-')); dirs.push(dir);
    const put = (rel: string, text: string) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); };
    for (const f of ['vitest.config.ts', 'packages/service/test/global-setup.ts', 'packages/service/test/run-guards.ts', 'packages/service/test/gitcfg.ts', 'scripts/github-tests.mjs', 'scripts/count-tests.mjs', 'scripts/test-faults.mjs', 'scripts/clickthrough-result.mjs',
      ...readdirSync(join(root, 'scripts', 'checks')).filter((n) => n.endsWith('.mjs')).map((n) => `scripts/checks/${n}`)]) { mkdirSync(dirname(join(dir, f)), { recursive: true }); copyFileSync(join(root, f), join(dir, f)); }
    put('package.json', '{"type":"module"}'); put('server-copy/mpmissions/types.xml', '<types/>'); put('docs/records/test-baseline.json', JSON.stringify(baseline));
    for (const [name, text] of Object.entries({ a: file(1), b: file(1), c: file(2), d: file(2), ...over })) put(`packages/service/test/${name}.test.ts`, text);
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction');
    return dir;
  }
  function run(dir: string, part: string) {
    const said = join(dir, 'said-to-github'); writeFileSync(said, ''); const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VITEST|NODE_OPTIONS|GITHUB_|STUDIO_)/i.test(k))), CI: 'true', GITHUB_ACTIONS: 'true', STUDIO_TEST_PART: part, GITHUB_OUTPUT: said };
    const r = spawnSync(process.execPath, [join(dir, 'scripts/github-tests.mjs')], { cwd: dir, encoding: 'utf8', env, timeout: 100000 }); return { code: r.status, out: `${r.stdout}\n${r.stderr}`, said: readFileSync(said, 'utf8') };
  }
  const passed = (out: string) => Number(/PASSED: (\d+) passed/.exec(out)?.[1]);
  const partOf = (dir: string, name: string) => { const out = join(dir, 'count.json'); expect(spawnSync(process.execPath, [join(dir, 'scripts/count-tests.mjs'), '1/2', out], { cwd: dir, encoding: 'utf8', timeout: 100000 }).status).toBe(0); return JSON.parse(readFileSync(out, 'utf8')).files.some((f: { file: string }) => f.file.endsWith(`/${name}.test.ts`)) ? '1/2' : '2/2'; };
  const otherPart = (part: string) => (part === '1/2' ? '2/2' : '1/2');

  it('both parts are green, run each test once between them, and each says that nothing is missing', () => {
    const dir = scratch(); const one = run(dir, '1/2'), two = run(dir, '2/2');
    for (const [r, n] of [[one, 1], [two, 2]] as const) { expect(r.code, r.out).toBe(0); expect(r.out).toContain(`ALL TESTS OF PART ${n} OF 2 PASSED`); expect(r.out).toMatch(/in 2 files\./); expect(r.out).toContain('Together the 2 parts hold 10 tests in 4 files'); }
    expect(passed(one.out) + passed(two.out)).toBe(10); expect(one.out).not.toContain('Seconds for each test file'); // none took that long
    const code = /^part1=([0-9a-f]{16})\n$/.exec(one.said)?.[1]; expect(code, one.said).toBeTruthy(); expect(two.said).toBe(`part2=${code}\n`); // what the last job on GitHub compares
    writeFileSync(join(dir, 'docs/records/test-times.json'), JSON.stringify({ seconds: { 'packages/service/test/d.test.ts': 100 } })); const odd = run(dir, '1/2'); expect(odd.code, odd.out).toBe(0); expect(odd.said).toMatch(/^part1=[0-9a-f]{16}\n$/); expect(odd.said).not.toBe(one.said); // a machine with other times is green too, and says so by its code
  }, 240000);
  it('the times on record decide which file goes where, in the run and in the count; a slow file is named with its seconds', () => {
    const slow = `import { it } from 'vitest';\nit('one', async () => { await new Promise((r) => setTimeout(r, 6000)); });\nit('two', () => {});\n`; const dir = scratch({ b: slow });
    writeFileSync(join(dir, 'docs/records/test-times.json'), JSON.stringify({ seconds: { 'packages/service/test/b.test.ts': 100, 'packages/service/test/a.test.ts': 1, 'packages/service/test/c.test.ts': 1, 'packages/service/test/d.test.ts': 1 } }));
    const one = run(dir, '1/2'); expect(one.code, one.out).toBe(0); expect(one.out).toMatch(/PASSED: 2 passed, 0 failed, 0 skipped, in 1 files/); expect(one.out).toContain('Together the 2 parts hold 10 tests in 4 files'); expect(one.out).toMatch(/Seconds for each test file that took 5 or more[^\n]*: \{"packages\/service\/test\/b\.test\.ts":\d+\}\n/);
    const two = run(dir, '2/2'); expect(two.code, two.out).toBe(0); expect(two.out).toMatch(/PASSED: 8 passed, 0 failed, 0 skipped, in 3 files/);
  }, 240000);
  it('a lost test makes both parts red, whichever part it was in; a skipped one, also a listed one, counts as there', () => {
    const lost = scratch({ d: file(1) }); for (const part of ['1/2', '2/2']) { const r = run(lost, part); expect(r.code, r.out).not.toBe(0); expect(r.out).toMatch(/NOT PASSED[\s\S]*Only 9 tests were registered; the baseline has 10/); }
    const skip = `import { it } from 'vitest';\nit('one', () => {});\nit('two', () => {});\nit.skip('three', () => {});\n`;
    const listed = scratch({ d: skip }, { testFiles: 4, tests: 10, allowedSkips: [{ file: 'packages/service/test/d.test.ts', name: 'three', reason: 'here' }] }); for (const part of ['1/2', '2/2']) { const r = run(listed, part); expect(r.code, r.out).toBe(0); }
    const notListed = scratch({ d: skip }, { testFiles: 4, tests: 9, allowedSkips: [] }); const r = run(notListed, partOf(notListed, 'd')); expect(r.code, r.out).not.toBe(0); expect(r.out).toMatch(/A skipped or todo test in packages\/service\/test\/d\.test\.ts is not listed/);
  }, 480000);
  it('a failed test makes its own part red; a file that does not load makes both red; so does .only(', () => {
    const fails = scratch({ d: `import { it, expect } from 'vitest';\nit('one', () => { expect(1).toBe(2); });\nit('two', () => {});\nit('three', () => {});\n` }); const at = partOf(fails, 'd');
    const red = run(fails, at); expect(red.code, red.out).not.toBe(0); expect(red.said).toBe(''); // a red part gives no code
    expect(red.out).toMatch(/line 2: one \[AssertionError/); const green = run(fails, otherPart(at)); expect(green.code, green.out).toBe(0);
    const broken = scratch({ d: `import './nothing-here';\n` }); for (const part of ['1/2', '2/2']) expect(run(broken, part).code).not.toBe(0);
    const only = scratch({ d: `import { it } from 'vitest';\nit${'.only'}('one', () => {});\nit('two', () => {});\nit('three', () => {});\n` }); for (const part of ['1/2', '2/2']) { const r = run(only, part); expect(r.code, r.out).not.toBe(0); expect(r.out).toMatch(/\.only\( found in packages\/service\/test\/d\.test\.ts/); }
  }, 600000);
  it('a changed server file is still seen, and a part that does not exist runs nothing', () => {
    const wrote = scratch({ d: `import { it } from 'vitest';\nimport { writeFileSync } from 'node:fs';\nit('one', () => { writeFileSync('server-copy/mpmissions/types.xml', 'x'); });\nit('two', () => {});\nit('three', () => {});\n` });
    const r = run(wrote, partOf(wrote, 'd')); expect(r.code, r.out).not.toBe(0); expect(r.out).toMatch(/server-copy\/ changed during the test run/);
    const wrong = run(wrote, '3/2'); expect(wrong.code).not.toBe(0); expect(wrong.out).not.toMatch(/PASSED/);
  }, 240000);
});

describe('the workflow', () => {
  const jobs = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8').replace(/\r\n/g, '\n').split(/\n(?=  [\w-]+:\n)/);
  const runs = [...jobs.find((j) => j.startsWith('  test:\n'))!.matchAll(/^ {10}- \{ name: "?([^",]+(?:, part \d of \d)?)"?, os: ([\w-]+)(?:, part: (\S+))? \}$/gm)].map(([, name, os, part]) => ({ name: name!, os: os!, ...(part && { part }) }));
  it('Linux runs everything; Windows runs every part, each once', () => {
    expect(runs.filter((r) => r.os === 'ubuntu-latest')).toEqual([{ name: 'ubuntu-latest', os: 'ubuntu-latest' }]);
    const parts = runs.filter((r) => r.os === 'windows-latest').map((r) => r.part); expect(parts).toEqual(['1/8', '2/8', '3/8', '4/8', '5/8', '6/8', '7/8', '8/8']); expect(runs).toHaveLength(9);
    const test = jobs.find((j) => j.startsWith('  test:\n'))!; expect(test).toContain('\n    env:\n      STUDIO_DOCUMENTS_ONLY: ${{ needs.changes.outputs.documents_only }}\n      STUDIO_TEST_PART: ${{ matrix.part }}'); expect(test).toContain('fail-fast: false');
  });
  const bare = (job: string) => job.split('\n').filter((l) => l.trim() && !/^\s*#/.test(l)); // without comments and empty lines
  const plain = (l: string) => l.replace(/(uses: [\w/.-]+)@[0-9a-f]{40}(?= |$)/, '$1@<commit>').replace(/ # .*$/, ''); // the fingerprint of an action, and a comment behind a line
  const joins = jobs.filter((j) => j.startsWith('  windows:\n'));
  it('the check that GitHub requires for Windows keeps its name, always runs, and is green only when every part is', () => {
    // compared whole: one word more ("|| true", a second "if:", a step after it) could turn a red part green
    expect(joins).toHaveLength(1);
    expect(bare(joins[0]!)).toEqual([
      '  windows:',
      '    name: Type check and tests (windows-latest)${{ needs.changes.outputs.suffix }}', // the ending is empty, except on a pull request that changes only documents and goes into another branch than main (documents-only.test.ts)
      '    needs: [changes, test]',
      '    if: always()', // also on a draft: a skipped check counts as passed
      '    runs-on: ubuntu-latest', '    timeout-minutes: 5', '    permissions: {}', '    steps:', '      - env:',
      '          RESULT: ${{ needs.test.result }}',
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `          PART${n}: \${{ needs.test.outputs.part${n} }}`),
      '        run: |',
      `          echo "The Windows parts and the Linux run together: $RESULT. If this is not 'success', look at the 'Type check and tests' that is red."`,
      '          [ "$RESULT" = success ]',
      '          echo "How each part divided the tests: $PART1 $PART2 $PART3 $PART4 $PART5 $PART6 $PART7 $PART8. These have to be eight times the same code: otherwise a test could be in no part, although each part is green. When they are not, run all jobs again, not only the failed ones."',
      '          [ -n "$PART1" ]',
      '          for other in "$PART2" "$PART3" "$PART4" "$PART5" "$PART6" "$PART7" "$PART8"; do',
      '            [ "$other" = "$PART1" ]',
      '          done',
    ]);
    // no other check may have its name: GitHub could take that one for it
    expect(runs.map((r) => r.name)).not.toContain('windows-latest'); expect(jobs.flatMap(bare).filter((l) => /^ {4}name:/.test(l))).toEqual(['    name: Which systems to test', `    name: Owner's yes needed`, '    name: Type check and tests (${{ matrix.name }})${{ needs.changes.outputs.suffix }}', '    name: Type check and tests (windows-latest)${{ needs.changes.outputs.suffix }}', '    name: ${{ matrix.name }}${{ needs.changes.outputs.suffix }}', '    name: gitleaks (full history)']);
    expect(jobs.filter((j) => bare(j).some((l) => l.includes('(windows-latest)')))).toEqual(joins); // also not in a list that names are taken from
    for (const f of readdirSync(join(root, '.github/workflows')).filter((n) => n !== 'ci.yml')) expect(readFileSync(join(root, '.github/workflows', f), 'utf8'), f).not.toContain('Type check and tests');
  });
  it('its command, run for real, is red for every answer but "success"', () => {
    const lines = bare(joins[0]!); const command = lines.slice(lines.indexOf('        run: |') + 1).map((l) => l.slice(10)).join('\n');
    // GitHub runs it with "bash -e". On Windows this is the bash that comes with Git, because the one on the PATH can be another system's.
    const bash = process.platform === 'win32' ? join(spawnSync('git', ['--exec-path'], { encoding: 'utf8' }).stdout.trim(), '../../../bin/bash.exe') : 'bash';
    const alike = Array<string | undefined>(8).fill('3f2a91c03f2a91c0'); const code = (RESULT?: string, parts = alike) => { const env: NodeJS.ProcessEnv = { ...process.env, RESULT }; parts.forEach((p, i) => { delete env[`PART${i + 1}`]; if (p !== undefined) env[`PART${i + 1}`] = p; }); if (RESULT === undefined) delete env.RESULT; const r = spawnSync(bash, ['-e', '-c', command], { encoding: 'utf8', env }); expect(r.error).toBeUndefined(); expect(r.stdout).toContain('The Windows parts and the Linux run together'); return r.status; };
    expect(code('success')).toBe(0);
    for (const red of ['failure', 'cancelled', 'skipped', '', undefined, 'Success', 'success failure', 'null']) expect(code(red), String(red)).toBe(1);
    // and when the parts did not all divide the tests in the same way, or one did not say how (X-13)
    for (let i = 0; i < 8; i++) for (const other of ['0000000000000000', '', undefined, 'documents-only']) expect(code('success', alike.map((c, j) => (j === i ? other : c))), `part ${i + 1}: ${String(other)}`).toBe(1);
    expect(code('success', alike.map(() => ''))).toBe(1); expect(code('success', alike.map(() => undefined))).toBe(1); expect(code('success', alike.map(() => 'documents-only'))).toBe(0); // a short run: every part ran the same few tests
  });
  it('a part cannot be left out, and its own red cannot be hidden', () => {
    const text = bare(jobs.join('\n')); const test = bare(jobs.find((j) => j.startsWith('  test:\n'))!);
    // the list of parts is written out in the job itself: asked from "changes", the checks would not start at all when that job failed before it answered (Codex X-14, F-672)
    expect(text.filter((l) => /fromJSON|outputs\.runs/.test(l))).toEqual([]);
    // the job that runs a part is compared whole: a check taken out, a "|| true", another shell, or a step that changes what the next one gets would come out green. Only the fingerprints of the actions may change
    expect(test.map(plain)).toEqual([
      '  test:',
      '    name: Type check and tests (${{ matrix.name }})${{ needs.changes.outputs.suffix }}',
      '    needs: changes',
      '    if: ${{ !cancelled() && github.event.pull_request.draft == false }}', // also when "changes" failed: a job that is left out counts as passed (documents-only.test.ts)
      '    strategy:',
      '      fail-fast: false',
      '      matrix:',
      '        include:',
      '          - { name: ubuntu-latest, os: ubuntu-latest }',
      '          - { name: "Windows, part 1 of 8", os: windows-latest, part: 1/8 }',
      '          - { name: "Windows, part 2 of 8", os: windows-latest, part: 2/8 }',
      '          - { name: "Windows, part 3 of 8", os: windows-latest, part: 3/8 }',
      '          - { name: "Windows, part 4 of 8", os: windows-latest, part: 4/8 }',
      '          - { name: "Windows, part 5 of 8", os: windows-latest, part: 5/8 }',
      '          - { name: "Windows, part 6 of 8", os: windows-latest, part: 6/8 }',
      '          - { name: "Windows, part 7 of 8", os: windows-latest, part: 7/8 }',
      '          - { name: "Windows, part 8 of 8", os: windows-latest, part: 8/8 }',
      '    runs-on: ${{ matrix.os }}',
      '    timeout-minutes: 65',
      '    outputs:',
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `      part${n}: \${{ steps.tests.outputs.part${n} }}`), // each part its own: with one name for all, the last one to finish would answer for the others
      '    env:',
      '      STUDIO_DOCUMENTS_ONLY: ${{ needs.changes.outputs.documents_only }}',
      '      STUDIO_TEST_PART: ${{ matrix.part }}',
      '      STUDIO_BEFORE: ../before',
      '    steps:',
      '      - name: Which systems to test has to be green',
      '        shell: bash',
      '        env:',
      '          CHANGES: ${{ needs.changes.result }}',
      '        run: |',
      '          echo "Which systems to test: $CHANGES"',
      '          [ "$CHANGES" = success ]',
      '      - uses: actions/checkout@<commit>',
      '        with:',
      '          fetch-depth: 2', // with the branch it goes into, for the count below
      '          persist-credentials: false',
      '      - uses: actions/setup-node@<commit>',
      '        with:',
      '          node-version: 22',
      '          cache: npm',
      '      - run: npm ci',
      '      - run: npx tsc --noEmit -p .',
      '      - run: node scripts/checks/records.mjs',
      '      - run: node scripts/checks/no-third-party.mjs',
      '      - name: The branch this goes into, to compare its tests',
      "        if: ${{ needs.changes.outputs.documents_only != 'true' && !matrix.part }}", // the Linux job, when it runs everything: scripts/github-tests.mjs is red there without it (gone-tests.test.ts)
      '        run: |',
      '          git worktree add --detach "$STUDIO_BEFORE" HEAD^1',
      '          cd "$STUDIO_BEFORE"',
      '          npm ci',
      '      - name: Fetch private fixtures',
      '        uses: actions/checkout@<commit>',
      '        with:',
      '          repository: roadtripes21-gif/Dayz-Server-Fixtures',
      '          token: ${{ secrets.FIXTURES_TOKEN }}',
      '          path: .fixtures',
      '          persist-credentials: false',
      '      - name: Place fixtures',
      '        shell: bash',
      '        run: |',
      '          cp -R .fixtures/server-copy ./server-copy',
      '          cp -R .fixtures/reference ./reference',
      '          mkdir -p packages/core/test/golden/inputs',
      '          cp -R .fixtures/golden-inputs/. packages/core/test/golden/inputs/',
      '          rm -rf .fixtures',
      '      - id: tests',
      '        run: node scripts/github-tests.mjs',
    ]);
    // what stands beside the jobs counts for all of them, above or below: a "defaults:" there could give every command a shell that is always green
    expect(text.filter((l) => /^\S/.test(l))).toEqual(['name: CI', 'on:', 'permissions:', 'concurrency:', 'jobs:']);
    expect(bare(jobs.join('\n').split('\njobs:\n')[0]!).map(plain)).toEqual([
      'name: CI',
      'on:',
      '  pull_request:',
      '    types: [opened, synchronize, reopened, ready_for_review]',
      'permissions:',
      '  contents: read',
      'concurrency:',
      '  group: ${{ github.workflow }}-${{ github.ref }}',
      '  cancel-in-progress: true',
    ]);
  });
});
