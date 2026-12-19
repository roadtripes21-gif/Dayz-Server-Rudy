// Step P2 (item 9): tests of the automatic checks in scripts/checks/ (what each one catches, on small made-up inputs) and one run of each against the real repository.
// The checks that run inside every full test run (no-write, test baseline) have their end-to-end tests in automatic-checks-run.test.ts.
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const load = async <T>(name: string) => (await import(pathToFileURL(join(root, 'scripts', 'checks', name)).href)) as T;
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const tmp = (p: string) => { const d = mkdtempSync(join(tmpdir(), p)); dirs.push(d); return d; };
const put = (dir: string, rel: string, text: string) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); };
const json = (rel: string) => JSON.parse(readFileSync(join(root, rel), 'utf8'));

type NoWrite = {
  hashTree: (d: string) => string; snapshot: (r: string) => Record<string, string>; differences: (a: Record<string, string>, b: Record<string, string>) => string[];
  scanWriteCalls: (f: [string, string][]) => Record<string, Record<string, number>>; checkWriteCalls: (f: Record<string, Record<string, number>>, a: Record<string, unknown>) => string[]; sourceFiles: (r: string) => [string, string][];
};
describe('check 1: no-write (hashes and the write-site scan)', () => {
  it('hashTree changes when a file changes, appears, disappears or is renamed, and not otherwise', async () => {
    const { hashTree } = await load<NoWrite>('no-write.mjs'); const d = tmp('nw-'); put(d, 'a/x.txt', '1'); put(d, 'b.txt', '2');
    const h0 = hashTree(d); expect(hashTree(d)).toBe(h0);
    put(d, 'a/x.txt', '1'); expect(hashTree(d)).toBe(h0); // same bytes written again: not a change in content
    put(d, 'a/x.txt', '3'); const h1 = hashTree(d); expect(h1).not.toBe(h0);
    put(d, 'new.txt', ''); const h2 = hashTree(d); expect(h2).not.toBe(h1);
    rmSync(join(d, 'new.txt')); expect(hashTree(d)).toBe(h1);
    rmSync(join(d, 'b.txt')); expect(hashTree(d)).not.toBe(h1);
    expect(hashTree(join(d, 'nope'))).toBe('absent');
  });
  it('hashTree notices a rename with the same content, and an empty folder appearing', async () => {
    const { hashTree } = await load<NoWrite>('no-write.mjs'); const d = tmp('nw-'); put(d, 'a.txt', 'same');
    const h0 = hashTree(d); renameSync(join(d, 'a.txt'), join(d, 'b.txt')); const h1 = hashTree(d); expect(h1).not.toBe(h0);
    mkdirSync(join(d, 'empty')); expect(hashTree(d)).not.toBe(h1);
  });
  it('a snapshot of server-copy/ and the facts database reports a change in either, and names it', async () => {
    const { snapshot, differences } = await load<NoWrite>('no-write.mjs'); const d = tmp('nw-'); put(d, 'server-copy/mpmissions/types.xml', '<types/>');
    const a = snapshot(d); expect(differences(a, snapshot(d))).toEqual([]);
    put(d, 'server-copy/mpmissions/types.xml', '<types x="1"/>'); expect(differences(a, snapshot(d)).join('\n')).toMatch(/server-copy\/ changed during the test run/);
    const b = snapshot(d); put(d, 'studio/item-facts.sqlite', 'x'); expect(differences(b, snapshot(d)).join('\n')).toMatch(/item-facts\.sqlite changed.*did not exist before/);
    const c = snapshot(d); rmSync(join(d, 'studio', 'item-facts.sqlite')); expect(differences(c, snapshot(d)).join('\n')).toMatch(/removed/);
  });
  it('the write-site scan finds calls, ignores comments, and reports a new site, an extra call and a vanished approved call', async () => {
    const { scanWriteCalls, checkWriteCalls } = await load<NoWrite>('no-write.mjs');
    const found = scanWriteCalls([['a.ts', "import fs from 'node:fs';\n// fs.rmSync(x)\nfs.writeFileSync(p, d); fs.writeFileSync(q, d);\n/* rm(y) */ await rename(a, b);\nopenSync(f, 'w');\nopenSync(f, 'r');"], ['b.ts', 'process.stdout.write("x"); readFile(p);']]);
    expect(found).toEqual({ 'a.ts': { writeFileSync: 2, rename: 1, 'open(write)': 1 } });
    expect(checkWriteCalls(found, { 'a.ts': { calls: { writeFileSync: 2, rename: 1, 'open(write)': 1 } } })).toEqual([]);
    expect(checkWriteCalls(found, { 'a.ts': { calls: { writeFileSync: 1, rename: 1, 'open(write)': 1 } } }).join()).toMatch(/2 call\(s\) of writeFileSync, 1 approved/);
    expect(checkWriteCalls(found, {}).length).toBe(3);
    expect(checkWriteCalls({}, { 'a.ts': { calls: { rm: 1 } } }).join()).toMatch(/approved but only 0 found/);
  });
  it('the real source files write only through the approved sites', async () => {
    const m = await load<NoWrite>('no-write.mjs'); const approved = json('scripts/checks/approved-write-sites.json'); delete approved.note;
    expect(m.checkWriteCalls(m.scanWriteCalls(m.sourceFiles(root)), approved)).toEqual([]);
    for (const [path, a] of Object.entries(approved) as [string, { reason: string }][]) expect(a.reason.length, path).toBeGreaterThan(20);
  });
  it('the browser and shared code (ui, core) write nothing at all', async () => {
    const m = await load<NoWrite>('no-write.mjs'); const found = m.scanWriteCalls(m.sourceFiles(root));
    expect(Object.keys(found).filter((p) => /^packages\/(ui|core)\//.test(p))).toEqual([]);
  });
});

type Baseline = { compareBaseline: (b: unknown, r: unknown) => { ok: boolean; problems: string[]; notes: string[] }; findOnly: (f: [string, string][]) => string[]; testSourceFiles: (r: string) => [string, string][]; unusedSkips: (b: unknown, r: unknown) => unknown[] };
describe('check 2: test-count baseline', () => {
  const base = { testFiles: 2, tests: 4, allowedSkips: [{ file: 'a.test.ts', name: 'needs root', reason: 'root only' }] };
  const t = (file: string, name: string, state = 'passed') => ({ file, name, state });
  const good = { files: 2, tests: [t('a.test.ts', 'one'), t('a.test.ts', 'two'), t('b.test.ts', 'three'), t('a.test.ts', 'needs root', 'skipped')] };
  it('passes a run that matches, and one that skips only what is listed', async () => {
    const { compareBaseline } = await load<Baseline>('test-baseline.mjs');
    expect(compareBaseline(base, good).ok).toBe(true);
    expect(compareBaseline(base, { files: 2, tests: [...good.tests.slice(0, 3), t('a.test.ts', 'needs root')] }).ok).toBe(true); // the listed skip ran: fine
  });
  it.each([
    ['a test file disappears', { files: 1, tests: good.tests }, /Only 1 test files ran/],
    ['a test is deleted', { files: 2, tests: good.tests.slice(1) }, /Only 3 tests were registered/],
    ['a new test is skipped without being listed', { files: 2, tests: [...good.tests, t('b.test.ts', 'sneaky', 'skipped')] }, /not on the allowlist: b\.test\.ts > sneaky/],
    ['a listed skip appears under another name', { files: 2, tests: [...good.tests.slice(0, 3), t('a.test.ts', 'other', 'skipped')] }, /not on the allowlist/],
    ['a todo test', { files: 2, tests: [...good.tests, t('b.test.ts', 'later', 'todo')] }, /not on the allowlist/],
    ['a test fails', { files: 2, tests: [t('a.test.ts', 'one', 'failed'), ...good.tests.slice(1)] }, /1 test\(s\) failed/],
    ['tests pass less often than the floor', { files: 2, tests: [...good.tests.slice(0, 2), t('b.test.ts', 'three', 'skipped'), good.tests[3]] }, /Only 2 tests passed; at least 3 must/],
  ])('fails when %s', async (_n, run, re) => {
    const { compareBaseline } = await load<Baseline>('test-baseline.mjs'); const r = compareBaseline(base, run);
    expect(r.ok).toBe(false); expect(r.problems.join('\n')).toMatch(re);
  });
  it('says so (a note, not a failure) when there are more tests than the baseline', async () => {
    const { compareBaseline } = await load<Baseline>('test-baseline.mjs'); const r = compareBaseline(base, { files: 3, tests: [...good.tests, t('c.test.ts', 'new')] });
    expect(r.ok).toBe(true); expect(r.notes.join()).toMatch(/Raise docs\/records\/test-baseline\.json/);
  });
  it('finds .only( in test source and nothing else', async () => {
    const { findOnly } = await load<Baseline>('test-baseline.mjs');
    const dot = '.only'; // built here so this file itself holds no literal .only call
    expect(findOnly([['a.ts', `it${dot}('x', () => {})`], ['b.ts', `describe${dot}('x', () => {})`], ['c.ts', `// it${dot}('x')\nit('only is a word', () => {})`], ['d.ts', "it('x', () => {})"]])).toEqual(['a.ts', 'b.ts']);
  });
  it('the real test files contain no .only(', async () => { const m = await load<Baseline>('test-baseline.mjs'); expect(m.findOnly(m.testSourceFiles(root))).toEqual([]); });
  it('the baseline file is well formed and every allowed skip has a reason', () => {
    const b = json('docs/records/test-baseline.json');
    expect(Number.isInteger(b.testFiles) && Number.isInteger(b.tests) && b.tests > 2000).toBe(true);
    for (const s of b.allowedSkips) { expect(typeof s.file).toBe('string'); expect(typeof s.name).toBe('string'); expect(s.reason.length).toBeGreaterThan(10); }
  });
});

type Live = { checkLiveServer: (f: [string, string][], a: Record<string, unknown>) => string[]; liveServerFiles: (r: string) => [string, string][] };
describe('check 3: live-server', () => {
  const frag = 'D:\\steamapps\\common\\DayZServer\\a.cfg';
  it('fails for a file that names a game folder and is not listed, in either slash style, and for a stale list entry', async () => {
    const { checkLiveServer } = await load<Live>('live-server.mjs');
    expect(checkLiveServer([['packages/x/src/a.ts', `const p = "${frag}";`]], {}).join()).toMatch(/packages\/x\/src\/a\.ts:1 names the live server/);
    expect(checkLiveServer([['b.ts', 'x\nD:/Steam/steamapps/workshop/content']], {}).join()).toMatch(/b\.ts:2/);
    expect(checkLiveServer([['b.ts', 'x\nD:/Steam/steamapps/common/DayZServer/a.cfg']], {}).join()).toMatch(/b\.ts:2/);
    expect(checkLiveServer([['b.ts', 'C:\\Steam\\steamapps\\COMMON\\dayzserver\\a.cfg']], {}).join()).toMatch(/b\.ts:1/);
    expect(checkLiveServer([['c.ts', 'const ok = 1;']], { 'gone.ts': { reason: 'x' } }).join()).toMatch(/gone\.ts is listed .* no longer exists/);
  });
  it('lets a listed file name the folders, but a strict one only on lines with no write call', async () => {
    const { checkLiveServer } = await load<Live>('live-server.mjs');
    expect(checkLiveServer([['t.ts', `'cp "${frag}" x'`]], { 't.ts': { reason: 'x' } })).toEqual([]);
    expect(checkLiveServer([['g.mjs', `const F = ['${frag}'];`]], { 'g.mjs': { reason: 'x', strict: true } })).toEqual([]);
    expect(checkLiveServer([['g.mjs', `fs.writeFileSync("${frag}", d);`]], { 'g.mjs': { reason: 'x', strict: true } }).join()).toMatch(/calls a write function on the same line/);
  });
  it('the real code names the game folders only in the listed files', async () => {
    const m = await load<Live>('live-server.mjs'); const allowed = json('scripts/checks/live-server-allowed.json'); delete allowed.note;
    expect(m.checkLiveServer(m.liveServerFiles(root), allowed)).toEqual([]);
    for (const [p, a] of Object.entries(allowed) as [string, { reason: string }][]) expect(a.reason.length, p).toBeGreaterThan(15);
  });
});

type Shots = { parsePullFiles: (t: string) => { status: string; path: string }[]; checkScreenshots: (c: { status: string; path: string }[], restyle: boolean) => { ok: boolean; problems: string[]; notes: string[] }; parseNameStatus: (t: string) => { status: string; path: string }[] };
describe('check 4: approved screenshots', () => {
  const F = 'docs/reports/screenshots/';
  it('a changed or deleted approved screenshot fails; a new one, or another file, does not; the restyle flag allows it', async () => {
    const { checkScreenshots } = await load<Shots>('approved-screenshots.mjs');
    expect(checkScreenshots([{ status: 'A', path: F + 'new.png' }, { status: 'M', path: 'docs/x.md' }], false).ok).toBe(true);
    expect(checkScreenshots([{ status: 'M', path: F + 's04-1.png' }], false).problems.join()).toMatch(/Changed approved screenshot docs\/reports\/screenshots\/s04-1\.png/);
    expect(checkScreenshots([{ status: 'D', path: F + 's04-1.png' }], false).problems.join()).toMatch(/Deleted approved screenshot/);
    const r = checkScreenshots([{ status: 'M', path: F + 's04-1.png' }], true); expect(r.ok).toBe(true); expect(r.notes.join()).toMatch(/restyle/);
  });
  it('parses git name-status output', async () => {
    const { parseNameStatus } = await load<Shots>('approved-screenshots.mjs');
    expect(parseNameStatus('M\tdocs/reports/screenshots/a b.png\nA\tx.png\n')).toEqual([{ status: 'M', path: 'docs/reports/screenshots/a b.png' }, { status: 'A', path: 'x.png' }]);
  });
  it('reads the pull request file list from GitHub, including a file renamed away from the folder', async () => {
    const { parsePullFiles, checkScreenshots } = await load<Shots>('approved-screenshots.mjs');
    const list = `added\t${F}new.png\t\nmodified\tsrc/a.ts\t\nrenamed\tdocs/moved.png\t${F}old.png\nremoved\t${F}gone.png\t\nchanged\t${F}mode.png\t`;
    expect(parsePullFiles(list)).toEqual([{ status: 'A', path: F + 'new.png' }, { status: 'M', path: 'src/a.ts' }, { status: 'R', path: 'docs/moved.png' }, { status: 'D', path: F + 'old.png' }, { status: 'D', path: F + 'gone.png' }, { status: 'M', path: F + 'mode.png' }]);
    expect(checkScreenshots(parsePullFiles(list), false).problems).toHaveLength(3);
    expect(checkScreenshots(parsePullFiles(`added\t${F}new.png\t\nmodified\tsrc/a.ts\t`), false).ok).toBe(true);
  });
  it('the script reads that list on stdin (CI form)', () => {
    const run = (input: string, env: Record<string, string> = {}) => spawnSync(process.execPath, [join(root, 'scripts', 'checks', 'approved-screenshots.mjs'), '--stdin'], { input, encoding: 'utf8', env: { ...process.env, RESTYLE: '', ...env } });
    expect(run(`modified\t${F}a.png\t\n`).status).toBe(1);
    expect(run(`modified\t${F}a.png\t\n`, { RESTYLE: 'true' }).status).toBe(0);
    expect(run(`added\t${F}a.png\t\nmodified\tx.ts\t\n`).status).toBe(0);
    expect(run('').status).toBe(0);
  });
  it('the script compares a real branch with main (modified fails, added passes, RESTYLE=1 allows)', () => {
    const d = tmp('shots-'); const g = (...a: string[]) => spawnSync('git', a, { cwd: d, encoding: 'utf8' });
    g('init', '-q', '-b', 'main'); g('config', 'user.email', 'a@b.c'); g('config', 'user.name', 'x');
    put(d, F + 'old.png', 'one'); g('add', '-A'); g('commit', '-q', '-m', 'base'); g('update-ref', 'refs/remotes/origin/main', 'HEAD');
    g('switch', '-q', '-c', 'feature'); put(d, F + 'new.png', 'two'); g('add', '-A'); g('commit', '-q', '-m', 'add');
    const run = (env: Record<string, string> = {}, extra: string[] = []) => spawnSync(process.execPath, [join(root, 'scripts', 'checks', 'approved-screenshots.mjs'), ...extra], { cwd: d, encoding: 'utf8', env: { ...process.env, RESTYLE: '', ...env } });
    expect(run().status).toBe(0);
    put(d, F + 'old.png', 'changed'); g('add', '-A'); g('commit', '-q', '-m', 'restyle');
    const bad = run(); expect(bad.status).toBe(1); expect(bad.stderr).toMatch(/Changed approved screenshot docs\/reports\/screenshots\/old\.png/);
    expect(run({ RESTYLE: '1' }).status).toBe(0);
    expect(run({}, ['--base', 'origin/nope']).status).toBe(1);
  });
});

type Records = { checkDecisionRegister: (c: string, m: string, s: string) => string[]; checkApprovals: (d: string, r: string) => string[]; checkRecords: (r: string) => string[] };
describe('check 5: records', () => {
  const charter = (ids: string[]) => ids.map((i) => `| ${i} | text | Owner |`).join('\n');
  const ok = 'decisions D-001 to D-003';
  it('passes a complete register and fails a gap, a repeat, or a range that does not match', async () => {
    const m = await load<Records>('records.mjs');
    expect(m.checkDecisionRegister(charter(['D-001', 'D-002', 'D-003']), ok, ok)).toEqual([]);
    expect(m.checkDecisionRegister(charter(['D-001', 'D-003']), 'D-001 to D-003', 'D-001 to D-003').join()).toMatch(/D-002 is missing/);
    expect(m.checkDecisionRegister(charter(['D-001', 'D-002', 'D-002', 'D-003']), ok, ok).join()).toMatch(/D-002 appears twice/);
    expect(m.checkDecisionRegister(charter(['D-001', 'D-002', 'D-003']), 'D-001 to D-002', ok).join()).toMatch(/CLAUDE\.md says the register runs to D-002, but docs\/charter\.md has D-003/);
    expect(m.checkDecisionRegister(charter(['D-001', 'D-002', 'D-003']), ok, 'no range here').join()).toMatch(/current-state\.md does not name the register range/);
    expect(m.checkDecisionRegister('no rows', ok, ok).join()).toMatch(/No "\| D-nnn \|" rows/);
  });
  const dv = (row: string, head = '## Section\n\nIntro text.\n') => `${head}\n| ID | Screen |\n|---|---|\n${row}\n`;
  it('an approved design row needs a date or a decision id in the row or its section; proposed rows are not judged', async () => {
    const m = await load<Records>('records.mjs'); const req = '| R-001 | x | D-001 | - | Not started |';
    expect(m.checkApprovals(dv('| DV-001 | S-04 | owner-approved |'), req).join()).toMatch(/DV-001 says "approved" but names no date/);
    expect(m.checkApprovals(dv('| DV-001 | S-04 | owner-approved 10 Dec 2026 |'), req)).toEqual([]);
    expect(m.checkApprovals(dv('| DV-001 | S-04 | Approved by D-024 |'), req)).toEqual([]);
    expect(m.checkApprovals(dv('| DV-001 | S-04 | approved by the owner |', '## Owner-approved deviations\n\nApproved by the owner on 9 Dec 2026.\n'), req)).toEqual([]);
    expect(m.checkApprovals(dv('| DV-001 | S-04 | PROPOSED, not approved |'), req)).toEqual([]);
    expect(m.checkApprovals(dv('| DV-001 | S-04 | unapproved change |'), req)).toEqual([]);
    expect(m.checkApprovals(dv('| DV-001 | S-04 | approved earlier; this wording is PROPOSED |'), req)).toEqual([]);
    expect(m.checkApprovals(dv('| DV-001 | S-04 | plain |'), req)).toEqual([]);
  });
  it('X-16: a heading that still says awaiting while every row under it is approved fails; a mixed or proposed section does not', async () => {
    const m = await load<Records>('records.mjs'); const req = '| R-001 | x | D-001 | - | Not started |';
    const head = '## Step X (proposed 1 Dec 2026, awaiting the owner)\n\nIntro.\n';
    expect(m.checkApprovals(dv('| DV-001 | S | APPROVED by the owner, 2 Dec 2026 |', head), req).join()).toMatch(/still says awaiting, but every row under it says approved/);
    expect(m.checkApprovals(dv('| DV-001 | S | APPROVED by the owner, 2 Dec 2026 |\n| DV-002 | S | PROPOSED |', head), req)).toEqual([]);
    expect(m.checkApprovals(dv('| DV-001 | S | PROPOSED |', head), req)).toEqual([]);
    expect(m.checkApprovals(dv('| DV-001 | S | APPROVED by the owner, 2 Dec 2026 |', '## Step X (approved 2 Dec 2026)\n\nIntro.\n'), req)).toEqual([]);
  });
  it('a requirement without an authority fails', async () => {
    const m = await load<Records>('records.mjs');
    expect(m.checkApprovals(dv('| DV-001 | x | y |'), '| R-007 | x |  | - | Not started |').join()).toMatch(/R-007 has no authority/);
    expect(m.checkApprovals(dv('| DV-001 | x | y |'), '| R-008 | x | - | - | Not started |').join()).toMatch(/R-008 has no authority/);
  });
  it('the real records pass', async () => { const m = await load<Records>('records.mjs'); expect(m.checkRecords(root)).toEqual([]); });
});

describe('check 2: which runs the baseline applies to', () => {
  it('the browser suite (a smaller run with the same global setup) is not judged against the main suite baseline', async () => {
    const { isFullRun } = await import('./run-guards.js');
    const mk = (include: string[]) => ({ vitest: { config: { run: true, watch: false, include, _cliFilters: [] } } }) as never;
    expect(isFullRun(mk(['packages/*/test/**/*.test.{ts,tsx}']))).toBe(true);
    expect(isFullRun(mk(['packages/ui/browser/**/*.test.ts']))).toBe(false);
  });
});
