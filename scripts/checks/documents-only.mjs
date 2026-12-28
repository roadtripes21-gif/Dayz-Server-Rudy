// Owner, 27 Dec 2026 ("I approve all 4", point 1): a pull request that changes only documents makes a short run on GitHub, because a document cannot break Studio.
// This says whether it does. It reads GitHub's own list of changed files; whatever is not a clear yes is a no, and then everything runs.
//   gh api repos/OWNER/REPO/pulls/N/files --paginate --jq '.[] | [.status, .filename, (.previous_filename // "")] | @tsv' | node scripts/checks/documents-only.mjs --stdin
// CI runs the copy that is on MAIN, so a pull request cannot change what counts as a document for itself.
// The short run still does: the type check, the records check, the public-repo check, the tests below, the secret scan, the approved-pictures check and "Owner's yes needed".
// It leaves out: every other test and the browser tests. Those checks still report, because GitHub requires them, and their log says what was not run.
//
// WHAT IT CANNOT SEE: whether what a document says is true or agreed. That is the review (docs/records/review-guide.md).
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parsePullFiles } from './approved-screenshots.mjs';

/** The tests that read the project's own documents. documents-only.test.ts looks for others in the usual ways of reading one; a new way it does not know has to be added by hand. */
export const DOCUMENT_TESTS = [
  'packages/service/test/automatic-checks.test.ts',
  'packages/service/test/documents-only.test.ts',
  'packages/service/test/launch.test.ts',
  'packages/service/test/owner-yes.test.ts',
];

/** Text pages only: Markdown under docs/, and the three pages at the top. Pictures, lists that a check reads (.json), scripts, skills and settings are not documents. */
export const isDocument = (path) => /^docs\/(?:[^/\\]+\/)*[^/\\]+\.md$/.test(path) || ['AGENTS.md', 'CLAUDE.md', 'README.md'].includes(path);

/** text: the list as above. expected: how many files GitHub says are changed. Returns { yes, why }. */
export function documentsOnly(text, expected) {
  const lines = text.split(/\r?\n/).filter(Boolean); const rows = lines.length;
  if (!rows) return { yes: false, why: 'no list of changed files came in' };
  if (rows !== expected) return { yes: false, why: `GitHub listed ${rows} changed files and says there are ${expected || 'an unknown number'}` };
  if (!lines.every((l) => /^(added|modified|changed|removed)\t[^\t]+\t$|^renamed\t[^\t]+\t[^\t]+$/.test(l))) return { yes: false, why: 'GitHub said something about a file that is not known here' };
  const other = parsePullFiles(text).map((c) => c.path).filter((p) => !isDocument(p)); // a file that was moved counts under both its names
  if (other.length) return { yes: false, why: `not a document: ${other.slice(0, 5).join(', ')}${other.length > 5 ? `, and ${other.length - 5} more` : ''}` };
  return { yes: true, why: `only documents are changed (${rows})` };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { yes, why } = documentsOnly(readFileSync(0, 'utf8'), Number(process.env.CHANGED_FILES || 0));
  const target = process.env.TARGET || '';
  console.log(yes ? `SHORT RUN: ${why}. The long tests and the browser tests are not run.` : `FULL RUN: ${why}.`);
  // A pull request into another branch can be pointed at main later without a new run (GitHub does that by itself when its branch is merged), and then carries that branch's changes too.
  // So there the short checks get another name: main requires the plain names, and would still wait for a run of its own.
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `documents_only=${yes}\nsuffix=${yes && target !== 'main' ? ' - documents only' : ''}\n`);
}
