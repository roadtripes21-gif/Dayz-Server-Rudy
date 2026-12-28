// Owner, 27 Dec 2026: a pull request that changes only documents makes a short run on GitHub. These tests hold on to the other half of that: anything else runs everything,
// the checks that main requires always report, and the short run is a real one for whatever reads documents.
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCUMENT_TESTS, documentsOnly, isDocument } from '../../../scripts/checks/documents-only.mjs';
import { testSourceFiles } from '../../../scripts/checks/test-baseline.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const row = (path: string, status = 'modified', was = '') => `${status}\t${path}\t${was}\n`;

describe('what counts as a document', () => {
  it.each(['docs/charter.md', 'docs/records/build-block-rule.md', 'docs/archive/records/plan.md', 'README.md', 'CLAUDE.md', 'AGENTS.md'])('yes: %s', (p) => { expect(isDocument(p)).toBe(true); });
  it.each(['docs/records/test-baseline.json', 'docs/design/a.png', 'docs/design/v0.8/Mods.dc.html', 'docs/a.md.mjs', 'docs/a.ts', 'docs/.md/x.ts', 'docs', 'docs/', 'docs/a\\b.md', 'scripts/checks/owner-yes.json', 'scripts/readme.md',
    'packages/core/test/golden/inputs/README.md', 'packages/ui/src/help.md', '.claude/skills/verify/SKILL.md', '.github/pull_request_template.md', 'package.json', '.gitattributes', 'docs-old/a.md', 'x/docs/a.md', 'notes.md', 'claude.md', 'Docs/a.md', ''])('no: %s', (p) => { expect(isDocument(p)).toBe(false); });
});

describe('which pull requests make the short run', () => {
  it('only documents: changed, new, removed or moved', () => {
    const text = row('docs/charter.md') + row('docs/new.md', 'added') + row('docs/old.md', 'removed') + row('docs/archive/b.md', 'renamed', 'docs/b.md');
    expect(documentsOnly(text, 4)).toEqual({ yes: true, why: 'only documents are changed (4)' });
  });
  it('one other file is enough for everything, wherever it stands in the list', () => {
    for (const other of ['packages/service/src/batch/batch.ts', '.github/workflows/ci.yml', 'docs/records/test-baseline.json', 'package-lock.json']) for (const text of [row(other) + row('docs/a.md'), row('docs/a.md') + row(other)]) {
      const r = documentsOnly(text, 2); expect(r.yes, other).toBe(false); expect(r.why).toContain(other);
    }
  });
  it('a file moved into docs, or out of it, counts under both its names', () => {
    expect(documentsOnly(row('docs/a.md', 'renamed', 'packages/core/src/edit.ts'), 1).yes).toBe(false);
    expect(documentsOnly(row('packages/ui/src/a.ts', 'renamed', 'docs/a.md'), 1).yes).toBe(false);
  });
  it('a line that is not laid out as GitHub does: everything runs', () => {
    for (const line of ['renamed\tdocs/a.md\t\n', 'copied\tdocs/a.md\tpackages/core/src/a.ts\n', 'unchanged\tdocs/a.md\t\n', 'docs/a.md\n', 'modified\tdocs/a.md\n', 'modified\tdocs/a.md\tpackage.json\n']) expect(documentsOnly(line, 1).yes, line).toBe(false);
  });
  it('no list, half a list or an unknown number of files: everything runs', () => {
    for (const [text, n] of [['', 0], ['', 3], [row('docs/a.md'), 2], [row('docs/a.md'), 0], [row('docs/a.md'), Number.NaN], [row('docs/a.md') + row('docs/b.md'), 1]] as const) expect(documentsOnly(text, n).yes, `${n}`).toBe(false);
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
  const clean = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VITEST|NODE_OPTIONS|GITHUB_|STUDIO_|CHANGED_FILES|TARGET)/i.test(k)));

  it('the command says which run it is, and gives the short checks another name on any branch but main', () => {
    const d = temp();
    const run = (input: string, env: Record<string, string>) => { const out = join(d, `o${readdirSync(d).length}`); writeFileSync(out, ''); const r = spawnSync(process.execPath, [join(root, 'scripts/checks/documents-only.mjs'), '--stdin'], { input, encoding: 'utf8', env: { ...clean(), ...env, GITHUB_OUTPUT: out } }); expect(r.status, r.stderr).toBe(0); return r.stdout + readFileSync(out, 'utf8'); };
    const doc = row('docs/a.md');
    expect(run(doc, { CHANGED_FILES: '1', TARGET: 'main' })).toMatch(/^SHORT RUN: .*\ndocuments_only=true\nsuffix=\n$/);
    for (const TARGET of ['milestone-2', 'Main', '']) expect(run(doc, { CHANGED_FILES: '1', TARGET })).toMatch(/documents_only=true\nsuffix= - documents only\n$/);
    for (const [input, n] of [[doc + row('package.json'), '2'], [doc, ''], ['', '0']] as const) expect(run(input, { CHANGED_FILES: n, TARGET: 'main' })).toMatch(/^FULL RUN: .*\ndocuments_only=false\nsuffix=\n$/);
  });

  it('the workflow asks the script on main, and no required check can be left out for it', () => {
    const lines = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8').split(/\r?\n/).filter((l) => l.trim() && !/^\s*#/.test(l));
    const jobs = new Map(lines.slice(lines.indexOf('jobs:') + 1).join('\n').split(/\n(?=  [\w-]+:$)/m).map((j) => [/^\s*([\w-]+):/.exec(j)![1]!, j]));
    // compared whole: one slip here would leave the tests out of every pull request while its checks are green
    const changes = jobs.get('changes')!;
    expect(changes.split('\n').filter((l) => /documents|suffix/i.test(l) && /^ {6}\w/.test(l))).toEqual(['      documents_only: ${{ steps.documents.outputs.documents_only }}', '      suffix: ${{ steps.documents.outputs.suffix }}']);
    const steps = changes.split(/\n(?=      - )/).filter((s) => /documents|suffix/i.test(s) && s.startsWith('      - '));
    expect(steps).toEqual([[
      '      - name: Only documents', '        id: documents', '        if: ${{ !cancelled() }}', '        env:', '          GH_TOKEN: ${{ github.token }}', '          REPO: ${{ github.repository }}', '          PR: ${{ github.event.pull_request.number }}',
      '          CHANGED_FILES: ${{ github.event.pull_request.changed_files }}', '          TARGET: ${{ github.event.pull_request.base.ref }}', '        run: |', '          set -euo pipefail',
      '          if [ ! -f .base/scripts/checks/documents-only.mjs ]; then echo "FULL RUN: main cannot tell yet."; exit 0; fi',
      `          gh api "repos/$REPO/pulls/$PR/files" --paginate --jq '.[] | [.status, .filename, (.previous_filename // "")] | @tsv' | node .base/scripts/checks/documents-only.mjs --stdin`,
    ].join('\n')]);
    expect(changes).toMatch(/ref: main\n\s+path: \.base/);
    // GitHub counts a skipped required check as passed: no job may start or not start because of this answer
    for (const [name, job] of jobs) for (const l of job.split('\n').filter((x) => /^ {4}if:/.test(x))) expect(l, name).not.toMatch(/documents|suffix/i);
    for (const name of ['test', 'browser']) expect(jobs.get(name), name).toContain('\n    env:\n      STUDIO_DOCUMENTS_ONLY: ${{ needs.changes.outputs.documents_only }}\n');
    expect(jobs.get('browser')).toContain('if: ${{ !cancelled() && github.event.pull_request.draft == false }}'); // without an answer it still runs, and then runs everything
    expect(jobs.get('test')).not.toMatch(/^ {8}if:/m); // the type check, the records check and the public-repo check are part of every run
    for (const l of jobs.get('browser')!.split('\n').filter((x) => /^ {8}if:/.test(x))) expect(l.trim()).toBe("if: env.STUDIO_DOCUMENTS_ONLY != 'true'");
    // main waits for the plain names, so every check of a short run into another branch has the ending: also the one that puts the two Windows parts together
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
  const SHORT = { STUDIO_DOCUMENTS_ONLY: 'true' };
  const n = DOCUMENT_TESTS.length;

  it('the short run plays only the tests that read documents, and says that the others were not run', () => {
    const run = scratch(); const r = run('scripts/github-tests.mjs', SHORT);
    expect(r.code, r.out).toBe(0); expect(r.out).toContain(`THE TESTS THAT READ DOCUMENTS PASSED, the others were not run: ${n} passed, 0 failed, 0 skipped, in ${n} files.`); expect(r.out).not.toMatch(/ALL TESTS PASSED/);
    // the two Windows parts of a short run do not divide these few: each runs them all, so that none can fall between them
    for (const STUDIO_TEST_PART of ['1/2', '2/2']) { const p = run('scripts/github-tests.mjs', { ...SHORT, STUDIO_TEST_PART }); expect(p.code, p.out).toBe(0); expect(p.out).toContain(`the others were not run: ${n} passed, 0 failed, 0 skipped, in ${n} files.`); expect(p.out).not.toMatch(/PART/); }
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
