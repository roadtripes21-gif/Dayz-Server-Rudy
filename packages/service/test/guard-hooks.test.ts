// Tooling Stage 3 (D-027): the Claude Code guard hook (scripts/guard.mjs). A table of calls that must pass and calls that must be blocked,
// plus runs of the real script with the hook's stdin and exit codes. The guard is a safety net, not a lock; see the header of scripts/guard.mjs.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const script = join(root, 'scripts', 'guard.mjs');
type Evaluate = (tool: string, input: unknown, fragments?: string[]) => { block: boolean; message?: string };
const guard = (await import(pathToFileURL(script).href)) as { evaluate: Evaluate; parseFragments: (t: string) => string[] };
const frags = guard.parseFragments(readFileSync(join(root, '.claude', 'protected-paths.txt'), 'utf8'));
const bash = (command: string) => guard.evaluate('Bash', { command }, frags);

const ALLOWED: string[] = [
  // git, including the docs-only review pull requests
  'git add docs/reports/x.md', 'git add -A', 'git commit -m "Stage 3: guard hooks"', 'git push', 'git push -u origin tooling-setup:tooling-setup', 'git status', 'git diff', 'git diff origin/main..HEAD --stat',
  'git log --oneline -5', 'git fetch origin', 'git switch tooling-setup', 'git clean -n', 'git clean -fdn', 'git clean -fd', 'git -C /some/repo status',
  'git commit -m "mention steamapps\\workshop and rm studio/item-facts.sqlite in the message"',
  'git commit -F- <<EOF\nrm studio/item-facts.sqlite\ncopy x steamapps\\common\\DayZServer\\y\nEOF',
  // gh
  'gh api repos/owner/name/pulls/12/comments', 'gh pr create --title "x" --body "docs only"', 'gh pr view 12', 'gh api -X POST repos/o/n/issues/1/comments -f body="steamapps\\workshop"',
  // npm, tests, vitest
  'npm test', 'npm run facts', 'npm run typecheck', 'npx vitest run', 'npx vitest run packages/core/test/golden.test.ts', 'npx tsc --noEmit -p .', 'node scripts/golden-update.mjs --confirm', 'node scripts/gitleaks-scan.mjs',
  // writes under docs/, packages/ and a temp folder
  'echo hi > docs/note.md', 'cat > docs/reports/r.md <<EOF\nhello\nEOF', 'cp a.txt docs/a.txt', 'mv docs/a.md docs/b.md', 'mkdir -p docs/new', 'rm docs/old.md', 'sed -i s/a/b/ packages/core/src/x.ts',
  'echo x > packages/core/test/a.ts', 'Set-Content -Path docs\\a.md -Value "x"', 'Out-File -FilePath C:\\Users\\me\\AppData\\Local\\Temp\\x.txt', 'cp docs/a.md /tmp/a.md', 'echo x > /tmp/x', 'rm -rf /tmp/golden-scan-abc',
  'Copy-Item docs\\a.md $env:TEMP\\a.md', 'robocopy docs C:\\Temp\\docs-copy /E', 'xcopy docs C:\\Temp\\d /E /I',
  // reading, including protected folders and PBOs
  'ls steamapps/workshop', 'ls "C:\\Games\\steamapps\\common\\DayZServer"', 'cat steamapps/workshop/content/1/config.cpp', 'cat steamapps/workshop/x > docs/copy.txt', 'Get-ChildItem D:\\steamapps\\workshop -Recurse',
  'Get-Content "D:\\steamapps\\common\\DayZServer\\serverDZ.cfg"', 'cp "D:\\steamapps\\workshop\\content\\1\\a.cfg" docs/a.cfg', 'xxd mod/addons/a.pbo | head', 'strings mod/addons/a.pbo', 'sha256sum mod/addons/a.pbo', 'cp mod/addons/a.pbo docs/a-copy.txt',
  'ls steamapps/workshop 2>&1 | head', 'node -e "console.log(require(\'fs\').readFileSync(\'a.pbo\').length)"', 'sqlite3 -readonly studio/item-facts.sqlite "select count(*) from items"', 'cat studio/item-facts.sqlite | wc -c', 'ls -la studio/item-facts.sqlite',
  // reading a protected folder or a PBO and writing somewhere else
  'cp D:/steamapps/workshop/a.cfg /tmp', 'cp mod/addons/a.pbo /tmp', 'cp -t docs D:/steamapps/workshop/a.cfg', 'Copy-Item -Destination docs/a -Path D:/steamapps/workshop/a',
  'Copy-Item D:/steamapps/workshop/a.cfg docs/a.cfg -ErrorAction SilentlyContinue',
  'tar -tf D:/steamapps/workshop/x.tar', 'tar -cf /tmp/b.tar D:/steamapps/workshop', 'unzip -l D:/steamapps/workshop/x.zip', '7z l D:/steamapps/workshop/x.7z',
  'python -c "open(\'a.pbo\',\'rb\').read()"', 'Set-Content -Path docs/a.md -Value "D:/steamapps/workshop"', 'sed -i "s#D:/steamapps/workshop#x#" docs/a.md',
  'cd D:/steamapps/workshop && ls', 'cd D:/steamapps/workshop && cat a.cfg > D:/DayZ-Server-Claude/docs/a.cfg 2>/dev/null', 'rm -rf /tmp/scan/studio-copy', 'mkdir -p studio',
  // a commit message in a heredoc inside quotes, with a stray quote in it
  'git commit -m "$(cat <<\'EOF\'\nsay "hi\nrm studio/item-facts.sqlite\nEOF\n)"',
];
const BLOCKED: { why: string; cmd: string }[] = [
  // rule 1, bash style
  { why: 'redirect into the live server', cmd: 'echo x > "/d/SteamLibrary/steamapps/common/DayZServer/serverDZ.cfg"' },
  { why: 'append into the live server', cmd: 'echo x >> D:/steamapps/common/DayZServer/a.cfg' },
  { why: 'cp into the workshop', cmd: 'cp docs/a.cfg /d/steamapps/workshop/content/221100/1/a.cfg' },
  { why: 'mv into the server', cmd: 'mv a.cfg "D:\\steamapps\\common\\DayZServer\\a.cfg"' },
  { why: 'rm in the workshop', cmd: 'rm -rf /d/steamapps/workshop/content/221100/1' },
  { why: 'mixed case and slashes', cmd: 'rm D:\\SteamApps/Common\\dayzserver/x.cfg' },
  { why: 'tee to the server', cmd: 'echo x | tee /d/steamapps/common/DayZServer/a.txt' },
  { why: 'sed -i in the server', cmd: 'sed -i s/a/b/ /d/steamapps/common/DayZServer/serverDZ.cfg' },
  { why: 'touch in workshop', cmd: 'touch /d/steamapps/workshop/x' },
  { why: 'chained after a safe command', cmd: 'git status && rm /d/steamapps/workshop/x' },
  { why: 'inside bash -c', cmd: 'bash -c "rm /d/steamapps/workshop/x"' },
  { why: 'writing a PBO', cmd: 'cp docs/a.txt mod/addons/a.pbo' },
  { why: 'redirect into a PBO', cmd: 'echo x > mod/addons/a.pbo' },
  { why: 'rm of a PBO', cmd: 'rm mod/addons/a.pbo' },
  { why: 'node writing in the workshop', cmd: 'node -e "require(\'fs\').writeFileSync(\'D:/steamapps/workshop/x\',\'1\')"' },
  // rule 1, PowerShell style
  { why: 'Set-Content in the server', cmd: 'Set-Content -Path "D:\\steamapps\\common\\DayZServer\\serverDZ.cfg" -Value "x"' },
  { why: 'Out-File in the workshop', cmd: '"x" | Out-File D:\\steamapps\\workshop\\a.txt' },
  { why: 'Copy-Item into the server', cmd: 'Copy-Item docs\\a.cfg D:\\steamapps\\common\\DayZServer\\a.cfg' },
  { why: 'Copy-Item -Destination', cmd: 'Copy-Item -Destination D:\\steamapps\\common\\DayZServer\\a.cfg -Path docs\\a.cfg' },
  { why: 'Remove-Item in the workshop', cmd: 'Remove-Item -Recurse -Force D:\\steamapps\\workshop\\content\\1' },
  { why: 'Move-Item into the server', cmd: 'Move-Item a.cfg D:\\steamapps\\common\\DayZServer\\' },
  { why: 'robocopy to the server', cmd: 'robocopy docs D:\\steamapps\\common\\DayZServer /E' },
  { why: 'xcopy to the server', cmd: 'xcopy docs D:\\steamapps\\common\\DayZServer /E /Y' },
  { why: 'del in cmd style', cmd: 'del /q D:\\steamapps\\workshop\\x.txt' },
  { why: 'powershell -Command wrapper', cmd: 'powershell -Command "Remove-Item D:\\steamapps\\workshop\\x"' },
  { why: 'redirect in PowerShell', cmd: 'Get-Date > D:\\steamapps\\workshop\\d.txt' },
  { why: 'Set-Content a PBO', cmd: 'Set-Content mod\\addons\\a.pbo -Value 1' },
  // rule 2, the facts database
  { why: 'rm the database', cmd: 'rm studio/item-facts.sqlite' },
  { why: 'rm -f the journal', cmd: 'rm -f studio/item-facts.sqlite-journal' },
  { why: 'rm the wal file', cmd: 'rm studio/item-facts.sqlite-wal' },
  { why: 'mv the database', cmd: 'mv studio/item-facts.sqlite /tmp/old.sqlite' },
  { why: 'cp over the database', cmd: 'cp /tmp/other.sqlite studio/item-facts.sqlite' },
  { why: 'truncate it', cmd: 'truncate -s 0 studio/item-facts.sqlite' },
  { why: 'redirect truncates it', cmd: ': > studio/item-facts.sqlite' },
  { why: 'echo overwrites it', cmd: 'echo x > studio/item-facts.sqlite' },
  { why: 'Remove-Item the database', cmd: 'Remove-Item studio\\item-facts.sqlite' },
  { why: 'Set-Content the database', cmd: 'Set-Content studio\\item-facts.sqlite -Value ""' },
  { why: 'Move-Item the journal', cmd: 'Move-Item studio\\item-facts.sqlite-journal C:\\Temp' },
  { why: 'git rm the database', cmd: 'git rm -f studio/item-facts.sqlite' },
  { why: 'git checkout over it', cmd: 'git checkout -- studio/item-facts.sqlite' },
  { why: 'git clean -fdx', cmd: 'git clean -fdx' },
  { why: 'git clean -xfd', cmd: 'git clean -xfd' },
  { why: 'git clean -fdX', cmd: 'git clean -fdX' },
  { why: 'git clean -x', cmd: 'git clean -x' },
  { why: 'git -C clean -fdx', cmd: 'git -C /repo clean -fdx' },
  { why: 'after && in a chain', cmd: 'npm run facts && rm studio/item-facts.sqlite' },
  { why: 'inside powershell -Command', cmd: 'pwsh -Command "Remove-Item studio/item-facts.sqlite"' },
  // cd into a protected folder, targets from a pipe or variable, find, move and extract
  { why: 'cd then rm', cmd: 'cd D:/steamapps/workshop && rm a.cfg' },
  { why: 'cd then Remove-Item', cmd: 'cd "D:/steamapps/common/DayZServer"; Remove-Item serverDZ.cfg' },
  { why: 'path in a variable', cmd: 'F=D:/steamapps/workshop/a; rm $F' },
  { why: 'piped to Remove-Item', cmd: 'Get-ChildItem D:/steamapps/workshop | Remove-Item' },
  { why: 'xargs rm', cmd: 'ls D:/steamapps/workshop | xargs rm' },
  { why: 'find -delete', cmd: 'find D:/steamapps/workshop -name x -delete' },
  { why: 'find -exec rm', cmd: 'find D:/steamapps/workshop -exec rm {} +' },
  { why: 'for loop', cmd: 'for f in D:/steamapps/workshop/*; do rm "$f"; done' },
  { why: 'in brackets', cmd: '(cd /tmp && rm D:/steamapps/workshop/a)' },
  { why: 'robocopy /MOVE deletes the source', cmd: 'robocopy D:/steamapps/workshop/a C:/tmp /MOVE' },
  { why: 'cp -t into the workshop', cmd: 'cp -t D:/steamapps/workshop docs/a.cfg' },
  { why: 'tar extract into the workshop', cmd: 'tar -xf a.tar -C D:/steamapps/workshop' },
  { why: 'unzip into the workshop', cmd: 'unzip a.zip -d D:/steamapps/workshop' },
  { why: 'Expand-Archive into the workshop', cmd: 'Expand-Archive a.zip -DestinationPath D:/steamapps/workshop' },
  { why: 'heredoc fed to a shell', cmd: 'bash <<EOF\nrm D:/steamapps/workshop/a\nEOF' },
  { why: 'the studio folder', cmd: 'rm -rf studio' },
  { why: 'Remove-Item the studio folder', cmd: 'Remove-Item -Recurse studio' },
  { why: 'everything in studio', cmd: 'rm studio/*' },
  { why: 'a glob over the database', cmd: 'rm studio/*.sqlite' },
  { why: 'git stash --all takes ignored files', cmd: 'git stash push -a' },
  { why: 'npx is not npm run facts', cmd: 'npx rimraf studio/item-facts.sqlite' },
];

describe('guard hook: calls that must go through', () => {
  for (const c of ALLOWED) it(`allows: ${c.split('\n')[0]}`, () => { const r = bash(c); expect(r.block, r.message).toBe(false); });
  it('allows the file tools on docs/, packages/ and a temp folder', () => {
    for (const p of ['D:\\DayZ-Server-Claude\\docs\\a.md', 'docs/a.md', 'packages/core/test/x.ts', '/tmp/x.txt', 'C:\\Users\\me\\AppData\\Local\\Temp\\x.json', 'studio/item-facts.md', 'CLAUDE.md'])
      for (const tool of ['Write', 'Edit', 'MultiEdit']) expect(guard.evaluate(tool, { file_path: p }, frags).block, `${tool} ${p}`).toBe(false);
    expect(guard.evaluate('NotebookEdit', { notebook_path: 'docs/n.ipynb' }, frags).block).toBe(false);
  });
  it('ignores tools and inputs it does not know', () => {
    expect(guard.evaluate('Read', { file_path: 'D:\\steamapps\\workshop\\a.pbo' }, frags).block).toBe(false);
    expect(guard.evaluate('Bash', {}, frags).block).toBe(false);
    expect(guard.evaluate('Write', {}, frags).block).toBe(false);
  });
});

describe('guard hook: calls that must be blocked', () => {
  for (const b of BLOCKED) it(`blocks (${b.why}): ${b.cmd.split('\n')[0]}`, () => { const r = bash(b.cmd); expect(r.block).toBe(true); expect(r.message).toMatch(/Blocked by the guard hook/); });
  it('blocks the file tools on the live server, the workshop, a PBO and the facts database', () => {
    for (const p of ['D:\\steamapps\\common\\DayZServer\\serverDZ.cfg', 'd:/STEAMAPPS/Workshop/content/1/a.cfg', 'mod/addons/a.pbo', 'C:\\x\\A.PBO', 'studio/item-facts.sqlite', 'D:\\repo\\studio\\item-facts.sqlite-journal'])
      for (const tool of ['Write', 'Edit', 'MultiEdit']) expect(guard.evaluate(tool, { file_path: p }, frags).block, `${tool} ${p}`).toBe(true);
    expect(guard.evaluate('NotebookEdit', { notebook_path: 'D:\\steamapps\\workshop\\n.ipynb' }, frags).block).toBe(true);
  });
  it('protected fragments come from the list: case-insensitive, either slash, comments and blank lines ignored', () => {
    const custom = guard.parseFragments('# a comment\n\nMy\\Live\\Server\n');
    expect(custom).toEqual(['my/live/server']);
    expect(guard.evaluate('Bash', { command: 'rm d:/MY/live/SERVER/a' }, custom).block).toBe(true);
    expect(guard.evaluate('Bash', { command: 'rm steamapps/workshop/a' }, custom).block).toBe(false);
  });
});

// The PowerShell tool (owner decision, 12 Dec 2026). PowerShell quoting differs from bash: backtick escapes, backslash does not.
const ps = (command: string) => guard.evaluate('PowerShell', { command }, frags);
const PS_ALLOWED: string[] = [
  'git status', 'git add docs/x.md; if ($?) { git commit -m "x" }; if ($?) { git push }',
  "git add docs/x.md; if ($?) { git commit -m @'\nrm studio/item-facts.sqlite\n[IO.File]::Delete('studio/item-facts.sqlite') in steamapps\\workshop\n'@ }",
  'git commit -m "[IO.File]::Delete(\'studio/item-facts.sqlite\')"', 'npm test', 'npm run facts', 'npx vitest run', 'gh pr view 12',
  'Get-ChildItem D:\\steamapps\\workshop -Recurse | Select-Object -First 5', 'Test-Path D:\\steamapps\\workshop\\a', 'Get-Content "D:\\steamapps\\common\\DayZServer\\serverDZ.cfg" -Raw',
  'Copy-Item "D:\\steamapps\\workshop\\x\\" "D:\\tmp\\"', 'Copy-Item D:\\steamapps\\workshop\\a,D:\\steamapps\\workshop\\b $env:TEMP', 'Compress-Archive -Path D:\\steamapps\\workshop\\a -DestinationPath D:\\tmp\\a.zip',
  'New-Item -ItemType Directory -Force docs\\new', 'Remove-Item -Recurse -Force $env:TEMP\\scratch -Confirm:$false', 'Get-Content D:\\steamapps\\workshop\\a | Set-Content $env:TEMP\\a',
  "$x = [IO.File]::ReadAllText('D:\\steamapps\\workshop\\a'); $x", "[IO.File]::Copy('D:\\steamapps\\workshop\\a', 'D:\\tmp\\a')", "[IO.File]::WriteAllText('docs\\a.md', 'see steamapps\\workshop')",
  "# don't touch steamapps\\workshop, rm studio/item-facts.sqlite\ngit status", '<# Remove-Item D:\\steamapps\\workshop\\x #> git log --oneline', 'Set-Content docs\\a.md "steamapps\\workshop" -Encoding utf8',
];
const PS_BLOCKED: { why: string; cmd: string }[] = [
  { why: 'Remove-Item', cmd: 'Remove-Item -Recurse -Force D:\\steamapps\\workshop\\x' },
  { why: 'trailing backslash then a delete', cmd: 'Test-Path "D:\\tmp\\"; Remove-Item "D:\\steamapps\\workshop\\x\\"' },
  { why: 'backtick continuation', cmd: 'Remove-Item `\n  -Path D:\\steamapps\\workshop\\x' },
  { why: 'script block without spaces, $_', cmd: 'Get-ChildItem D:\\steamapps\\workshop | %{ri $_}' },
  { why: 'ForEach-Object block', cmd: 'gci D:\\steamapps\\workshop | ForEach-Object {Remove-Item $_.FullName}' },
  { why: 'path in a variable', cmd: "$p='D:\\steamapps\\workshop\\x'; Remove-Item $p" },
  { why: 'assigned result of a delete', cmd: '$r = Remove-Item D:\\steamapps\\workshop\\x -PassThru' },
  { why: 'comma list', cmd: 'Remove-Item docs\\a.md, D:\\steamapps\\workshop\\x' },
  { why: 'comment with a quote before the delete', cmd: "# don't\nRemove-Item D:\\steamapps\\workshop\\x" },
  { why: '.NET write', cmd: "[IO.File]::WriteAllText('D:\\steamapps\\workshop\\x', 'y')" },
  { why: '.NET delete of the database', cmd: "[System.IO.File]::Delete('studio\\item-facts.sqlite')" },
  { why: '.NET delete of a variable', cmd: "$p = 'D:\\steamapps\\workshop\\x'; [IO.File]::Delete($p)" },
  { why: '.NET copy into the server', cmd: "[IO.File]::Copy('a.cfg', 'D:\\steamapps\\common\\DayZServer\\a.cfg', $true)" },
  { why: '.Delete() method', cmd: '(Get-Item D:\\steamapps\\workshop\\x).Delete()' },
  { why: 'Invoke-Expression', cmd: 'iex "Remove-Item D:\\steamapps\\workshop\\x"' },
  { why: 'Start-Process robocopy', cmd: "Start-Process robocopy -ArgumentList 'docs','D:\\steamapps\\common\\DayZServer'" },
  { why: 'Compress-Archive into the workshop', cmd: 'Compress-Archive -Path docs -DestinationPath D:\\steamapps\\workshop\\d.zip' },
  { why: 'Export-Csv into the workshop', cmd: 'Get-Process | Export-Csv D:\\steamapps\\workshop\\p.csv' },
  { why: 'all-streams redirect', cmd: 'Get-Date *> D:\\steamapps\\workshop\\d.txt' },
  { why: 'cd then delete', cmd: 'Set-Location -Path D:\\steamapps\\workshop; Remove-Item a.cfg' },
  { why: 'delete the database', cmd: 'Remove-Item studio\\item-facts.sqlite -Force' },
  { why: 'studio listing piped to delete', cmd: 'Get-ChildItem studio | Remove-Item' },
  { why: 'git clean -x', cmd: 'git clean -fdx' },
  { why: 'bash inside PowerShell', cmd: 'bash -c "rm /d/steamapps/workshop/x"' },
];

describe('guard hook: the PowerShell tool', () => {
  for (const c of PS_ALLOWED) it(`allows: ${c.split('\n')[0]}`, () => { const r = ps(c); expect(r.block, r.message).toBe(false); });
  for (const b of PS_BLOCKED) it(`blocks (${b.why}): ${b.cmd.split('\n')[0]}`, () => { const r = ps(b.cmd); expect(r.block).toBe(true); expect(r.message).toMatch(/Blocked by the guard hook/); });
});

// Owner decision, 12 Dec 2026: "Allow in temp". A .pbo may be written inside a temporary folder; the protected paths still count there.
const tmp = tmpdir().replace(/\\/g, '/');
const gitBashTmp = tmp.replace(/^([A-Za-z]):/, (_, d: string) => '/' + d.toLowerCase());
describe('guard hook: .pbo files in temporary folders', () => {
  const allowed = [
    `curl -L -o "${tmp}/scan/a.pbo" https://example.invalid/a.pbo`, `cp D:/steamapps/workshop/x/a.pbo "${gitBashTmp}/scan/a.pbo"`, 'echo x > /tmp/scan/a.pbo', 'rm /tmp/scan/a.pbo',
    'cp docs/a.bin $TEMP/a.pbo', 'cp docs/a.bin "${TMPDIR}/scan/a.pbo"', 'cp docs/a.bin $TMP/a.pbo',
  ];
  for (const c of allowed) it(`allows: ${c}`, () => { const r = bash(c); expect(r.block, r.message).toBe(false); });
  const psAllowed = ['Copy-Item D:\\steamapps\\workshop\\x\\a.pbo $env:TEMP\\scan\\a.pbo', 'Invoke-WebRequest https://example.invalid/a.pbo -OutFile "$env:TMP\\a.pbo"', `Remove-Item "${tmpdir()}\\scan\\a.pbo"`];
  for (const c of psAllowed) it(`allows (PowerShell): ${c}`, () => { const r = ps(c); expect(r.block, r.message).toBe(false); });
  it('allows the file tools on a .pbo in the system temp folder', () => {
    for (const p of [join(tmpdir(), 'scan', 'a.pbo'), `${tmp}/a.PBO`]) expect(guard.evaluate('Write', { file_path: p }, frags).block, p).toBe(false);
  });
  const blocked = [
    'echo x > /tmp/../mod/a.pbo', `cp docs/a.bin "${tmp}/../a.pbo"`, 'cp docs/a.bin mod/tmp/a.pbo', 'cp docs/a.bin D:/mods/appdata/local/temp/a.pbo', 'cp docs/a.bin D:/tmp/a.pbo',
    'cp docs/a.bin C:/Temp/a.pbo', 'cp docs/a.bin $TEMPLATES/a.pbo', 'cp docs/a.bin $scratch/a.pbo', 'cp docs/a.bin /tmpx/a.pbo', 'cd /tmp && echo x > a.pbo',
    'echo x > /tmp/steamapps/workshop/a.pbo', 'rm "$TEMP/steamapps/common/DayZServer/a.pbo"', 'mv mod/addons/a.pbo /tmp/scan/',
  ];
  for (const c of blocked) it(`blocks: ${c}`, () => { expect(bash(c).block).toBe(true); });
  it('the protected paths win inside the system temp folder, for the file tools too', () => {
    for (const p of [join(tmpdir(), 'steamapps', 'workshop', 'a.pbo'), `${tmp}/../a.pbo`]) expect(guard.evaluate('Write', { file_path: p }, frags).block, p).toBe(true);
  });
});

describe('guard hook: the real script, as Claude Code runs it', () => {
  const run = (stdin: string) => spawnSync(process.execPath, [script], { input: stdin, encoding: 'utf8', cwd: root });
  it('exit code 2 and a plain message on stderr for a blocked call', () => {
    const r = run(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'rm studio/item-facts.sqlite' } }));
    expect(r.status).toBe(2); expect(r.stderr).toMatch(/facts database/); expect(r.stdout).toBe('');
  });
  it('exit code 0 for an allowed call, with the protected-paths file from .claude/', () => {
    expect(run(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git commit -m "x" && git push' } })).status).toBe(0);
    expect(run(JSON.stringify({ tool_name: 'Write', tool_input: { file_path: 'docs/a.md', content: 'x' } })).status).toBe(0);
    expect(run(JSON.stringify({ tool_name: 'Write', tool_input: { file_path: 'D:\\steamapps\\workshop\\a.txt', content: 'x' } })).status).toBe(2);
  });
  it('fails open: broken input lets the action through with a warning', () => {
    for (const bad of ['', 'not json', '{"tool_name":', 'null', '[]']) { const r = run(bad); expect(r.status, bad).toBe(0); expect(r.stderr).toMatch(/fail open/); }
  });
  it('blocks a PowerShell tool call too (exit 2)', () => {
    expect(run(JSON.stringify({ tool_name: 'PowerShell', tool_input: { command: 'Remove-Item studio\\item-facts.sqlite' } })).status).toBe(2);
  });
  it('is wired up in .claude/settings.json for the six tools and runs the script from the project folder', () => {
    const s = JSON.parse(readFileSync(join(root, '.claude', 'settings.json'), 'utf8'));
    const h = s.hooks.PreToolUse; expect(h).toHaveLength(2); // the second entry is the git-rules hook H4 (tooling Task 5, 15 Dec 2026)
    expect(h[0].matcher.split('|').sort()).toEqual(['Bash', 'Edit', 'MultiEdit', 'NotebookEdit', 'PowerShell', 'Write']); // PowerShell added by the owner, 12 Dec 2026
    expect(h[0].hooks[0]).toEqual({ type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/scripts/guard.mjs"' });
    expect(h[1]).toEqual({ matcher: 'Bash|PowerShell', hooks: [{ type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/scripts/git-rules.mjs"' }] });
    expect(Object.keys(s).sort()).toEqual(['enabledPlugins', 'extraKnownMarketplaces', 'hooks', 'permissions']); // plugin keys added by the owner, 12 Dec 2026; 'permissions' added in step P2 (owner, 16 Dec 2026)
    // The exact rule syntax is Skill(<name>), with <plugin>:<skill> for a plugin's skill (Claude Code docs, skills page, checked 16 Dec 2026).
    // The other rules were added on the owner's yes of 23 Dec 2026 (docs/records/guard-hooks.md, "Deny rules"). Only deny rules belong here: an allow rule would switch off a question.
    const shell = ['npm run facts*', 'git reset --hard*', 'git clean *', 'git stash drop*', 'git stash clear*'];
    expect(s.permissions).toEqual({ deny: ['Skill(superpowers:finishing-a-development-branch)', 'Edit(//**/steamapps/common/DayZServer/**)', 'Edit(//**/steamapps/workshop/**)',
      ...shell.flatMap((c) => [`Bash(${c})`, `PowerShell(${c})`])] });
  });
  it('every folder in the protected-paths file also has a deny rule for the file-editing tools, so the two lists cannot drift apart', () => {
    const s = JSON.parse(readFileSync(join(root, '.claude', 'settings.json'), 'utf8'));
    const denied = (s.permissions.deny as string[]).map((r) => /^Edit\(\/\/\*\*\/(.+)\/\*\*\)$/.exec(r)?.[1]?.toLowerCase()).filter(Boolean);
    expect(denied.sort()).toEqual([...frags].sort());
  });
  it('the protected-paths file holds the two default fragments', () => {
    expect(frags).toEqual(['steamapps/common/dayzserver', 'steamapps/workshop']);
  });
});
