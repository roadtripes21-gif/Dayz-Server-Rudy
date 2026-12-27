// D-044 (owner, 24 Dec 2026): does this pull request touch a file for which the owner's typed yes is always needed? The files decide, not judgement.
// The list is owner-yes.json, plus every file in approved-write-sites.json. The full merge rule is docs/records/build-block-rule.md, section 4.
//   node scripts/checks/owner-yes.mjs [--base origin/main]      locally: this branch's own committed changes (three dots)
//   gh api repos/OWNER/REPO/pulls/N/files --paginate --jq '.[] | [.status, .filename, (.previous_filename // "")] | @tsv' | node scripts/checks/owner-yes.mjs --stdin
// It prints the answer with the reasons, and in GitHub Actions writes needed=true or needed=false. It ends with 1 only when it cannot tell, never because the answer is yes.
// CI runs the copy of this script and its lists that is on MAIN, so a pull request cannot take itself off the list. A pull request into any other branch always gets a yes
//   (TARGET), because it could be pointed at main later without a new run, and would then carry that branch's changes too.
//
// WHAT IT CANNOT SEE: what a change does. A decision, a "Done means" line or an approved screen that changes without one of these files; a test that is loosened inside its
//   file; a big change to how Studio is built. A "no" here is therefore not a yes to merging. Nor can it stop a pull request that edits the workflow which starts this check:
//   .github/ is on the list, so the reviewer has to look at such a change by hand.
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseNameStatus, parsePullFiles } from './approved-screenshots.mjs';

const WRITE_SITE = 'A place that writes files (scripts/checks/approved-write-sites.json), so it can touch server files or the record of them';

export function readList(root) {
  const read = (name) => JSON.parse(readFileSync(join(root, 'scripts', 'checks', name), 'utf8'));
  return { groups: read('owner-yes.json').groups, writeSites: Object.keys(read('approved-write-sites.json')).filter((k) => k !== 'note') };
}
/** Capitals are ignored: on Windows packages/Core and packages/core are the same folder. */
const covers = (listed, path) => { const l = listed.toLowerCase(), p = path.toLowerCase(); return l.endsWith('/') ? p.startsWith(l) : p === l; };
const applies = (when, status) => (when === 'removed' ? status === 'D' : when === 'changed' ? status !== 'A' : true);

/** changes: [{ status: 'A'|'M'|'D'|'R'|'T', path }]. Returns [{ why, files }], one per reason; empty = no listed file is touched. */
export function ownerYes(changes, groups, writeSites) {
  const out = [];
  for (const g of groups) {
    const free = (path) => (g.except ?? []).some((p) => !p.endsWith('/') && covers(p, path)); // named one by one, never a folder: what is new or moved stays on the list
    const files = [...new Set(changes.filter((c) => applies(g.when, c.status) && g.paths.some((p) => covers(p, c.path)) && !free(c.path)).map((c) => c.path))];
    if (files.length) out.push({ why: g.why, files });
  }
  const named = new Set(out.flatMap((r) => r.files));
  const sites = [...new Set(changes.map((c) => c.path))].filter((p) => !named.has(p) && writeSites.some((w) => covers(w, p)));
  if (sites.length) out.push({ why: WRITE_SITE, files: sites });
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const stop = (why) => { console.error(`FAIL: ${why} Until this check can tell, treat the pull request as needing the owner's yes.`); process.exit(1); };
  let changes, rows;
  if (args.includes('--stdin')) {
    const text = readFileSync(0, 'utf8');
    rows = text.split(/\r?\n/).filter(Boolean).length; changes = parsePullFiles(text);
  } else {
    const base = args.includes('--base') ? args[args.indexOf('--base') + 1] : 'origin/main';
    const r = spawnSync('git', ['-c', 'core.quotepath=off', 'diff', '--name-status', '--no-renames', `${base}...HEAD`], { encoding: 'utf8' });
    if (r.status !== 0) stop(`could not compare with ${base}: ${(r.stderr ?? '').trim()} (fetch it first: git fetch origin main).`);
    changes = parseNameStatus(r.stdout); rows = changes.length;
  }
  if (!rows) stop('no list of changed files came in.');
  const expected = Number(process.env.CHANGED_FILES || 0); // GitHub lists at most 3,000 files; it also says how many there are
  const list = readList(fileURLToPath(new URL('../../', import.meta.url)));
  const reasons = ownerYes(changes, list.groups, list.writeSites);
  const target = process.env.TARGET || 'main';
  if (target !== 'main') reasons.push({ why: `It goes into the branch ${target}, not into main, so what reaches main with it cannot be judged here`, files: [] });
  if (expected > rows) reasons.push({ why: `GitHub listed only ${rows} of the ${expected} changed files, so the rest could not be checked`, files: [] });
  const lines = reasons.length ? ["YES: this pull request needs the owner's typed yes before it is merged."] : ['No file in this pull request is on the list. The other points of docs/records/build-block-rule.md, section 4, still need a look.'];
  for (const r of reasons) {
    lines.push(`- ${r.why}${r.files.length ? ':' : '.'}`);
    for (const f of r.files.slice(0, 20)) lines.push(`    ${f}`);
    if (r.files.length > 20) lines.push(`    and ${r.files.length - 20} more`);
  }
  console.log(lines.join('\n'));
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `needed=${reasons.length > 0}\n`);
}
