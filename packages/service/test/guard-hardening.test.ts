// Step P2 (A4 items 1 and 3, F-112, F-113): gaps in scripts/guard.mjs found by the tooling evaluation of 16 Dec 2026.
// Each BLOCKED line got through before the fix. The ALLOWED lines are the ordinary commands that must keep working (reading the live folders
// and the facts database is always allowed). A SAFETY NET, NOT A LOCK; see docs/records/guard-hooks.md.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../../', import.meta.url));
type Evaluate = (tool: string, input: unknown, fragments?: string[]) => { block: boolean; message?: string };
const guard = (await import(pathToFileURL(join(root, 'scripts', 'guard.mjs')).href)) as { evaluate: Evaluate; parseFragments: (t: string) => string[] };
const frags = guard.parseFragments(readFileSync(join(root, '.claude', 'protected-paths.txt'), 'utf8'));
const bash = (command: string) => guard.evaluate('Bash', { command }, frags);
const ps = (command: string) => guard.evaluate('PowerShell', { command }, frags);
const LIVE = 'D:\\steamapps\\common\\DayZServer';

describe('A4.1: git aimed at the live server folder', () => {
  const blocked = [
    `git -C "${LIVE}" reset --hard`, `git -C "${LIVE}" clean -fd`, 'git -C D:/steamapps/common/DayZServer checkout -f main', 'git -C D:/steamapps/workshop checkout .',
    `git --work-tree="${LIVE}" checkout -f main`, 'git --work-tree D:/steamapps/workshop checkout -- .', 'git --git-dir=D:/steamapps/workshop/.git checkout -f',
    `git clone https://example.invalid/y.git "${LIVE}\\clone"`, 'git clone https://example.invalid/y.git D:/steamapps/workshop/y', 'git -C D:/steamapps/workshop apply x.patch',
    'git -C D:/steamapps/workshop pull', `cd "${LIVE}" && git reset --hard`, `cd "${LIVE}" && git clone https://example.invalid/y.git`, 'git -c core.autocrlf=false -C D:/steamapps/workshop checkout -f',
  ];
  it.each(blocked)('blocks: %s', (c) => { const r = bash(c); expect(r.block, c).toBe(true); expect(r.message).toMatch(/live server/); });
  it('blocks the same in PowerShell', () => { expect(ps(`git -C "${LIVE}" reset --hard`).block).toBe(true); expect(ps(`Set-Location "${LIVE}"; git clean -fd`).block).toBe(true); });
  const allowed = [
    `git -C "${LIVE}" status`, `git -C "${LIVE}" log --oneline -5`, 'git -C D:/steamapps/workshop diff', 'git -C D:/steamapps/workshop ls-files', 'git -C D:/steamapps/workshop rev-parse HEAD', `cd "${LIVE}" && git status`,
    'git -C /some/repo reset --hard', 'git -C /some/repo clean -fd', 'git clone https://example.invalid/y.git /tmp/y', 'git clone https://example.invalid/y.git', 'git clone D:/steamapps/workshop/a /tmp/x',
    'git --work-tree=/some/repo checkout -f main', 'git --git-dir=/some/repo/.git status',
  ];
  it.each(allowed)('allows: %s', (c) => { expect(bash(c).block, c).toBe(false); });
});

describe('A4.3: sqlite3 writes on the facts database', () => {
  const db = 'studio/item-facts.sqlite';
  const blocked = [
    `sqlite3 ${db} "drop table items"`, `sqlite3 ${db} "DELETE FROM items"`, `sqlite3 ${db} "update items set nominal=1"`, `sqlite3 ${db} "insert into items values (1)"`, `sqlite3 ${db} "alter table items add x"`,
    `sqlite3 ${db} "vacuum"`, `sqlite3 ${db} ".restore /tmp/x"`, `sqlite3 ${db} ".import /tmp/x.csv items"`, `sqlite3 ${db} ".read /tmp/fix.sql"`, `sqlite3 ${db} "PRAGMA journal_mode=DELETE"`,
    `sqlite3 ${db} <<EOF\ndelete from items;\nEOF`, `echo "delete from items" | sqlite3 ${db}`, `sqlite3 -cmd "delete from items" ${db}`, 'sqlite3.exe studio\\item-facts.sqlite "drop table items"',
    `sqlite3 ./${db} "create table x(a)"`, `sqlite3 ${db} "reindex"`, `sqlite3 ${db} "attach database '/tmp/x.db' as o"`, `sqlite3 ${db} "detach database o"`, `sqlite3 ${db} ".clone /tmp/x.db"`, 'sqlite3 studio/item-fa\\cts.sqlite "drop table items"', 'sqlite3 C:\\repo\\studio\\item-facts.sqlite "delete from items"', `sqlite3 ${db}-wal "delete from items"`,
    `python -c "import sqlite3; sqlite3.connect('${db}').execute('delete from items')"`, `node -e "new (require('node:sqlite').DatabaseSync)('${db}').exec('DROP TABLE items')"`,
  ];
  it.each(blocked)('blocks: %s', (c) => { const r = bash(c); expect(r.block, c).toBe(true); expect(r.message).toMatch(/facts database/); });
  it('blocks it in PowerShell too', () => { expect(ps('sqlite3 studio\\item-facts.sqlite "drop table items"').block).toBe(true); });
  const allowed = [
    `sqlite3 -readonly ${db} "select count(*) from items"`, `sqlite3 ${db} "select * from items limit 5"`, `sqlite3 ${db} ".tables"`, `sqlite3 ${db} ".schema items"`, `sqlite3 ${db} <<EOF\nselect 1;\nEOF`,
    `echo "select 1" | sqlite3 ${db}`, `sqlite3 -readonly ${db} "delete from items"`, `sqlite3 -READONLY ${db} "update items set a=1"`, 'sqlite3 /tmp/scratch.db "delete from t"', 'sqlite3 :memory: "create table t(a)"', `sqlite3 -readonly ${db} ".dump" > /tmp/dump.sql`,
    `python -c "import sqlite3; print(sqlite3.connect('${db}').execute('select 1').fetchall())"`, 'npm run facts',
  ];
  it.each(allowed)('allows: %s', (c) => { expect(bash(c).block, c).toBe(false); });
});

describe('F-112: the >| redirect is a redirect', () => {
  it.each(['echo x >| D:/steamapps/workshop/a.txt', 'echo x >| studio/item-facts.sqlite', `echo x >|"${LIVE}\\a.cfg"`, 'echo x >|D:/steamapps/common/DayZServer/a.cfg'])('blocks: %s', (c) => { expect(bash(c).block, c).toBe(true); });
  it.each(['echo x >| docs/a.md', 'echo x >| /tmp/a.txt', 'ls | head', 'echo a || echo b'])('allows: %s', (c) => { expect(bash(c).block, c).toBe(false); });
});

describe('F-113: a backslash inside a word does not hide the name', () => {
  it.each([
    'rm studio/item-facts.sql\\ite', 'rm studio/item-facts.sqli\\te', 'echo x > studio/item-fa\\cts.sqlite', 'mv studio/item-f\\acts.sqlite /tmp/x', 'rm D:/steamapps/work\\shop/a.cfg', 'cp a.txt D:/steamapps/comm\\on/DayZServer/a.txt',
  ])('blocks: %s', (c) => { expect(bash(c).block, c).toBe(true); });
  it.each(['echo "item\\facts" > docs/a.md', 'cp docs\\a.md docs\\b.md', 'ls D:\\steamapps\\workshop', 'cat studio/item-fa\\cts.sqlite | wc -c', 'rm docs/a\\ b.md'])('allows: %s', (c) => { expect(bash(c).block, c).toBe(false); });
});
