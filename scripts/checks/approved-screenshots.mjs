// Automatic check 4 (step P2, item 9.4): the approved screenshots in docs/reports/screenshots/ must not change in a branch that is not meant to restyle.
// A changed or deleted file there fails; a NEW file is fine (every build step adds its own). A branch that is meant to restyle says so: in CI by the pull request
// label "restyle" (set before the run, so push again after adding the label), locally by RESTYLE=1.
//   node scripts/checks/approved-screenshots.mjs [--base origin/main]      locally: the branch's own changes (three dots)
//   gh api repos/OWNER/REPO/pulls/N/files --paginate --jq '.[] | [.status, .filename, (.previous_filename // "")] | @tsv' | node scripts/checks/approved-screenshots.mjs --stdin
// CI uses the second form: the pull request's own file list from GitHub (no history is needed, and the checkout there is shallow).
//
// WHAT IT CATCHES: a modified, deleted or renamed approved screenshot (any file already on main under that folder), unless the restyle label/flag is set.
// WHAT IT DOES NOT CATCH: a pull request that changes ONLY files under docs/ (CI does not start for docs-only pull requests, so this check never runs for them: a screenshot-only
//   change is not checked); a screenshot replaced by a new file with a new name while the old one is deleted (the delete is caught, the new name is not judged); whether
//   a new screenshot looks right; screenshots kept anywhere else; the restyle label being used when it should not be (the reviewer sees the label).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const FOLDER = 'docs/reports/screenshots/';

/** changes: [{ status: 'A'|'M'|'D'|'R'|'T', path }]. Returns { ok, problems, notes }. */
export function checkScreenshots(changes, restyle) {
  const inFolder = changes.filter((c) => c.path.startsWith(FOLDER));
  const touched = inFolder.filter((c) => c.status !== 'A');
  if (!touched.length) return { ok: true, problems: [], notes: [] };
  if (restyle) return { ok: true, problems: [], notes: [`${touched.length} approved screenshot(s) changed; allowed because this branch is marked as a restyle.`] };
  return { ok: false, notes: [], problems: touched.map((c) => `${c.status === 'D' ? 'Deleted' : 'Changed'} approved screenshot ${c.path}. Approved screenshots change only in a restyle pull request (label "restyle"), with the owner's approval.`) };
}
/** Parse GitHub's pull request file list (status, filename, previous filename; tab separated). A file renamed away from a folder counts as deleted there. */
export function parsePullFiles(text) {
  const map = { added: 'A', removed: 'D', modified: 'M', changed: 'M', renamed: 'R', copied: 'A', unchanged: 'M' };
  const out = [];
  for (const l of text.split(/\r?\n/).filter(Boolean)) {
    const [status, path, prev] = l.split('\t');
    out.push({ status: map[status] ?? 'M', path });
    if (status === 'renamed' && prev) out.push({ status: 'D', path: prev });
  }
  return out;
}
/** Parse `git diff --name-status --no-renames` output. */
export function parseNameStatus(text) {
  return text.split(/\r?\n/).filter(Boolean).map((l) => { const [status, ...rest] = l.split('\t'); return { status: status[0], path: rest.join('\t') }; });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const base = args.includes('--base') ? args[args.indexOf('--base') + 1] : 'origin/main';
  let changes;
  if (args.includes('--stdin')) changes = parsePullFiles(readFileSync(0, 'utf8'));
  else {
    const r = spawnSync('git', ['diff', '--name-status', '--no-renames', `${base}...HEAD`, '--', FOLDER], { encoding: 'utf8' });
    if (r.status !== 0) { console.error(`FAIL: could not compare with ${base}: ${r.stderr.trim()} (fetch it first: git fetch origin main)`); process.exit(1); }
    changes = parseNameStatus(r.stdout);
  }
  const restyle = /^(1|true)$/i.test(process.env.RESTYLE ?? '');
  const res = checkScreenshots(changes, restyle);
  for (const n of res.notes) console.log(`note: ${n}`);
  for (const p of res.problems) console.error(`FAIL: ${p}`);
  process.exit(res.ok ? 0 : 1);
}
