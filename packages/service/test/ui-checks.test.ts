// Tooling Task 6 (plan docs/superpowers/plans/2026-12-15-tooling-setup-batch-2.md): hooks H1 and H2, scripts/ui-checks.mjs.
// `tsc`   (PostToolUse after Write|Edit|MultiEdit): type-check after an edit to a file under packages/*/src.
// `tests` (Stop): run the tests related to changed UI source (packages/ui/src), once; never loops, never runs for docs-only work.
// Both fail open (exit 0) on bad input. They block (exit 2) only when the check really fails.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const script = join(root, 'scripts', 'ui-checks.mjs');
const run = (mode: string, stdin: string, env: Record<string, string> = {}) => {
  const r = spawnSync(process.execPath, [script, mode], { input: stdin, encoding: 'utf8', env: { ...process.env, UI_CHECKS_DRY: '1', ...env } });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const edit = (file_path: unknown, tool_name = 'Edit') => JSON.stringify({ hook_event_name: 'PostToolUse', tool_name, tool_input: { file_path } });
const stop = (extra: object = {}) => JSON.stringify({ hook_event_name: 'Stop', ...extra });

describe('ui-checks tsc (H1)', () => {
  it.each([
    'packages/ui/src/proposals/ProposalsScreen.tsx', '/home/user/Dayz-Server/packages/ui/src/api.ts', 'C:\\repo\\packages\\service\\src\\index.ts',
    'C:/repo/packages/core/src/x.ts', 'packages\\ui\\src\\App.tsx',
  ])('source file %s runs the type check', (p) => {
    const r = run('tsc', edit(p)); expect(r.code).toBe(0); expect(r.out).toContain('tsc --noEmit -p .');
  });
  it.each([
    'docs/records/owner-actions.md', 'packages/ui/test/f157-f158.test.tsx', 'scripts/guard.mjs', 'packages/ui/src/styles.css', 'packages/ui/package.json',
    'packages/ui/srcfoo/x.ts', 'notpackages/ui/src/x.ts',
  ])('%s returns at once without running tsc', (p) => {
    const r = run('tsc', edit(p)); expect(r.code).toBe(0); expect(r.out).toBe('');
  });
  it('also checks MultiEdit and Write calls, and ignores a call with no file path', () => {
    expect(run('tsc', edit('packages/ui/src/a.ts', 'MultiEdit')).out).toContain('tsc');
    expect(run('tsc', edit('packages/ui/src/a.ts', 'Write')).out).toContain('tsc');
    expect(run('tsc', edit(undefined)).out).toBe('');
    expect(run('tsc', JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'ls' } })).out).toBe('');
  });
  it('really runs tsc when not a dry run (a clean repo passes, exit 0)', () => {
    const r = spawnSync(process.execPath, [script, 'tsc'], { input: edit('packages/ui/src/api.ts'), encoding: 'utf8', cwd: root, env: { ...process.env, UI_CHECKS_DRY: '' } });
    expect(r.status).toBe(0);
  }, 120000);
});

describe('ui-checks tests (H2)', () => {
  const changed = (...f: string[]) => ({ UI_CHECKS_CHANGED: f.join('\n') });
  it('does nothing when the stop hook is already active (no loop)', () => {
    const r = run('tests', stop({ stop_hook_active: true }), changed('packages/ui/src/api.ts')); expect(r.code).toBe(0); expect(r.out).toBe('');
  });
  it('does nothing when no UI source changed (docs, scripts, tests, service)', () => {
    const r = run('tests', stop(), changed('docs/x.md', 'scripts/a.mjs', 'packages/ui/test/a.test.tsx', 'packages/service/src/a.ts')); expect(r.code).toBe(0); expect(r.out).toBe('');
    expect(run('tests', stop(), changed()).out).toBe('');
  });
  it('prints the related-tests command for changed UI source, with Linux and Windows separators', () => {
    const r = run('tests', stop(), changed('docs/x.md', 'packages/ui/src/api.ts', 'packages\\ui\\src\\proposals\\ProposalsScreen.tsx', 'packages/ui/src/styles.css'));
    expect(r.code).toBe(0);
    expect(r.out).toContain('tsc --noEmit -p .'); // type check first: it also catches a Bash edit that skipped H1
    expect(r.out).toContain('vitest related --run');
    expect(r.out).toContain('packages/ui/src/api.ts'); expect(r.out).toContain('packages/ui/src/proposals/ProposalsScreen.tsx');
    expect(r.out).not.toContain('docs/x.md');
  });
  it('a changed stylesheet alone is not code and starts nothing', () => {
    expect(run('tests', stop(), changed('packages/ui/src/styles.css')).out).toBe('');
  });
});

describe('ui-checks with dependencies not installed (fresh session before npm ci)', () => {
  it('both modes exit 0 with no message when node_modules is missing, even for a source edit and changed UI files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'uichk-'));
    try {
      const env = { ...process.env, UI_CHECKS_DRY: '', CLAUDE_PROJECT_DIR: dir, UI_CHECKS_CHANGED: 'packages/ui/src/api.ts' };
      const a = spawnSync(process.execPath, [script, 'tsc'], { input: edit('packages/ui/src/api.ts'), encoding: 'utf8', cwd: dir, env });
      const b = spawnSync(process.execPath, [script, 'tests'], { input: stop(), encoding: 'utf8', cwd: dir, env });
      expect(a.status).toBe(0); expect(a.stderr).toBe(''); expect(b.status).toBe(0); expect(b.stderr).toBe('');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('ui-checks failure and bad input', () => {
  it('exits 0 with no output for malformed or empty input, in both modes (fails open)', () => {
    for (const mode of ['tsc', 'tests']) for (const s of ['', 'not json', '{', '[]', 'null', '{"tool_input":42}']) { const r = run(mode, s, mode === 'tests' ? { UI_CHECKS_CHANGED: '' } : {}); expect(r.code).toBe(0); expect(r.out).toBe(''); }
  });
  it('an unknown mode exits 0', () => { expect(run('nope', edit('packages/ui/src/a.ts')).code).toBe(0); });
});

describe('ui-checks wiring in .claude/settings.json', () => {
  it('H1 is a PostToolUse on Write|Edit|MultiEdit and H2 a Stop hook, both with a 120 s timeout, and the guard entries are untouched', () => {
    const s = JSON.parse(readFileSync(join(root, '.claude', 'settings.json'), 'utf8'));
    expect(s.hooks.PostToolUse).toEqual([{ matcher: 'Write|Edit|MultiEdit', hooks: [{ type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/scripts/ui-checks.mjs" tsc', timeout: 120 }] }]);
    expect(s.hooks.Stop).toEqual([{ hooks: [{ type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/scripts/ui-checks.mjs" tests', timeout: 120 }] }]);
    expect(s.hooks.PreToolUse).toHaveLength(2);
  });
});
