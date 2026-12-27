// D-044 (owner, 24 Dec 2026): scripts/checks/owner-yes.mjs marks every pull request that touches a file for which the owner's typed yes is always needed.
// The list is scripts/checks/owner-yes.json. In CI the version on main decides, so a pull request cannot take itself off the list.
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const script = join(root, 'scripts', 'checks', 'owner-yes.mjs');
type Change = { status: string; path: string };
type Reason = { why: string; files: string[] };
type Group = { why: string; paths: string[]; when?: string; except?: string[]; whyNot?: string };
const load = async () => (await import(pathToFileURL(script).href)) as { ownerYes: (c: Change[], groups: Group[], writeSites: string[]) => Reason[]; readList: (r: string) => { groups: Group[]; writeSites: string[] } };
const real = async (...changes: Change[]) => { const m = await load(); const l = m.readList(root); return m.ownerYes(changes, l.groups, l.writeSites); };
const M = (path: string): Change => ({ status: 'M', path });
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe("owner-yes: which pull requests always need the owner's typed yes", () => {
  it('the code that writes, restores, exports or deletes server files, and the code that decides what an approval writes', async () => {
    for (const p of ['packages/core/src/edit.ts', 'packages/core/src/new-file.ts', 'packages/service/src/batch/rollback.ts', 'packages/service/src/setup/look.ts', 'packages/service/src/api/export.ts', 'packages/service/src/api/xml-strict.ts', 'packages/service/src/api/a-new-file.ts', '.gitattributes']) {
      const r = await real(M(p)); expect(r.length, p).toBe(1); expect(r[0]?.files).toEqual([p]); expect(r[0]?.why, p).toMatch(/server files/i);
    }
  });
  it('of the code behind the screens, only the files named one by one are left to the review (owner, 27 Dec 2026)', async () => {
    const m = await load(); const { groups, writeSites } = m.readList(root); const free = groups.flatMap((g) => g.except ?? []);
    expect(free).toEqual(['packages/service/src/api/static.ts', 'packages/service/src/index.ts']); // one more needs the owner's yes, like every change of the list
    for (const p of free) {
      expect(await real(M(p)), p).toEqual([]); expect(writeSites, p).not.toContain(p); expect(existsSync(join(root, p)), p).toBe(true);
      expect((await real(M(p), M('packages/service/src/api/places.ts')))[0]?.files, p).toEqual(['packages/service/src/api/places.ts']); // it takes nothing else with it
      expect((await real({ status: 'R', path: p.replace(/\w+\.ts$/, 'moved.ts') }, { status: 'D', path: p })).length, p).toBe(1); // under a new name it counts again
    }
    // what decides what is written, or says whether files are safe, stays on the list
    for (const p of ['places', 'proposals', 'service', 'store', 'workspace', 'checks', 'xml-strict', 'mods', 'errors', 'export']) expect((await real(M(`packages/service/src/api/${p}.ts`))).length, p).toBe(1);
    for (const p of ['launch.ts', 'batch/summary.ts', 'setup/look.ts', 'facts/scan.ts']) expect((await real(M(`packages/service/src/${p}`))).length, p).toBe(1);
  });
  it('a free file that starts to write files counts again; a whole folder, or the same name in other capitals, is never free', async () => {
    expect((await real({ status: 'A', path: 'packages/service/src/Index.ts' })).length).toBe(1);
    const m = await load(); const p = 'packages/service/src/api/static.ts';
    expect(m.ownerYes([M(p)], m.readList(root).groups, [p])[0]?.files).toEqual([p]);
    expect(m.ownerYes([M('a/b.ts')], [{ why: 'x', paths: ['a/'], except: ['a/'] }], []).length).toBe(1);
  });
  it('every file on the approved list of places that write files, also one that was added to that list later', async () => {
    const sites = Object.keys(JSON.parse(readFileSync(join(root, 'scripts/checks/approved-write-sites.json'), 'utf8'))).filter((k) => k !== 'note');
    expect(sites.length).toBeGreaterThan(5);
    for (const p of sites) expect((await real(M(p))).length, p).toBeGreaterThan(0);
    const m = await load(); expect(m.ownerYes([M('packages/ui/src/new-writer.ts')], m.readList(root).groups, ['packages/ui/src/new-writer.ts'])[0]?.files).toEqual(['packages/ui/src/new-writer.ts']);
  });
  it('the charter and every rule file, and build-block-rule.md names the same ones', async () => {
    const rules = ['CLAUDE.md', 'AGENTS.md', 'docs/records/review-guide.md', 'docs/records/codex-review.md', 'docs/records/review-routine.md', 'docs/records/builder-standing-rules.md', 'docs/records/build-block-rule.md', 'docs/charter.md'];
    for (const p of rules) { const r = await real(M(p)); expect(r.length, p).toBe(1); expect(r[0]?.why).toMatch(/rule/i); }
    const page = readFileSync(join(root, 'docs/records/build-block-rule.md'), 'utf8');
    for (const p of rules.slice(0, 6)) expect(page).toContain(`\`${p.replace('docs/records/', '')}\``);
  });
  it('what decides whether work passes: checks, workflows, hooks, settings, and a test file that is removed or renamed', async () => {
    for (const p of ['scripts/checks/owner-yes.json', 'scripts/guard.mjs', '.github/workflows/ci.yml', '.claude/settings.json', 'vitest.config.ts', 'docs/records/test-baseline.json', 'packages/service/test/run-guards.ts', 'packages/service/test/global-setup.ts']) expect((await real(M(p))).length, p).toBe(1);
    expect((await real({ status: 'D', path: 'packages/ui/test/economy.test.tsx' }))[0]?.why).toMatch(/test/i);
    expect(await real(M('packages/ui/test/economy.test.tsx'))).toEqual([]);
    expect(await real({ status: 'A', path: 'packages/ui/browser/new.browser.test.ts' })).toEqual([]);
  });
  it('a dependency, and an approved picture that is changed or removed (a new picture is fine)', async () => {
    for (const p of ['package.json', 'package-lock.json', 'packages/ui/package.json']) expect((await real(M(p)))[0]?.why, p).toMatch(/dependenc/i);
    for (const p of ['docs/reports/screenshots/s03-1-overview.png', 'docs/design/traders-blend-v2/2-traders-main.png', 'docs/design/v0.9-draft/proposals-mockup.png', 'docs/design/v0.8/Mods.dc.html', 'docs/design/a-later-folder/x.png', 'docs/design/design-register.md']) {
      expect((await real(M(p)))[0]?.why, p).toMatch(/approved picture/i); expect((await real({ status: 'D', path: p })).length, p).toBe(1);
      expect(await real({ status: 'A', path: p.replace(/[^/]+$/, 'new.png') })).toEqual([]);
    }
  });
  it('what the owner agreed as the starting point and for tiers and prices, and the saved results that tests compare with', async () => {
    for (const p of ['docs/brief.md', 'docs/records/baseline-record.md', 'docs/research/tiers-and-classification.md', 'packages/service/test/golden/scan-synthetic-mods.json', 'packages/service/test/__snapshots__/c2-pinned-results.test.ts.snap']) expect((await real(M(p))).length, p).toBe(1);
    expect(await real({ status: 'A', path: 'packages/service/test/golden/new.json' })).toEqual([]);
  });
  it('ordinary work is not marked: a screen, its tests, a record', async () => {
    expect(await real(M('packages/ui/src/economy/EconomyScreen.tsx'), { status: 'A', path: 'packages/ui/test/x.test.tsx' }, M('docs/records/findings-log.md'), M('docs/records/current-state.md'))).toEqual([]);
  });
  it('a name that only starts like a listed file does not count, and capitals do not hide one', async () => {
    expect(await real(M('packages/core-notes/readme.md'), M('CLAUDE.md.bak'), M('docs/package.json.md'))).toEqual([]);
    expect((await real(M('packages/Core/src/edit.ts'))).length).toBe(1);
  });
  it('every path on the list exists, so a moved file cannot drop off it unseen', async () => {
    const m = await load(); const { groups } = m.readList(root); expect(groups.length).toBeGreaterThan(4);
    for (const g of groups) { expect(g.why.length).toBeGreaterThan(20); for (const p of g.paths) { expect(existsSync(join(root, p)), p).toBe(true); expect(p.includes('\\'), p).toBe(false); } }
  });
  it('the command says yes or no, gives the reasons, and tells GitHub', () => {
    const d = mkdtempSync(join(tmpdir(), 'oy-')); dirs.push(d);
    const run = (input: string, more: Record<string, string> = {}) => { const out = join(d, `o${readdirSync(d).length}`); writeFileSync(out, ''); const r = spawnSync(process.execPath, [script, '--stdin'], { cwd: root, input, encoding: 'utf8', env: { ...process.env, CHANGED_FILES: '', TARGET: '', ...more, GITHUB_OUTPUT: out } }); return { code: r.status, out: r.stdout, gh: readFileSync(out, 'utf8') }; };
    const no = run('modified\tpackages/ui/src/App.tsx\t\n'); expect(no.code).toBe(0); expect(no.gh).toContain('needed=false'); expect(no.out).toMatch(/^No file in this pull request is on the list/);
    const yes = run('modified\tpackages/core/src/edit.ts\t\nrenamed\tpackages/ui/test/b.test.tsx\tpackages/ui/test/a.test.tsx\n');
    expect(yes.code).toBe(0); expect(yes.gh).toContain('needed=true'); expect(yes.out).toContain('packages/core/src/edit.ts'); expect(yes.out).toContain('packages/ui/test/a.test.tsx');
    const moved = run('renamed\tpackages/service/src/other.ts\tpackages/service/src/batch/batch.ts\n'); expect(moved.gh).toContain('needed=true'); // moved away from a listed place
    expect(run('modified\tpackages/ui/src/App.tsx\t\n', { CHANGED_FILES: '4000' }).gh).toContain('needed=true'); // GitHub gave only part of the list
    expect(run('modified\tpackages/ui/src/App.tsx\t\n', { TARGET: 'main' }).gh).toContain('needed=false');
    expect(run('modified\tpackages/ui/src/App.tsx\t\n', { TARGET: 'claude/other' }).gh).toContain('needed=true'); // stacked on another pull request
    const empty = run(''); expect(empty.code).toBe(1); expect(empty.gh).not.toContain('needed=false'); // no list of files: never a "no"
  });
  it("CI judges with main's version of the list and runs the mark unless the answer is a clear no", () => {
    const y = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8').replace(/\r\n/g, '\n'); // a Windows checkout has \r\n line endings
    expect(y).toContain("name: Owner's yes needed"); expect(y).toMatch(/ref: main\n\s+path: \.base/); expect(y).toContain('TARGET: ${{ github.event.pull_request.base.ref }}'); expect(y).toContain("if: ${{ !cancelled() && github.event.pull_request.draft == false && needs.changes.outputs.owner_yes != 'false' }}"); // also when the answer is missing
  });
});
