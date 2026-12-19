// Step P2 (A5): what can be checked about Windows paths WITHOUT Windows: separators, drive letters, case, spaces, parentheses, UNC and Git Bash forms.
// NOT proved here (needs the owner's PC, see the "Owner PC check" list in the step P2 report): the hooks started by a real Claude Code on Windows,
// `node` found on the Windows PATH from the hook command line, a real PowerShell tool call, real NTFS case rules, 8.3 short names and junctions.
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../../', import.meta.url));
type Evaluate = (tool: string, input: unknown, fragments?: string[]) => { block: boolean; message?: string };
const guard = (await import(pathToFileURL(join(root, 'scripts', 'guard.mjs')).href)) as { evaluate: Evaluate; parseFragments: (t: string) => string[] };
const frags = guard.parseFragments(readFileSync(join(root, '.claude', 'protected-paths.txt'), 'utf8'));
const call = (tool: string, input: object) => guard.evaluate(tool, input, frags);
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe('guard: live-server paths written the Windows ways', () => {
  const live = [
    'D:\\steamapps\\common\\DayZServer\\a.cfg', 'D:/steamapps/common/DayZServer/a.cfg', 'D:\\Steam\\steamapps/common\\DayZServer/a.cfg', 'd:\\STEAMAPPS\\COMMON\\DAYZSERVER\\a.cfg',
    'C:\\Program Files (x86)\\Steam\\steamapps\\common\\DayZServer\\a.cfg', 'C:\\Games\\Steam Library\\steamapps\\workshop\\content\\221100\\1\\a.cfg', '\\\\nas\\share\\steamapps\\workshop\\a.cfg',
    '//nas/share/steamapps/workshop/a.cfg', '/d/Steam/steamapps/common/DayZServer/a.cfg', 'D:\\steamapps\\\\common\\\\DayZServer\\a.cfg', 'D:/steamapps//workshop/a.cfg',
  ];
  it.each(live)('the Write tool is blocked for %s', (p) => { expect(call('Write', { file_path: p, content: 'x' }).block).toBe(true); });
  it.each(live)('a quoted Bash redirect to %s is blocked', (p) => { expect(call('Bash', { command: `echo x > "${p}"` }).block).toBe(true); });
  it.each(live)('PowerShell Set-Content to %s is blocked', (p) => { expect(call('PowerShell', { command: `Set-Content -Path '${p}' -Value x` }).block).toBe(true); });
  it.each(live)('reading %s is allowed', (p) => { expect(call('PowerShell', { command: `Get-Content "${p}"` }).block).toBe(false); expect(call('Bash', { command: `cat "${p}"` }).block).toBe(false); });
  it('a path that merely looks similar is not protected', () => {
    for (const p of ['D:\\steamapps\\common\\DayZServerTools\\a.cfg'.replace('DayZServerTools', 'Other'), 'D:\\steamapps\\common\\Arma\\a.cfg', 'C:\\work\\steamapps-notes\\a.md', 'docs\\steamapps.md']) expect(call('Write', { file_path: p, content: 'x' }).block, p).toBe(false);
  });
});

describe('guard: the facts database written the Windows ways', () => {
  it.each(['studio\\item-facts.sqlite', 'STUDIO\\ITEM-FACTS.SQLITE', 'C:\\Users\\Some Name\\repo\\studio\\item-facts.sqlite', 'C:/Users/Some Name/repo/studio/item-facts.sqlite-wal', '.\\studio\\item-facts.sqlite-shm'])('the Write tool is blocked for %s', (p) => {
    expect(call('Write', { file_path: p, content: 'x' }).block).toBe(true);
  });
  it('PowerShell Remove-Item on it is blocked, with and without quotes and spaces in the folder', () => {
    for (const c of ['Remove-Item studio\\item-facts.sqlite', 'Remove-Item "C:\\Users\\Some Name\\repo\\studio\\item-facts.sqlite" -Force', "ri 'studio/item-facts.sqlite'", 'del studio\\item-facts.sqlite']) expect(call('PowerShell', { command: c }).block, c).toBe(true);
  });
  it('a similarly named file elsewhere is allowed', () => { expect(call('Write', { file_path: 'C:\\repo\\docs\\item-facts-notes.md', content: 'x' }).block).toBe(false); });
});

describe('guard: .pbo files and the temp folder', () => {
  it('a .pbo outside temp is blocked in any separator style, and inside a temp variable path it is not', () => {
    for (const p of ['C:\\mods\\a.pbo', 'C:/mods/a.pbo', 'a.PBO', '\\\\nas\\mods\\a.pbo']) expect(call('Write', { file_path: p, content: 'x' }).block, p).toBe(true);
    for (const c of ['Copy-Item x $env:TEMP\\a.pbo', 'cp x /tmp/a.pbo', 'cp x %TEMP%\\a.pbo']) expect(call(c.startsWith('Copy') ? 'PowerShell' : 'Bash', { command: c }).block, c).toBe(false);
  });
  it('a path that climbs out of temp with .. does not count as temp', () => { expect(call('PowerShell', { command: 'Copy-Item x $env:TEMP\\..\\a.pbo' }).block).toBe(true); });
  it('a whole drive is never a temp folder', () => { expect(call('Bash', { command: 'cp x C:/a.pbo' }).block).toBe(true); });
});

describe('hook scripts: spaces in the project folder (a Windows user name or folder with a space)', () => {
  const spaced = () => { const d = mkdtempSync(join(tmpdir(), 'dz hooks ')); dirs.push(d); const sub = join(d, 'Some Name', 'repo'); mkdirSync(sub, { recursive: true }); spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: sub }); spawnSync('git', ['-c', 'user.email=a@b.c', '-c', 'user.name=x', 'commit', '-q', '--allow-empty', '-m', 'x'], { cwd: sub }); return sub; };
  const run = (script: string, sub: string, tool: string, command: string) => spawnSync(process.execPath, [join(root, 'scripts', script)], { input: JSON.stringify({ tool_name: tool, tool_input: { command } }), encoding: 'utf8', cwd: sub, env: { ...process.env, CLAUDE_PROJECT_DIR: sub } });
  it('git-rules reads the checked-out branch of a repository whose path has spaces', () => {
    const sub = spaced();
    expect(run('git-rules.mjs', sub, 'Bash', 'git push').status).toBe(2);
    expect(run('git-rules.mjs', sub, 'PowerShell', `git -C "${sub}" push origin HEAD`).status).toBe(2);
    expect(run('git-rules.mjs', sub, 'Bash', `cd "${sub}" && git push -u origin HEAD`).status).toBe(2);
  });
  it('git-rules reads a Windows-style quoted -C path without crashing (an unknown folder fails open)', () => {
    const sub = spaced();
    expect(run('git-rules.mjs', sub, 'PowerShell', 'git -C "C:\\Users\\Some Name\\repo" push origin main').status).toBe(2); // names main: blocked whatever the folder
    expect(run('git-rules.mjs', sub, 'PowerShell', 'git -C "C:\\Users\\Some Name\\repo" push').status).toBe(0); // folder not readable here: fail open
  });
  it('every hook command in settings.json quotes the script path, so a space in the project folder cannot split it', () => {
    const s = JSON.parse(readFileSync(join(root, '.claude', 'settings.json'), 'utf8'));
    const cmds: string[] = [];
    for (const list of Object.values(s.hooks) as { hooks: { command: string }[] }[][]) for (const g of list) for (const h of g.hooks) cmds.push(h.command);
    expect(cmds.length).toBeGreaterThan(4);
    for (const c of cmds) expect(c, c).toMatch(/^node "\$CLAUDE_PROJECT_DIR\/scripts\/[\w-]+\.mjs"( \w+)?$/);
  });
});
