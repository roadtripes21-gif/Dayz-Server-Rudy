// Step P2 (items 9.1, 9.2, 9.7): the checks that run INSIDE a full test run, proved end to end by running a real, small Vitest in a scratch copy of the project layout:
// the real global-setup.ts, run-guards.ts and scripts/checks/*.mjs are copied in, a tiny test suite and baseline are written, and each check is broken once on purpose.
// A broken run must end with a non-zero exit code and the message; the same scratch project unbroken must end with 0.
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) { try { rmSync(join(d, 'node_modules'), { force: true }); } catch { /* a junction is unlinked first so the repo's node_modules can never be walked */ } rmSync(d, { recursive: true, force: true }); } });

const GOOD = "import { it, expect } from 'vitest';\nit('one', () => { expect(1).toBe(1); });\nit('two', () => { expect(2).toBe(2); });\n";
interface Scratch { dir: string; put: (rel: string, text: string) => void; run: (...args: string[]) => { code: number | null; out: string } }
function scratch(opts: { baseline?: object | null; tests?: Record<string, string> } = {}): Scratch {
  const dir = mkdtempSync(join(tmpdir(), 'autochk-')); dirs.push(dir);
  const put = (rel: string, text: string) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); };
  const copy = (rel: string) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); copyFileSync(join(root, rel), join(dir, rel)); };
  for (const f of ['vitest.config.ts', 'packages/service/test/global-setup.ts', 'packages/service/test/run-guards.ts', 'packages/service/test/gitcfg.ts']) copy(f);
  for (const f of readdirSync(join(root, 'scripts', 'checks'))) if (f.endsWith('.mjs')) copy(`scripts/checks/${f}`);
  put('package.json', '{"type":"module"}'); put('server-copy/mpmissions/types.xml', '<types/>');
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction');
  for (const [n, t] of Object.entries(opts.tests ?? { 'a.test.ts': GOOD })) put(`packages/service/test/${n}`, t);
  if (opts.baseline !== null) put('docs/records/test-baseline.json', JSON.stringify(opts.baseline ?? { testFiles: 1, tests: 2, allowedSkips: [] }));
  const run = (...args: string[]) => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VITEST|NODE_OPTIONS|CI$)/i.test(k)));
    const r = spawnSync(process.execPath, [join(root, 'node_modules', 'vitest', 'vitest.mjs'), 'run', ...args], { cwd: dir, encoding: 'utf8', env, timeout: 100000 });
    return { code: r.status, out: `${r.stdout}\n${r.stderr}` };
  };
  return { dir, put, run };
}

describe('the checks inside a full test run (a scratch project with the real setup files)', () => {
  it('a clean run with a matching baseline ends with exit code 0 and says nothing about the checks', () => {
    const r = scratch().run(); expect(r.code, r.out).toBe(0); expect(r.out).not.toMatch(/AUTOMATIC CHECKS FAILED/);
  });

  describe('no-write (9.1)', () => {
    it.each([
      ['a test changes a file in server-copy/', "import { it } from 'vitest';\nimport { writeFileSync } from 'node:fs';\nit('one', () => {}); it('two', () => { writeFileSync('server-copy/mpmissions/types.xml', '<types x=\"1\"/>'); });\n", /server-copy\/ changed during the test run \(its content changed\)/],
      ['a test adds a file to server-copy/', "import { it } from 'vitest';\nimport { writeFileSync } from 'node:fs';\nit('one', () => {}); it('two', () => { writeFileSync('server-copy/new.txt', 'x'); });\n", /server-copy\/ changed/],
      ['a test deletes a file from server-copy/', "import { it } from 'vitest';\nimport { rmSync } from 'node:fs';\nit('one', () => {}); it('two', () => { rmSync('server-copy/mpmissions/types.xml'); });\n", /server-copy\/ changed/],
      ['a test creates the facts database', "import { it } from 'vitest';\nimport { mkdirSync, writeFileSync } from 'node:fs';\nit('one', () => {}); it('two', () => { mkdirSync('studio'); writeFileSync('studio/item-facts.sqlite', 'x'); });\n", /studio\/item-facts\.sqlite changed.*did not exist before/],
    ])('fails the run when %s', (_n, test, re) => {
      const r = scratch({ tests: { 'a.test.ts': test } }).run(); expect(r.code, r.out).not.toBe(0); expect(r.out).toMatch(/AUTOMATIC CHECKS FAILED/); expect(r.out).toMatch(re);
    });
    it('a test that writes only into a temporary folder passes', () => {
      const t = "import { it } from 'vitest';\nimport { mkdtempSync, writeFileSync, rmSync } from 'node:fs';\nimport { tmpdir } from 'node:os';\nimport { join } from 'node:path';\nit('one', () => {}); it('two', () => { const d = mkdtempSync(join(tmpdir(), 'x-')); writeFileSync(join(d, 'a'), 'x'); rmSync(d, { recursive: true }); });\n";
      const r = scratch({ tests: { 'a.test.ts': t } }).run(); expect(r.code, r.out).toBe(0);
    });
  });

  describe('test-count baseline (9.2)', () => {
    it('fails when a test is deleted (fewer tests than the baseline)', () => {
      const r = scratch({ tests: { 'a.test.ts': "import { it } from 'vitest';\nit('one', () => {});\n" } }).run(); expect(r.code, r.out).not.toBe(0); expect(r.out).toMatch(/Only 1 tests were registered; the baseline has 2/);
    });
    it('fails when a test file is deleted', () => {
      const r = scratch({ baseline: { testFiles: 2, tests: 2, allowedSkips: [] } }).run(); expect(r.code, r.out).not.toBe(0); expect(r.out).toMatch(/Only 1 test files ran; the baseline has 2/);
    });
    it('fails when a test is skipped without being listed, and passes when it is listed with a reason', () => {
      const skipped = "import { it } from 'vitest';\nit('one', () => {});\nit.skip('two', () => {});\n";
      const bad = scratch({ tests: { 'a.test.ts': skipped } }).run(); expect(bad.code, bad.out).not.toBe(0); expect(bad.out).toMatch(/Skipped or todo test not on the allowlist: packages\/service\/test\/a\.test\.ts > two/);
      const listed = { testFiles: 1, tests: 2, allowedSkips: [{ file: 'packages/service/test/a.test.ts', name: 'two', reason: 'skipped on purpose in this scratch project' }] };
      const ok = scratch({ tests: { 'a.test.ts': skipped }, baseline: listed }).run(); expect(ok.code, ok.out).toBe(0);
    });
    it('fails on a todo test, and when the baseline file is missing', () => {
      const todo = scratch({ tests: { 'a.test.ts': "import { it } from 'vitest';\nit('one', () => {});\nit('two', () => {});\nit.todo('three');\n" } }).run(); expect(todo.code, todo.out).not.toBe(0); expect(todo.out).toMatch(/not on the allowlist/);
      const none = scratch({ baseline: null }).run(); expect(none.code, none.out).not.toBe(0); expect(none.out).toMatch(/test-baseline\.json is missing/);
    });
    it('fails on .only( in a test file, even when no other test is left out (the counts and skips all match)', () => {
      const dot = '.only'; const s = scratch({ baseline: { testFiles: 2, tests: 2, allowedSkips: [] }, tests: { 'a.test.ts': `import { it } from 'vitest';\nit${dot}('one', () => {});\n`, 'b.test.ts': "import { it } from 'vitest';\nit('two', () => {});\n" } });
      const r = s.run(); expect(r.code, r.out).not.toBe(0); expect(r.out).toMatch(/\.only\( found in packages\/service\/test\/a\.test\.ts/);
    });
    it('does not judge a filtered run (by file or by test name): only a full run can be compared', () => {
      const s = scratch({ baseline: { testFiles: 5, tests: 50, allowedSkips: [] } });
      expect(s.run().code).not.toBe(0); // the full run is judged
      const byFile = s.run('packages/service/test/a.test.ts'); expect(byFile.code, byFile.out).toBe(0);
      const byName = s.run('-t', 'one'); expect(byName.code, byName.out).toBe(0);
    });
    it('a note (not a failure) says when the baseline can be raised', () => {
      const r = scratch({ baseline: { testFiles: 1, tests: 1, allowedSkips: [] } }).run(); expect(r.code, r.out).toBe(0); expect(r.out).toMatch(/test baseline: There are more tests than the baseline/);
    });
  });
});
