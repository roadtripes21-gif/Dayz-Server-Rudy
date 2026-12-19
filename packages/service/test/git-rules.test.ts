// Tooling Task 5 (plan docs/superpowers/plans/2026-12-15-tooling-setup-batch-2.md): hook H4, scripts/git-rules.mjs.
// A PreToolUse hook for Bash. Blocks (exit 2, plain message on stderr) a git push to main/master or any force push. Everything else passes. Fails open.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const script = join(root, 'scripts', 'git-rules.mjs');
const run = (stdin: string) => { const r = spawnSync(process.execPath, [script], { input: stdin, encoding: 'utf8' }); return { code: r.status, out: r.stdout, err: r.stderr }; };
const bash = (command: string) => JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });

const blocked = [
  'git push origin main', 'git push origin HEAD:main', 'git push origin HEAD:refs/heads/main', 'git push origin master',
  'git push --force', 'git push -f', 'git push --force-with-lease', 'git push --force-with-lease=main origin claude/x', 'git push origin claude/x --force',
  'git push origin +claude/x', 'git push -uf origin claude/x', 'git push origin --delete main', 'git push origin :main', 'git push --mirror',
  'git -C /repo push origin main', 'git -c core.x=1 push --force', 'git add . && git commit -m x && git push origin main',
  'cd x; git push -f', 'echo hi | git push origin main', 'git push "origin" "main"', "git push 'origin' 'HEAD:main'",
];
const allowed = [
  'git push -u origin claude/x', 'git push origin claude/main-fix', 'git push origin HEAD:claude/main-fix', 'git push -u origin claude/fervent-curie-6e1udt',
  'git status', 'git pull origin main', 'git fetch origin main', 'git log --oneline main', 'git commit -m "push origin main is blocked"',
  'echo git push --force', 'git push --dry-run origin claude/x', 'git push origin claude/x --tags',
];

describe('git-rules hook (H4)', () => {
  it.each(blocked)('blocks: %s', (c) => { const r = run(bash(c)); expect(r.code).toBe(2); expect(r.err).toMatch(/blocked/i); expect(r.err).toMatch(/owner/i); });
  it.each(allowed)('allows: %s', (c) => { const r = run(bash(c)); expect(r.code).toBe(0); expect(r.err).toBe(''); });
  it('ignores tools other than Bash', () => {
    expect(run(JSON.stringify({ tool_name: 'Write', tool_input: { file_path: 'x', content: 'git push -f' } })).code).toBe(0);
  });
  it('exits 0 for malformed or empty input (fails open)', () => {
    for (const s of ['', 'not json', '{', '{"tool_input":42}', '[]', 'null', '{"tool_name":"Bash"}']) expect(run(s).code).toBe(0);
  });
});

describe('git-rules hook (H4): a push that names no branch pushes the current branch', () => {
  const inRepo = (branch: string, command: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'gitrules-'));
    try {
      const g = (...a: string[]) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
      g('init', '-q', '-b', branch); g('config', 'user.email', 'a@b.c'); g('config', 'user.name', 'x'); g('commit', '-q', '--allow-empty', '-m', 'x');
      const r = spawnSync(process.execPath, [script], { input: bash(command), encoding: 'utf8', cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
      return { code: r.status, err: r.stderr };
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  it.each(['git push', 'git push origin', 'git push -u origin', 'git push --dry-run', 'git push --all', 'git push --all origin'])('blocks "%s" while main is checked out', (c) => {
    const r = inRepo('main', c); expect(r.code).toBe(2); expect(r.err).toMatch(/blocked/i);
  });
  it('blocks --all on any branch, because it pushes main too', () => { expect(inRepo('claude/x', 'git push --all').code).toBe(2); });
  it('blocks a bare push while master is checked out', () => { expect(inRepo('master', 'git push').code).toBe(2); });
  it.each(['git push', 'git push origin', 'git push -u origin', 'git push --tags', 'git push origin --tags'])('allows "%s" on a claude branch', (c) => {
    expect(inRepo('claude/x', c).code).toBe(0);
  });
  it('allows a tags-only push even while main is checked out', () => { expect(inRepo('main', 'git push --tags').code).toBe(0); expect(inRepo('main', 'git push origin --tags').code).toBe(0); });
  it('allows a push that names a safe branch while main is checked out', () => { expect(inRepo('main', 'git push -u origin claude/x').code).toBe(0); });
  it('fails open when the current branch cannot be read (not a repository)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gitrules-no-'));
    try { const r = spawnSync(process.execPath, [script], { input: bash('git push'), encoding: 'utf8', cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir, GIT_CEILING_DIRECTORIES: tmpdir() } }); expect(r.status).toBe(0); }
    finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
