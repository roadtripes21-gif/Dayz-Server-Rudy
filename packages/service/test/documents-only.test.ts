// Owner, 27 Dec 2026: a pull request that changes only documents makes a short run on GitHub. These tests hold on to the other half of that: anything else runs everything,
// the checks that main requires always report, and the short run is a real one for whatever reads documents.
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCUMENT_TESTS, documentsOnly, isDocument, judgeTested } from '../../../scripts/checks/documents-only.mjs';
import { testSourceFiles } from '../../../scripts/checks/test-baseline.mjs';
import { isolatedGitEnv } from './helpers';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const clean = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VITEST|NODE_OPTIONS|GITHUB_|STUDIO_|TESTED|HEAD_SHA|TARGET)/i.test(k)));
const SHA = 'a'.repeat(40);
/** One file as `git diff-tree --raw -z` prints it. */
const row = (path: string, status = 'M', from = status === 'A' ? '000000' : '100644', to = status === 'D' ? '000000' : '100644') => `:${from} ${to} ${SHA} ${SHA} ${status}\0${path}\0`;

describe('what counts as a document', () => {
  it.each(['docs/charter.md', 'docs/records/build-block-rule.md', 'docs/archive/records/plan.md', 'README.md', 'CLAUDE.md', 'AGENTS.md'])('yes: %s', (p) => { expect(isDocument(p)).toBe(true); });
  it.each(['docs/records/test-baseline.json', 'docs/design/a.png', 'docs/design/v0.8/Mods.dc.html', 'docs/a.md.mjs', 'docs/a.ts', 'docs/.md/x.ts', 'docs', 'docs/', 'docs/a\\b.md', 'scripts/checks/owner-yes.json', 'scripts/readme.md',
    'packages/core/test/golden/inputs/README.md', 'packages/ui/src/help.md', '.claude/skills/verify/SKILL.md', '.github/pull_request_template.md', 'package.json', '.gitattributes', 'docs-old/a.md', 'x/docs/a.md', 'notes.md', 'claude.md', 'Docs/a.md', ''])('no: %s', (p) => { expect(isDocument(p)).toBe(false); });
});

describe('which pull requests make the short run', () => {
  it('only documents: changed, new or removed', () => {
    expect(documentsOnly(row('docs/charter.md') + row('docs/new.md', 'A') + row('docs/old.md', 'D'))).toEqual({ yes: true, why: 'only documents are changed (3)' });
  });
  it('one other file is enough for everything, wherever it stands in the list', () => {
    for (const other of ['packages/service/src/batch/batch.ts', '.github/workflows/ci.yml', 'docs/records/test-baseline.json', 'package-lock.json']) for (const status of ['M', 'A', 'D']) for (const raw of [row(other, status) + row('docs/a.md'), row('docs/a.md') + row(other, status)]) {
      const r = documentsOnly(raw); expect(r.yes, other).toBe(false); expect(r.why).toContain(other);
    }
  });
  it('a link or a program that is named like a page is not one', () => {
    for (const [from, to] of [['100644', '120000'], ['120000', '100644'], ['000000', '100755'], ['100644', '160000']] as const) expect(documentsOnly(row('docs/a.md', from === '000000' ? 'A' : 'M', from, to)).yes, `${from} ${to}`).toBe(false);
  });
  it('an answer that is not laid out as Git does, half an answer or none: everything runs', () => {
    const one = row('docs/a.md');
    for (const raw of ['', '\0', 'docs/a.md\n', one.slice(0, -1), one.slice(0, -10), one + row('docs/b.md').slice(0, -11), row('docs/a.md', 'T'), row('docs/a.md', 'R100'), row('docs/a.md', 'U'), row(''), `modified\tdocs/a.md\t\n`, one.replace(':', '::')]) expect(documentsOnly(raw).yes, JSON.stringify(raw)).toBe(false);
  });
});

describe('it judges the commit under test, and no other (Codex X-4)', () => {
  const dirs: string[] = [];
  afterEach(async () => { for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
  /** A branch "base", and pull requests out of it merged on trial, as GitHub does. */
  function repo() {
    const dir = mkdtempSync(join(tmpdir(), 'tested-')); dirs.push(dir);
    const env = isolatedGitEnv();
    const git = (...args: string[]) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.autocrlf=false', ...args], { cwd: dir, encoding: 'utf8', env }); expect(r.status, `git ${args.join(' ')}: ${r.stderr}`).toBe(0); return r.stdout.trim(); };
    const put = (path: string, text = path) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };
    const commit = () => { git('add', '-A'); git('commit', '-qm', 'x', '--allow-empty'); return git('rev-parse', 'HEAD'); };
    git('init', '-q', '-b', 'base'); put('docs/a.md'); put('app.ts', 'one\ntwo\nthree\n'); commit();
    /** A pull request with these files, then the trial merge; the base may have moved in the meantime. */
    const pull = (name: string, change: () => void, meanwhile?: () => void) => {
      git('checkout', '-q', '-b', name, 'base'); change(); const head = commit();
      git('checkout', '-q', 'base'); if (meanwhile) { meanwhile(); commit(); }
      git('checkout', '-q', '--detach', 'base'); git('merge', '-q', '--no-ff', '--no-edit', name); return { head, tested: git('rev-parse', 'HEAD') };
    };
    return { dir, git, put, commit, pull };
  }

  it('documents only, also when code went into the branch in the meantime', () => {
    const r = repo(); const p = r.pull('p', () => { r.put('docs/a.md', 'new'); r.put('docs/b c.md'); r.put('docs/ü.md'); }, () => r.put('app.ts', 'changed on the branch it goes into'));
    expect(judgeTested(r.dir, p.tested, p.head)).toEqual({ yes: true, why: 'only documents are changed (3)' });
  });
  it('one file of code, also one that was moved into docs or taken back in a later version: everything runs', () => {
    const r = repo(); const moved = r.pull('moved', () => { r.git('mv', 'app.ts', 'docs/app.md'); });
    expect(judgeTested(r.dir, moved.tested, moved.head)).toEqual({ yes: false, why: 'not a document: app.ts' });
    // Codex's case: the version under test changes code; the version after it changes one document instead. An old run that is started again still has the first one
    const first = r.pull('first', () => r.put('app.ts', 'other')); r.git('checkout', '-q', 'first'); r.put('app.ts', 'one\ntwo\nthree\n'); r.put('docs/a.md', 'new'); const later = r.commit();
    r.git('checkout', '-q', '--detach', first.tested); expect(judgeTested(r.dir, first.tested, first.head)).toEqual({ yes: false, why: 'not a document: app.ts' });
    expect(judgeTested(r.dir, first.tested, later)).toMatchObject({ yes: false, why: expect.stringContaining('not the pull request merged') });
  });
  it('another commit than the one under test, one that is no trial merge, or none: everything runs', () => {
    const r = repo(); const p = r.pull('p', () => r.put('docs/a.md', 'new')); const q = r.pull('q', () => r.put('docs/a.md', 'newer'));
    expect(judgeTested(r.dir, q.tested, q.head).yes).toBe(true);
    for (const [tested, head] of [[p.tested, p.head], [q.tested, p.head], [p.tested, q.head], [q.tested, undefined], [undefined, q.head], ['', ''], ['HEAD', q.head], [q.tested.slice(0, 12), q.head]] as const) expect(judgeTested(r.dir, tested, head).yes, `${tested} ${head}`).toBe(false);
    r.git('checkout', '-q', q.head); expect(judgeTested(r.dir, q.head, q.head).yes).toBe(false); // the last commit by itself, not merged
    r.git('checkout', '-q', '--detach', p.head); r.git('merge', '-q', '--no-ff', '--no-edit', 'base'); const turned = r.git('rev-parse', 'HEAD'); expect(judgeTested(r.dir, turned, p.head).yes).toBe(false); // merged the other way round
    const other = r.pull('other', () => r.put('docs/d.md')); r.git('checkout', '-q', '--detach', 'base'); r.git('merge', '-q', '--no-ff', '--no-edit', q.head, other.head); expect(judgeTested(r.dir, r.git('rev-parse', 'HEAD'), q.head).yes).toBe(false); // three at once
    r.git('checkout', '-q', q.tested); writeFileSync(join(r.dir, '.gitmodules'), '[submodule "m"]\n\tpath = m\n\turl = ./m\n\tignore = all\n'); r.git('add', '.gitmodules'); r.git('update-index', '--add', '--cacheinfo', `160000,${SHA},m`); r.git('commit', '-qm', 'm'); r.git('branch', '-f', 'base', 'HEAD'); r.git('checkout', '-q', 'base');
    const sub = r.pull('sub', () => { r.put('docs/a.md', 'newest'); r.git('update-index', '--cacheinfo', `160000,${'b'.repeat(40)},m`); }); expect(judgeTested(r.dir, sub.tested, sub.head)).toMatchObject({ yes: false, why: expect.stringMatching(/not a document: m$/) }); // hidden by Git's own settings otherwise
    const empty = mkdtempSync(join(tmpdir(), 'tested-')); dirs.push(empty); expect(judgeTested(empty, q.tested, q.head).yes).toBe(false);
  });
  it('a copy with only the last commit, or with one before it as GitHub makes it here', () => {
    const r = repo(); const p = r.pull('p', () => r.put('docs/a.md', 'new'), () => r.put('app.ts', 'x')); r.git('branch', 'trial'); r.put('docs/c.md');
    const copy = (depth: number) => { const d = mkdtempSync(join(tmpdir(), 'tested-')); dirs.push(d); r.git('clone', '-q', '--depth', String(depth), '--branch', 'trial', new URL(`file://${r.dir.replace(/\\/g, '/').replace(/^(?!\/)/, '/')}`).href, d); return d; };
    expect(judgeTested(copy(1), p.tested, p.head).yes).toBe(false); expect(judgeTested(copy(2), p.tested, p.head).yes).toBe(true);
  });
  it("the approved pictures and the owner's yes are judged from that commit too, not from GitHub's list of the moment (F-624)", () => {
    const r = repo(); const shots = 'docs/reports/screenshots/'; r.put(`${shots}a.png`); r.put(`${shots}ü.png`); r.put('packages/ui/src/a.ts'); r.put('packages/core/src/a.ts'); r.commit();
    const ask = (script: string, env: Record<string, string> = {}, cwd = r.dir) => { const out = join(r.dir, '.git', 'said'); writeFileSync(out, ''); const c = spawnSync(process.execPath, [join(root, 'scripts/checks', script), '--base', 'HEAD^1'], { cwd, encoding: 'utf8', env: { ...clean(), RESTYLE: '', TARGET: 'main', GITHUB_OUTPUT: out, ...env } }); return { code: c.status, out: c.stdout + c.stderr, said: readFileSync(out, 'utf8') }; };
    const pictures = (env?: Record<string, string>) => ask('approved-screenshots.mjs', env), yes = (env?: Record<string, string>) => ask('owner-yes.mjs', env);
    // what went into the branch in the meantime is not this pull request's
    r.pull('screen', () => { r.put('packages/ui/src/a.ts', 'new'); r.put(`${shots}new.png`); }, () => { r.put('packages/core/src/a.ts', 'changed on the branch it goes into'); r.put(`${shots}a.png`, 'changed there'); });
    expect(pictures()).toMatchObject({ code: 0 }); expect(yes()).toMatchObject({ code: 0, said: 'needed=false\n' }); expect(yes({ TARGET: 'milestone-2' }).said).toBe('needed=true\n');
    // an old run that is started again still has its own version, whatever the pull request looks like by then
    const first = r.pull('first', () => { r.put(`${shots}ü.png`, 'other'); r.git('mv', 'packages/core/src/a.ts', 'packages/ui/src/b.ts'); }); r.git('checkout', '-q', 'first'); r.git('reset', '-q', '--hard', 'base'); r.put('packages/ui/src/a.ts', 'later'); r.commit(); r.git('checkout', '-q', '--detach', first.tested);
    expect(pictures().code).toBe(1); expect(pictures().out).toContain(`Changed approved screenshot ${shots}ü.png`); expect(pictures({ RESTYLE: 'true' }).code).toBe(0);
    expect(yes().said).toBe('needed=true\n'); expect(yes().out).toContain('packages/core/src/a.ts'); // also when it was moved away from there
    r.git('branch', 'moved-out'); r.pull('in', () => r.git('mv', 'packages/ui/src/a.ts', 'packages/core/src/c.ts')); expect(yes().out).toContain('packages/core/src/c.ts'); r.git('checkout', '-q', '--detach', 'moved-out'); // and moved into it
    // with as much history as GitHub makes here; with less there is no answer, and never a "no"
    r.git('branch', 'trial'); const copy = (depth: number) => { const d = mkdtempSync(join(tmpdir(), 'tested-')); dirs.push(d); r.git('clone', '-q', '--depth', String(depth), '--branch', 'trial', new URL(`file://${r.dir.replace(/\\/g, '/').replace(/^(?!\/)/, '/')}`).href, d); return d; };
    for (const [depth, code] of [[2, 'needed=true\n'], [1, '']] as const) { const d = copy(depth); expect(ask('approved-screenshots.mjs', {}, d).code).toBe(1); expect(ask('owner-yes.mjs', {}, d)).toMatchObject({ code: depth === 2 ? 0 : 1, said: code }); }
  });
  it('the command says which run it is, and gives the short checks another name on any branch but main', () => {
    const r = repo(); const p = r.pull('p', () => r.put('docs/a.md', 'new')); let n = 0;
    const run = (env: Record<string, string>) => { const out = join(r.dir, '.git', `out${n++}`); writeFileSync(out, ''); const c = spawnSync(process.execPath, [join(root, 'scripts/checks/documents-only.mjs')], { cwd: r.dir, encoding: 'utf8', env: { ...clean(), GITHUB_OUTPUT: out, ...env } }); expect(c.status, c.stderr).toBe(0); return c.stdout + readFileSync(out, 'utf8'); };
    const it = { TESTED: p.tested, HEAD_SHA: p.head };
    expect(run({ ...it, TARGET: 'main' })).toMatch(/^SHORT RUN: .*\ndocuments_only=true\nsuffix=\n$/);
    for (const TARGET of ['milestone-2', 'Main', '']) expect(run({ ...it, TARGET })).toMatch(/documents_only=true\nsuffix= - documents only\n$/);
    // a branch with the older ci.yml still pipes GitHub's list in: it gets the full run, and its sender does not fail
    if (process.platform !== 'win32') { // that step runs on Linux only
      const old = spawnSync('bash', ['-c', `set -euo pipefail; (sleep 0.5; for i in $(seq 1 20000); do printf 'modified\\tdocs/a.md\\t\\n'; done) | "$NODE" "$SCRIPT" --stdin`], { cwd: r.dir, encoding: 'utf8', env: { ...clean(), CHANGED_FILES: '1', TARGET: 'main', NODE: process.execPath, SCRIPT: join(root, 'scripts/checks/documents-only.mjs') } });
      expect(old.status, old.stderr).toBe(0); expect(old.stdout).toMatch(/^FULL RUN: /);
    }
    for (const wrong of [{}, { ...it, HEAD_SHA: p.tested }, { ...it, TESTED: p.head }] as Record<string, string>[]) expect(run({ ...wrong, TARGET: 'main' })).toMatch(/^FULL RUN: .*\ndocuments_only=false\nsuffix=\n$/);
  });
});

describe('the tests that read documents', () => {
  /** A line that reads one of the project's own pages. A list (.json) is not a page: a pull request that changes one runs everything. */
  // README.md counts only next to `root`: many tests make one in a throwaway folder
  const PAGE = /(\broot\b|new URL\().*(['"`/]docs['"`/]|\b(CLAUDE|AGENTS|README)\.md)|(\brepo\b.*|(read|exists|stat|open)\w*\()['"`](docs['"`/]|(CLAUDE|AGENTS)\.md)/;
  const reads = (source: string) => source.split('\n').some((l) => (PAGE.test(l) && !/\.json['"`]/.test(l)) || /checkRecords\(root/.test(l));
  it('the usual ways of reading one are known', () => {
    for (const l of ["readFileSync(join(root, 'docs', 'records', 'x.md'))", "read(join(repo, 'docs', 'x.md'))", "readFileSync(new URL('../../../docs/charter.md', import.meta.url))", "readFileSync('docs/charter.md', 'utf8')", 'existsSync(`${root}/CLAUDE.md`)', 'm.checkRecords(root)']) expect(reads(l), l).toBe(true);
    for (const l of ["json('docs/records/test-baseline.json')", "'git add docs/x.md'", "join(root, 'docs/records/test-baseline.json')"]) expect(reads(l), l).toBe(false);
  });
  it('every test that reads one is in the short run, and every one in the short run is there', () => {
    const found = testSourceFiles(root).filter(([f, source]) => f !== 'packages/service/test/documents-only.test.ts' && reads(source)).map(([f]) => f);
    expect(found.length).toBeGreaterThan(2); for (const f of found) expect(DOCUMENT_TESTS, `${f} reads a document: add it to DOCUMENT_TESTS in scripts/checks/documents-only.mjs`).toContain(f);
    for (const f of DOCUMENT_TESTS) expect(existsSync(join(root, f)), f).toBe(true);
  });
});

describe('what GitHub is told', () => {
  const dirs: string[] = [];
  afterEach(async () => { for (const d of dirs.splice(0)) { try { rmSync(join(d, 'node_modules'), { force: true }); } catch { /* unlinked first, so that the real node_modules can never be walked */ } await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } });
  const temp = () => { const d = mkdtempSync(join(tmpdir(), 'documents-')); dirs.push(d); return d; };

  it('the workflow asks the script on main, and no required check can be left out for it', () => {
    const lines = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8').split(/\r?\n/).filter((l) => l.trim() && !/^\s*#/.test(l));
    const jobs = new Map(lines.slice(lines.indexOf('jobs:') + 1).join('\n').split(/\n(?=  [\w-]+:$)/m).map((j) => [/^\s*([\w-]+):/.exec(j)![1]!, j]));
    // compared whole: one slip here would leave the tests out of every pull request while its checks are green
    const changes = jobs.get('changes')!;
    expect(changes.split('\n').filter((l) => /documents|suffix/i.test(l) && /^ {6}\w/.test(l))).toEqual(['      documents_only: ${{ steps.documents.outputs.documents_only }}', '      suffix: ${{ steps.documents.outputs.suffix }}']);
    const steps = changes.split(/\n(?=      - )/).filter((s) => /documents|suffix/i.test(s) && s.startsWith('      - '));
    expect(steps).toEqual([[
      '      - name: Only documents', '        id: documents', '        if: ${{ !cancelled() }}', '        env:', '          TESTED: ${{ github.sha }}', '          HEAD_SHA: ${{ github.event.pull_request.head.sha }}',
      '          TARGET: ${{ github.event.pull_request.base.ref }}', '        run: |', '          set -euo pipefail',
      '          if [ ! -f .base/scripts/checks/documents-only.mjs ]; then echo "FULL RUN: main cannot tell yet."; exit 0; fi',
      '          node .base/scripts/checks/documents-only.mjs < /dev/null',
    ].join('\n')]);
    expect(changes).toMatch(/ref: main\n\s+path: \.base/);
    // the commit under test, with what it was merged from; every job tests that same commit, so none may ask for another one
    const copies = [...jobs].flatMap(([name, job]) => job.split(/\n(?=      - )/).filter((x) => x.includes('actions/checkout@') && !x.includes('repository:')).map((x) => [name, x.split('\n').slice(1).map((l) => l.trim().replace(/ #.*/, '')).join(' ')]));
    expect(copies).toEqual([['changes', 'with: fetch-depth: 2 persist-credentials: false'], ['changes', 'if: ${{ !cancelled() }} uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 with: ref: main path: .base persist-credentials: false'],
      ['test', 'with: fetch-depth: 2 persist-credentials: false'], ['browser', 'with: persist-credentials: false'], ['secret-scan', 'with: fetch-depth: 0 persist-credentials: false']]);
    // the approved pictures and the owner's yes: from that commit too, and nothing here waits for an answer of GitHub (F-624)
    const all = changes.split(/\n(?=      - )/).slice(1); const step = (name: string) => all.find((s) => s.startsWith(`      - name: ${name}\n`));
    expect(all).toHaveLength(6); expect(changes).not.toMatch(/gh api|github\.token|permissions/);
    expect(step('The files here are the version under test')).toBe(['      - name: The files here are the version under test', '        env:', '          TESTED: ${{ github.sha }}', '          HEAD_SHA: ${{ github.event.pull_request.head.sha }}', '        run: |', `          echo "Tested: $TESTED, made from the pull request's $HEAD_SHA. Here: $(git rev-parse HEAD HEAD^2 | xargs)"`, '          [ "$(git rev-parse HEAD)" = "$TESTED" ]', '          [ "$(git rev-parse HEAD^2)" = "$HEAD_SHA" ]'].join('\n'));
    expect(step('Approved screenshots unchanged')).toBe(['      - name: Approved screenshots unchanged', '        env:', "          RESTYLE: ${{ contains(github.event.pull_request.labels.*.name, 'restyle') }}", '        run: node scripts/checks/approved-screenshots.mjs --base HEAD^1'].join('\n'));
    expect(step("Does it need the owner's yes")?.split('\n').at(-1)).toBe('          node .base/scripts/checks/owner-yes.mjs --base HEAD^1');
    // GitHub counts a skipped required check as passed: no job may start or not start because of this answer
    for (const [name, job] of jobs) for (const l of job.split('\n').filter((x) => /^ {4}if:/.test(x))) expect(l, name).not.toMatch(/documents|suffix/i);
    for (const name of ['test', 'browser']) expect(jobs.get(name), name).toContain('\n    env:\n      STUDIO_DOCUMENTS_ONLY: ${{ needs.changes.outputs.documents_only }}\n');
    expect(jobs.get('browser')).toContain('if: ${{ !cancelled() && github.event.pull_request.draft == false }}'); // without an answer it still runs, and then runs everything
    // when the job that decides fails, the tests are not left out (GitHub counts a skipped check as passed): the job starts, and its first step makes it red
    expect(jobs.get('test')).toContain('\n    if: ${{ !cancelled() && github.event.pull_request.draft == false }}\n');
    expect(jobs.get('test')!.split(/\n(?=      - )/)[1]).toBe(['      - name: Which systems to test has to be green', '        shell: bash', '        env:', '          CHANGES: ${{ needs.changes.result }}', '        run: |', '          echo "Which systems to test: $CHANGES"', '          [ "$CHANGES" = success ]'].join('\n'));
    expect(jobs.get('test')!.split('\n').filter((l) => /^ {8}(if|continue-on-error):/.test(l))).toEqual(["        if: ${{ needs.changes.outputs.documents_only != 'true' && !matrix.part }}"]); // the copy of the branch whose tests are counted (gone-tests.test.ts); the type check, the records check and the public-repo check are part of every run
    for (const l of jobs.get('browser')!.split('\n').filter((x) => /^ {8}if:/.test(x))) expect(l.trim()).toBe("if: env.STUDIO_DOCUMENTS_ONLY != 'true'");
    // main waits for the plain names, so every check of a short run into another branch has the ending: also the one that puts the Windows parts together
    for (const name of ['test', 'windows', 'browser']) expect(jobs.get(name), name).toMatch(/^ {4}name: .*\$\{\{ needs\.changes\.outputs\.suffix \}\}$/m);
    expect(jobs.get('windows')).toContain('\n    needs: [changes, test]\n'); // without "changes" the ending is always empty
    for (const name of ['owner-yes', 'secret-scan']) expect(jobs.get(name), name).not.toMatch(/documents|suffix/i);
  });

  /** A small project with the real scripts, in which every test that reads documents is there, and one other. */
  function scratch(change: (file: string) => string = () => '') {
    const dir = temp(); const put = (rel: string, text: string) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); };
    for (const f of ['vitest.config.ts', 'packages/service/test/global-setup.ts', 'packages/service/test/run-guards.ts', 'packages/service/test/gitcfg.ts', 'scripts/github-tests.mjs', 'scripts/test-faults.mjs', 'scripts/clickthrough.mjs', 'scripts/clickthrough-result.mjs',
      ...readdirSync(join(root, 'scripts', 'checks')).filter((n) => n.endsWith('.mjs')).map((n) => `scripts/checks/${n}`)]) { mkdirSync(dirname(join(dir, f)), { recursive: true }); copyFileSync(join(root, f), join(dir, f)); }
    put('package.json', '{"type":"module"}'); put('server-copy/mpmissions/types.xml', '<types/>'); put('docs/records/test-baseline.json', '{"testFiles":99,"tests":99,"allowedSkips":[]}');
    const one = (body: string) => `import { it } from 'vitest';\nit('one', () => {${body}});\n`;
    for (const f of DOCUMENT_TESTS) if (change(f) !== 'gone') put(f, one(change(f)));
    put('packages/service/test/another.test.ts', one("throw new Error('x')"));
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction');
    return (script: string, env: Record<string, string>) => { const r = spawnSync(process.execPath, [join(dir, script)], { cwd: dir, encoding: 'utf8', env: { ...clean(), CI: 'true', GITHUB_ACTIONS: 'true', STUDIO_SHOTS: join(dir, 'shots'), ...env }, timeout: 100000 }); return { code: r.status, out: `${r.stdout}\n${r.stderr}` }; };
  }
  const SHORT = { STUDIO_DOCUMENTS_ONLY: 'true', STUDIO_BEFORE: '../nothing' }; // no other branch is put beside a short run, and none is asked for (gone-tests.test.ts)
  const n = DOCUMENT_TESTS.length;

  it('the short run plays only the tests that read documents, and says that the others were not run', () => {
    const run = scratch(); const r = run('scripts/github-tests.mjs', SHORT);
    expect(r.code, r.out).toBe(0); expect(r.out).toContain(`THE TESTS THAT READ DOCUMENTS PASSED, the others were not run: ${n} passed, 0 failed, 0 skipped, in ${n} files.`); expect(r.out).not.toMatch(/ALL TESTS PASSED/);
    // the Windows parts of a short run do not divide these few: each runs them all, so that none can fall between them
    for (const STUDIO_TEST_PART of ['1/2', '2/2']) { const said = join(temp(), 'said'); const p = run('scripts/github-tests.mjs', { ...SHORT, STUDIO_TEST_PART, GITHUB_OUTPUT: said }); expect(readFileSync(said, 'utf8')).toBe(`part${STUDIO_TEST_PART[0]}=documents-only\n`); expect(p.code, p.out).toBe(0); expect(p.out).toContain(`the others were not run: ${n} passed, 0 failed, 0 skipped, in ${n} files.`); expect(p.out).not.toMatch(/PART/); }
    for (const env of [{}, { STUDIO_DOCUMENTS_ONLY: '' }, { STUDIO_DOCUMENTS_ONLY: 'false' }] as Record<string, string>[]) { const full = run('scripts/github-tests.mjs', env); expect(full.code, full.out).toBe(1); expect(full.out).toMatch(/another\.test\.ts/); }
  }, 240000);
  it('the short run is red when one of its tests fails or is not there', () => {
    const last = DOCUMENT_TESTS[n - 1]!;
    const red = scratch((f) => (f === last ? 'throw new TypeError()' : ''))('scripts/github-tests.mjs', SHORT); expect(red.code, red.out).toBe(1); expect(red.out).toContain(`FAIL ${last}`);
    const gone = scratch((f) => (f === last ? 'gone' : ''))('scripts/github-tests.mjs', SHORT); expect(gone.code, gone.out).toBe(1); expect(gone.out).toContain(`${last} did not run`);
  }, 240000);
  it('the browser tests say plainly that they were not run, on GitHub only', () => {
    const run = scratch(); const r = run('scripts/clickthrough.mjs', SHORT);
    expect(r.code, r.out).toBe(0); expect(r.out).toMatch(/^NOT RUN: /); expect(r.out).not.toMatch(/PASSED/);
    const pc = run('scripts/clickthrough.mjs', { ...SHORT, CI: '', GITHUB_ACTIONS: '' }); expect(pc.out).toMatch(/^Building the screens/); expect(pc.code).toBe(1); // there is no screen to build here
    const full = run('scripts/clickthrough.mjs', {}); expect(full.out).toMatch(/^Building the screens/); expect(full.code).toBe(1);
  }, 120000);
});
