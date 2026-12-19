// Step P2 (A2, A3): scripts/git-rules.mjs (hook H4) gaps found by the tooling evaluation of 16 Dec 2026, each shown by a command that
// got through before the fix. A SAFETY NET, NOT A LOCK: the only real lock is GitHub branch protection (owner action, still open).
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const script = join(root, 'scripts', 'git-rules.mjs');
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

function repo(branch: string) {
  const dir = mkdtempSync(join(tmpdir(), 'gitrules-h-')); dirs.push(dir);
  const g = (...a: string[]) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
  g('init', '-q', '-b', branch); g('config', 'user.email', 'a@b.c'); g('config', 'user.name', 'x'); g('commit', '-q', '--allow-empty', '-m', 'x');
  return dir;
}
function run(dir: string, command: string, tool = 'Bash') {
  const r = spawnSync(process.execPath, [script], { input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: { command } }), encoding: 'utf8', cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
  return { code: r.status, err: r.stderr };
}
const expectBlocked = (r: { code: number | null; err: string }) => { expect(r.code).toBe(2); expect(r.err).toMatch(/blocked/i); expect(r.err).toMatch(/owner/i); };

describe('H4: a push of HEAD (or @) pushes the checked-out branch', () => {
  const heads = ['git push origin HEAD', 'git push -u origin HEAD', 'git push --set-upstream origin HEAD', 'git push origin @', 'git push origin HEAD --tags', 'git push -u origin HEAD:refs/heads/main'];
  it.each(heads)('blocks "%s" while main is checked out', (c) => { expectBlocked(run(repo('main'), c)); });
  it.each(heads.slice(0, 5))('allows "%s" on a claude branch', (c) => { expect(run(repo('claude/x'), c).code).toBe(0); });
  it('blocks it while master is checked out', () => { expectBlocked(run(repo('master'), 'git push -u origin HEAD')); });
});

describe('H4: the message says what was refused', () => {
  const said = (c: string, tool = 'Bash') => run(repo('claude/x'), c, tool).err;
  it('names the kind of refusal', () => {
    expect(said('git push origin --delete main')).toMatch(/deleting main/);
    expect(said('git push origin :main')).toMatch(/a push to main|deleting main/);
    expect(said('git push -f origin claude/x')).toMatch(/a force push/);
    expect(said('git push --all')).toMatch(/every branch/);
    expect(said('gh pr merge 3')).toMatch(/merging a pull request with gh/);
    expect(said('gh api -X PUT repos/o/r/pulls/3/merge')).toMatch(/merging a pull request through the GitHub API/);
    expect(said('gh api -X PUT repos/o/r/contents/a.md -f message=m')).toMatch(/contents API/);
    expect(run(repo('main'), 'git push -u origin HEAD').err).toMatch(/checked-out branch, main/);
  });
});

describe('H4: words in front of git do not hide the push', () => {
  const cmds = [
    'GIT_TRACE=1 git push origin main', 'FOO=1 BAR=2 git push -f', 'env git push origin main', 'env FOO=1 git push origin main', 'env -u X git push origin main', 'sudo git push origin main', 'sudo -u root git push origin main',
    'command git push origin main', 'time git push origin main', 'nohup git push -f', 'echo x | xargs git push origin main', '/usr/bin/git push origin main', 'git.exe push origin main', 'nice -n 5 git push origin main',
  ];
  it.each(cmds)('blocks: %s', (c) => { expectBlocked(run(repo('claude/x'), c)); });
  it('still allows the same words in front of a safe push', () => {
    for (const c of ['GIT_TRACE=1 git push -u origin claude/x', 'env git push origin claude/x', 'sudo git push origin claude/x', 'time git push origin claude/x', 'echo x | xargs echo git push origin main']) expect(run(repo('claude/x'), c).code, c).toBe(0);
  });
});

describe('H4: shell strings are read inside', () => {
  const cmds = [
    'bash -c "git push origin main"', "sh -c 'git push origin main'", 'bash -lc "git push -f"', 'bash -c "cd x && git push origin main"', 'eval "git push origin main"', 'eval git push origin main',
    `bash -c "sh -c 'git push origin main'"`, 'zsh -c "git push origin main"', 'wsl git push origin main', 'wsl -e bash -c "git push origin main"',
  ];
  it.each(cmds)('blocks: %s', (c) => { expectBlocked(run(repo('claude/x'), c)); });
  it('allows a safe push and a mention inside a shell string', () => {
    for (const c of ['bash -c "git push -u origin claude/x"', 'sh -c "echo git push origin main"', 'bash -c "git status"']) expect(run(repo('claude/x'), c).code, c).toBe(0);
  });
});

describe('H4: command separators and grouping', () => {
  const cmds = [
    'git push origin claude/x\ngit push origin main', 'echo hi\r\ngit push -f', 'echo `git push origin main`', 'echo $(git push origin main)', '(git push origin main)', '{ git push origin main; }',
    'if true; then git push origin main; fi', 'true && git push origin main', 'false || git push origin main', 'for i in 1; do git push origin main; done', 'echo a | git push origin main',
  ];
  it.each(cmds)('blocks: %s', (c) => { expectBlocked(run(repo('claude/x'), c)); });
  it('a redirect target is not a branch name', () => { expect(run(repo('claude/x'), 'git push origin claude/x > main').code).toBe(0); });
  it('a heredoc body is data, not a command', () => { expect(run(repo('claude/x'), 'cat <<EOF\ngit push origin main\nEOF').code).toBe(0); });
});

describe('H4: -C <dir> and cd name the repository that is pushed', () => {
  it('blocks "git -C <repo on main> push" even when the working folder is on a claude branch', () => {
    const here = repo('claude/x'); const other = repo('main'); expectBlocked(run(here, `git -C ${other} push`));
    expectBlocked(run(here, `git -C "${other}" push -u origin HEAD`));
  });
  it('allows "git -C <repo on a claude branch> push" even when the working folder is on main', () => {
    const here = repo('main'); const other = repo('claude/x'); expect(run(here, `git -C ${other} push`).code).toBe(0);
  });
  it('a relative -C is read from the working folder', () => {
    const here = repo('claude/x'); const sub = join(here, 'sub'); mkdirSync(sub); const g = (...a: string[]) => spawnSync('git', a, { cwd: sub, encoding: 'utf8' });
    g('init', '-q', '-b', 'main'); g('config', 'user.email', 'a@b.c'); g('config', 'user.name', 'x'); g('commit', '-q', '--allow-empty', '-m', 'x');
    expectBlocked(run(here, 'git -C sub push'));
  });
  it('"cd <repo on main> && git push" is judged in that repository', () => {
    const here = repo('claude/x'); const other = repo('main'); expectBlocked(run(here, `cd ${other} && git push`)); expect(run(repo('main'), `cd ${here} && git push`).code).toBe(0);
  });
});

describe('H4: the PowerShell tool is guarded too', () => {
  const ps = (c: string) => run(repo('claude/x'), c, 'PowerShell');
  const enc = (s: string) => Buffer.from(s, 'utf16le').toString('base64');
  const cmds = [
    'git push origin main', '& git push origin main', '& "C:\\Program Files\\Git\\cmd\\git.exe" push origin main', 'git push origin main 2>&1', '$env:GIT_TRACE=1; git push origin main', 'git push origin main | Out-Host',
    'powershell -Command "git push origin main"', 'pwsh -c "git push -f"', 'powershell.exe -NoProfile -Command "git push origin main"', 'cmd /c "git push origin main"', 'Start-Process git -ArgumentList "push origin main"',
    'Start-Process -FilePath git -ArgumentList push,origin,main -Wait', 'Invoke-Expression "git push origin main"', 'iex "git push -f"', `powershell -EncodedCommand ${enc('git push origin main')}`, `pwsh -enc ${enc('git push -f')}`,
    'git push origin `\nmain', 'git push -f', 'git push --force-with-lease origin claude/x',
  ];
  it.each(cmds)('blocks: %s', (c) => { expectBlocked(ps(c)); });
  it('allows safe commands, including text that merely mentions a push', () => {
    for (const c of ['git push -u origin claude/x', 'git status', 'Write-Host "git push origin main"', 'git commit -m "push origin main"', '& git push origin claude/x', 'powershell -Command "git status"', 'Start-Process git -ArgumentList "status"']) expect(ps(c).code, c).toBe(0);
  });
  it('a bare push is judged by the checked-out branch', () => { expectBlocked(run(repo('main'), 'git push', 'PowerShell')); expect(run(repo('claude/x'), 'git push', 'PowerShell').code).toBe(0); });
  it('other tools are still ignored', () => { expect(run(repo('main'), 'git push -f', 'Write').code).toBe(0); });
});

describe('H4: changes to main through the GitHub API or gh', () => {
  const blockedGh = [
    'gh api -X PATCH repos/o/r/git/refs/heads/main -f sha=abc', 'gh api repos/o/r/git/refs/heads/main -X DELETE', 'gh api --method PATCH repos/o/r/git/refs/heads/master -f sha=x -F force=true', 'gh api --method=PATCH repos/o/r/git/refs/heads/main -f sha=x',
    'gh api -XPATCH repos/o/r/git/refs/heads/main -f sha=x', 'gh api repos/o/r/git/refs/heads/main -f sha=abc', 'gh api -X PUT repos/o/r/pulls/12/merge', 'gh api repos/o/r/pulls/12/merge -X PUT -f merge_method=squash',
    'gh api "repos/o/r/pulls/12/merge" -X PUT', 'gh api -X PUT repos/o/r/pulls/12/ccr/auto_merge -f merge_method=squash', 'gh api repos/o/r/merges -f base=main -f head=claude/x', 'gh api -X POST repos/o/r/merges -F base=master -f head=x',
    'gh api -X PUT repos/o/r/contents/README.md -f message=x -f content=eA==', 'gh api -X PUT repos/o/r/contents/a.md -f branch=main -f message=x -f content=eA==', 'gh api -X DELETE repos/o/r/contents/a.md -f message=x -f sha=1',
    'gh pr merge 12', 'gh pr merge --squash 12', 'gh pr merge 12 --auto',
    // the method alone makes these writes (no body field): the three spellings of the method
    'gh api --method=PUT repos/o/r/pulls/12/merge', 'gh api -XPUT repos/o/r/pulls/12/merge', 'gh api repos/o/r/git/refs/heads/main --method=DELETE', 'gh api --method PUT repos/o/r/pulls/12/merge',
    // fields written as --field=k=v and --raw-field=k=v
    'gh api repos/o/r/merges --field=base=main --field=head=x', 'gh api repos/o/r/merges --raw-field=base=master --raw-field=head=x',
    'gh api -X PUT repos/o/r/branches/main/protection --input rules.json', 'gh api -X POST repos/o/r/branches/main/rename -f new_name=trunk', 'gh api -X DELETE repos/o/r/branches/master/protection',
  ];
  it.each(blockedGh)('blocks: %s', (c) => { expectBlocked(run(repo('claude/x'), c)); });
  it.each(blockedGh.slice(0, 6))('blocks in PowerShell too: %s', (c) => { expectBlocked(run(repo('claude/x'), c, 'PowerShell')); });
  const allowedGh = [
    'gh api repos/o/r/pulls -X POST -f base=main -f head=claude/x -f title=t -f body=b', 'gh api repos/o/r/pulls/12/comments', 'gh api -X PATCH repos/o/r/git/refs/heads/claude/x -f sha=a',
    'gh api repos/o/r/git/refs -f ref=refs/heads/claude/x -f sha=a', 'gh api -X PUT repos/o/r/contents/a.md -f branch=claude/x -f message=m -f content=eA==', 'gh pr create --title t --body b', 'gh pr view 12',
    'gh api repos/o/r/pulls/12/ccr/review_threads', 'gh api -X POST repos/o/r/pulls/12/ccr/ready_for_review', 'gh api repos/o/r/git/ref/heads/main', 'gh api -X GET repos/o/r/git/refs/heads/main',
    'gh api repos/o/r/commits/abc/check-runs', 'gh api -X POST repos/o/r/issues/1/comments -f body="merge main"', 'gh api repos/o/r/branches/main', 'gh api repos/o/r/pulls/12/merge',
  ];
  it.each(allowedGh)('allows: %s', (c) => { expect(run(repo('claude/x'), c).code).toBe(0); });
});
