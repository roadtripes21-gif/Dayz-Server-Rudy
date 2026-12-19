// Step P2 (A1, A6.2, T12): the hooks H1 and H2 (scripts/ui-checks.mjs) must really BLOCK (exit 2 and a message), not only print a dry-run command.
// Each case runs the script for real in a scratch git repository with a deliberate type error or a deliberately failing test.
// node_modules is linked (a junction, so it works on Windows too) so the script finds the real tsc and vitest.
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const script = join(root, 'scripts', 'ui-checks.mjs');
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

const GOOD = 'export const add = (a: number, b: number): number => a + b;\n';
const BAD = 'export const add = (a: number, b: number): number => "x" + a + b;\n';
const TEST = "import { it, expect } from 'vitest';\nimport { add } from '../src/a';\nit('adds', () => { expect(add(1, 2)).toBe(3); });\n";
const tsconfig = (types: string[] = []) => JSON.stringify({ compilerOptions: { strict: true, noEmit: true, target: 'es2022', module: 'esnext', moduleResolution: 'bundler', types }, include: ['packages/*/src'] });

function git(dir: string, ...a: string[]) { return spawnSync('git', a, { cwd: dir, encoding: 'utf8' }); }
/** A scratch repository with one committed UI source file and one test, and the real node_modules linked in. */
function scratch(files: Record<string, string> = {}, types: string[] = []) {
  const dir = mkdtempSync(join(tmpdir(), 'uichk-block-')); dirs.push(dir);
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction');
  const all: Record<string, string> = { 'tsconfig.json': tsconfig(types), 'packages/ui/src/a.ts': GOOD, 'packages/ui/test/a.test.ts': TEST, '.gitignore': 'node_modules\n', ...files };
  for (const [p, c] of Object.entries(all)) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), c); }
  git(dir, 'init', '-q', '-b', 'main'); git(dir, 'config', 'user.email', 'a@b.c'); git(dir, 'config', 'user.name', 'x');
  git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'x');
  return dir;
}
const write = (dir: string, p: string, c: string) => { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), c); };
function hook(dir: string, mode: string, stdin: object, env: Record<string, string> = {}) {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VITEST|NODE_OPTIONS|UI_CHECKS)/i.test(k)));
  const r = spawnSync(process.execPath, [script, mode], { input: JSON.stringify(stdin), encoding: 'utf8', cwd: dir, env: { ...clean, CLAUDE_PROJECT_DIR: dir, ...env }, timeout: 100000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const edited = (dir: string, p: string) => ({ hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: join(dir, p) } });
const stopCall = { hook_event_name: 'Stop' };

describe('H1 (ui-checks tsc) really blocks', () => {
  it('exits 2 with the error lines when the edited file has a type error', () => {
    const dir = scratch(); write(dir, 'packages/ui/src/a.ts', BAD);
    const r = hook(dir, 'tsc', edited(dir, 'packages/ui/src/a.ts'));
    expect(r.code).toBe(2); expect(r.err).toContain('Type check failed after editing'); expect(r.err).toMatch(/a\.ts\(\d+,\d+\): error TS2322/);
  });
  it('exits 0 and says nothing when the repository type-checks', () => {
    const dir = scratch(); const r = hook(dir, 'tsc', edited(dir, 'packages/ui/src/a.ts'));
    expect(r.code).toBe(0); expect(r.err).toBe('');
  });
  it('does not block on TS2688 (missing type definitions: an install problem, not an edit problem)', () => {
    const dir = scratch({}, ['definitely-not-installed-types']); const r = hook(dir, 'tsc', edited(dir, 'packages/ui/src/a.ts'));
    expect(r.code).toBe(0); expect(r.err).toBe('');
  });
  it('prints at most 20 error lines', () => {
    const many = Array.from({ length: 25 }, (_, i) => `export const v${i}: number = "x";`).join('\n') + '\n';
    const dir = scratch(); write(dir, 'packages/ui/src/a.ts', many);
    const r = hook(dir, 'tsc', edited(dir, 'packages/ui/src/a.ts'));
    expect(r.code).toBe(2); expect(r.err.split('\n').filter((l) => /error TS\d+/.test(l))).toHaveLength(20);
  });
  it('A6.2: errors in the edited file are shown in full; errors in other files are only counted', () => {
    const dir = scratch({ 'packages/ui/src/b.ts': GOOD });
    write(dir, 'packages/ui/src/a.ts', BAD); write(dir, 'packages/ui/src/b.ts', BAD);
    const r = hook(dir, 'tsc', edited(dir, 'packages/ui/src/a.ts'));
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/a\.ts\(\d+,\d+\): error TS2322/); expect(r.err).not.toMatch(/b\.ts\(\d+,\d+\): error TS/);
    expect(r.err).toMatch(/1 more type error in other files/); expect(r.err).toContain('finish the change first');
  });
  it('A6.2: errors only in other files give a short count, not the error lines', () => {
    const dir = scratch({ 'packages/ui/src/b.ts': GOOD }); write(dir, 'packages/ui/src/b.ts', BAD);
    const r = hook(dir, 'tsc', edited(dir, 'packages/ui/src/a.ts'));
    expect(r.code).toBe(2); expect(r.err).not.toMatch(/error TS\d+/); expect(r.err).toMatch(/1 type error in other files/); expect(r.err).toContain('finish the change first');
  });
});

describe('H2 (ui-checks tests, Stop) really blocks', () => {
  it('exits 2 with the type errors when a changed UI source file does not type-check', () => {
    const dir = scratch(); write(dir, 'packages/ui/src/a.ts', BAD);
    const r = hook(dir, 'tests', stopCall);
    expect(r.code).toBe(2); expect(r.err).toContain('Type check failed on the UI source you changed'); expect(r.err).toMatch(/error TS2322/);
  });
  it('exits 2 with the failing test lines when types are fine but a related test fails', () => {
    const dir = scratch(); write(dir, 'packages/ui/src/a.ts', 'export const add = (a: number, b: number): number => a + b + 1;\n');
    const r = hook(dir, 'tests', stopCall);
    expect(r.code).toBe(2); expect(r.err).toContain('Tests related to the UI source you changed are failing'); expect(r.err).toMatch(/FAIL|AssertionError/);
  });
  it('a NEW untracked UI file with a type error is checked too', () => {
    const dir = scratch(); write(dir, 'packages/ui/src/new.ts', BAD);
    const r = hook(dir, 'tests', stopCall);
    expect(r.code).toBe(2); expect(r.err).toMatch(/new\.ts\(\d+,\d+\): error TS2322/);
  });
  it('exits 0 and says nothing when the changed UI file is fine and its tests pass', () => {
    const dir = scratch(); write(dir, 'packages/ui/src/a.ts', GOOD + '// edit\n');
    const r = hook(dir, 'tests', stopCall);
    expect(r.code).toBe(0); expect(r.err).toBe('');
  });
  it('never blocks when stop_hook_active is true (no loop), even with a type error', () => {
    const dir = scratch(); write(dir, 'packages/ui/src/a.ts', BAD);
    expect(hook(dir, 'tests', { ...stopCall, stop_hook_active: true }).code).toBe(0);
  });
  it('the SAFE filter: a changed file name with shell characters never reaches the command line', () => {
    const dir = scratch();
    const r = hook(dir, 'tests', stopCall, { UI_CHECKS_DRY: '1', UI_CHECKS_CHANGED: 'packages/ui/src/a.ts\npackages/ui/src/a;touch pwned.ts\npackages/ui/src/$(id).ts\npackages/ui/src/b c.ts' });
    expect(r.code).toBe(0); expect(r.out).toContain('vitest related --run packages/ui/src/a.ts');
    expect(r.out).not.toMatch(/touch|pwned|\$\(|b c/);
  });
});

describe('T12: the Stop hook skips its test run when nothing changed since the last pass', () => {
  const SKIP = /unchanged since the last passing run/;
  it('a second Stop with the same changes is skipped (said on stdout, nothing on stderr); a new change runs it again', () => {
    const dir = scratch(); write(dir, 'packages/ui/src/a.ts', GOOD + '// edit\n');
    const first = hook(dir, 'tests', stopCall); expect(first.code).toBe(0); expect(first.out).not.toMatch(SKIP);
    const second = hook(dir, 'tests', stopCall); expect(second.code).toBe(0); expect(second.out).toMatch(SKIP); expect(second.err).toBe('');
    write(dir, 'packages/ui/src/a.ts', GOOD + '// edit again\n');
    const third = hook(dir, 'tests', stopCall); expect(third.code).toBe(0); expect(third.out).not.toMatch(SKIP);
  });
  it('a failing run is never recorded: the same broken state blocks every time', () => {
    const dir = scratch(); write(dir, 'packages/ui/src/a.ts', BAD);
    expect(hook(dir, 'tests', stopCall).code).toBe(2);
    const again = hook(dir, 'tests', stopCall); expect(again.code).toBe(2); expect(again.out).not.toMatch(SKIP);
  });
  it('a run whose related tests fail is never recorded either', () => {
    const dir = scratch(); write(dir, 'packages/ui/src/a.ts', 'export const add = (a: number, b: number): number => a + b + 1;\n');
    expect(hook(dir, 'tests', stopCall).code).toBe(2);
    const again = hook(dir, 'tests', stopCall); expect(again.code).toBe(2); expect(again.out).not.toMatch(SKIP);
  });
  it('a change to an untracked UI file, or to a test file, is a change', () => {
    const dir = scratch(); write(dir, 'packages/ui/src/new.ts', GOOD);
    expect(hook(dir, 'tests', stopCall).out).not.toMatch(SKIP);
    expect(hook(dir, 'tests', stopCall).out).toMatch(SKIP);
    write(dir, 'packages/ui/src/new.ts', GOOD + '// x\n');
    expect(hook(dir, 'tests', stopCall).out).not.toMatch(SKIP);
    write(dir, 'packages/ui/test/a.test.ts', TEST + '// x\n');
    expect(hook(dir, 'tests', stopCall).out).not.toMatch(SKIP);
  });
  it('keeps its record inside .git, so the record does not change the hash and leaves no file in the work tree', () => {
    const dir = scratch(); write(dir, 'packages/ui/src/a.ts', GOOD + '// edit\n');
    hook(dir, 'tests', stopCall);
    expect(git(dir, 'status', '--porcelain').stdout).toBe(' M packages/ui/src/a.ts\n');
  });
});
