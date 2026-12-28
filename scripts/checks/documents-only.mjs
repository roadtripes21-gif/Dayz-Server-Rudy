// Owner, 27 Dec 2026 ("I approve all 4", point 1): a pull request that changes only documents makes a short run on GitHub, because a document cannot break Studio.
// This says whether it does. Whatever is not a clear yes is a no, and then everything runs.
//   TESTED=<commit under test> HEAD_SHA=<last commit of the pull request> node scripts/checks/documents-only.mjs      in a copy that has that commit and its parents
// It compares the very commit that the tests of this run use (GitHub's trial merge of the pull request) with the branch it goes into, in Git itself. Until 28 Dec 2026 it asked GitHub
// which files the pull request changes: that is the list of the moment, so an older run that was started again could be judged by a later version (Codex X-4, F-610).
// CI runs the copy that is on MAIN, so a pull request cannot change what counts as a document for itself.
// The short run still does: the type check, the records check, the public-repo check, the tests below, the secret scan, the approved-pictures check and "Owner's yes needed".
// It leaves out: every other test and the browser tests. Those checks still report, because GitHub requires them, and their log says what was not run.
//
// WHAT IT CANNOT SEE: whether what a document says is true or agreed. That is the review (docs/records/review-guide.md).
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The tests that read the project's own documents. documents-only.test.ts looks for others in the usual ways of reading one; a new way it does not know has to be added by hand. */
export const DOCUMENT_TESTS = [
  'packages/service/test/automatic-checks.test.ts',
  'packages/service/test/documents-only.test.ts',
  'packages/service/test/launch.test.ts',
  'packages/service/test/owner-yes.test.ts',
];

/** Text pages only: Markdown under docs/, and the three pages at the top. Pictures, lists that a check reads (.json), scripts, skills and settings are not documents. */
export const isDocument = (path) => /^docs\/(?:[^/\\]+\/)*[^/\\]+\.md$/.test(path) || ['AGENTS.md', 'CLAUDE.md', 'README.md'].includes(path);

/** raw: what `git diff-tree -r --raw -z --no-renames` prints; a file that was moved is in it under both its names. Returns { yes, why }. */
export function documentsOnly(raw) {
  const fields = raw.split('\0'); if (fields.pop() !== '' || !fields.length) return { yes: false, why: 'no list of changed files came in' };
  const other = []; let files = 0;
  for (let i = 0; i < fields.length; i += 2, files++) {
    const m = /^:(\d{6}) (\d{6}) [0-9a-f]+ [0-9a-f]+ ([AMD])$/.exec(fields[i]); const path = fields[i + 1];
    if (!m || !path) return { yes: false, why: 'Git said something about a file that is not known here' };
    if (!isDocument(path) || [m[1], m[2]].some((mode) => mode !== '000000' && mode !== '100644')) other.push(path); // a link or a program that is named like a page is not one
  }
  if (other.length) return { yes: false, why: `not a document: ${other.slice(0, 5).join(', ')}${other.length > 5 ? `, and ${other.length - 5} more` : ''}` };
  return { yes: true, why: `only documents are changed (${files})` };
}

/** Judges the commit that is under test and no other. tested: that commit; head: the last commit of the pull request, as this run was told. Any doubt is a no. */
export function judgeTested(dir, tested, head) {
  const no = (why) => ({ yes: false, why }); const full = /^[0-9a-f]{40,64}$/;
  if (!full.test(tested ?? '') || !full.test(head ?? '')) return no('it was not said which commit is tested');
  const git = (...args) => { const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); return r.status === 0 && !r.error ? r.stdout : undefined; };
  const [here, into, from, ...more] = (git('rev-list', '--parents', '-n', '1', 'HEAD') ?? '').trim().split(' ');
  if (here !== tested) return no('the files here are not those of the commit under test');
  if (from !== head || more.length) return no('the commit under test is not the pull request merged into its branch');
  const raw = git('diff-tree', '-r', '--raw', '-z', '--no-renames', '--no-abbrev', '--ignore-submodules=none', into, here);
  return raw === undefined ? no('Git could not compare the commit under test with its branch') : documentsOnly(raw);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  // A branch that does not have this version of ci.yml yet still sends GitHub's list here (--stdin). It is read to the end, or its sender would fail, and it counts for nothing.
  if (process.argv.includes('--stdin')) try { readFileSync(0); } catch { /* nothing came */ }
  const { yes, why } = judgeTested(process.cwd(), process.env.TESTED, process.env.HEAD_SHA);
  const target = process.env.TARGET || '';
  console.log(yes ? `SHORT RUN: ${why}. The long tests and the browser tests are not run.` : `FULL RUN: ${why}.`);
  // A pull request into another branch can be pointed at main later without a new run (GitHub does that by itself when its branch is merged), and then carries that branch's changes too.
  // So there the short checks get another name: main requires the plain names, and would still wait for a run of its own.
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `documents_only=${yes}\nsuffix=${yes && target !== 'main' ? ' - documents only' : ''}\n`);
}
