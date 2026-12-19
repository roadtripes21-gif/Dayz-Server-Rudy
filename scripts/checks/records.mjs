// Automatic check 5 (step P2, item 9.5): the simple, mechanical parts of the records check.
//   1. Decision register: the D-numbers in docs/charter.md run from D-001 to the highest with no gap and no repeat, and the range named in CLAUDE.md and in
//      docs/records/current-state.md ("D-001 to D-0nn") ends at that highest number.
//   2. Requirements register: every row of section A or C (R-nnn) has an authority, the third column, that is not empty or "-".
//   2b. Design register headings: a heading that still says "awaiting" must have at least one row that is not approved (FR2, X-16).
//   3. Design register: a DV row that says "approved" must name when, in the row or in the heading and intro of its section: a date ("10 Dec 2026") or a decision id (D-0nn).
//      Rows that say proposed, not approved or unapproved are not judged. (The requirements register is not read for this: there "approved" is ordinary wording, as in "the approved change".)
// WHAT IT CANNOT JUDGE: whether the approval is real or the decision id is the right one; whether a row's wording matches what the owner said; status words other than
//   "approved" (accepted, agreed, authorised, confirmed); rows outside the two table shapes ("| D-nnn |", "| R-nnn |", "| DV-nnn |"); cross-file contradictions in prose
//   (for example the order of steps in plan.md and current-state.md); that a step prompt matches its authorisation record; the findings log (reviewer-owned, not read here).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const MARKER = /\b\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* 20\d\d\b|\bD-\d{3}\b/;
const APPROVED = /(?<![\w-])(?<!un)(?<!not )approved\b|(?<![\w-])owner-approved\b/i;
const PROPOSED = /\bproposed\b|\bunapproved\b|\bnot (?:yet )?approved\b|\bawaiting\b/i;

export function checkDecisionRegister(charter, claudeMd, currentState) {
  const problems = [];
  const ids = [...charter.matchAll(/^\| D-(\d{3}) \|/gm)].map((m) => Number(m[1]));
  if (!ids.length) return ['No "| D-nnn |" rows found in docs/charter.md.'];
  const seen = new Set(); for (const n of ids) { if (seen.has(n)) problems.push(`D-${String(n).padStart(3, '0')} appears twice in the decision register.`); seen.add(n); }
  const max = Math.max(...ids);
  for (let n = 1; n <= max; n++) if (!seen.has(n)) problems.push(`D-${String(n).padStart(3, '0')} is missing from the decision register (D-001 to D-${String(max).padStart(3, '0')} must be unbroken).`);
  for (const [name, text] of [['CLAUDE.md', claudeMd], ['docs/records/current-state.md', currentState]]) {
    const m = /D-001 to D-(\d{3})/.exec(text);
    if (!m) problems.push(`${name} does not name the register range ("D-001 to D-0nn").`);
    else if (Number(m[1]) !== max) problems.push(`${name} says the register runs to D-${m[1]}, but docs/charter.md has D-${String(max).padStart(3, '0')}.`);
  }
  return problems;
}

/** Rows are checked with the text of the section they sit in (its heading and the lines before its first table row). */
function rowsWithContext(text, rowStart) {
  const out = []; let ctx = ''; let inTable = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^#{1,6} /.test(line)) { ctx = line; inTable = false; continue; }
    if (line.startsWith('|')) { inTable = true; if (rowStart.test(line)) out.push({ row: line, ctx }); continue; }
    if (!inTable && line.trim()) ctx += ' ' + line;
    if (inTable && !line.trim()) inTable = false;
  }
  return out;
}
export function checkApprovals(designRegister, requirementsRegister) {
  const problems = [];
  // FR2 (X-16): a section heading that still says "awaiting" while every DV row under it says approved (X-15 was exactly this)
  { let head = ''; let rows = [];
    const close = () => { if (head && /\bawaiting\b/i.test(head) && rows.length && rows.every((r) => APPROVED.test(r) && !PROPOSED.test(r))) problems.push(`docs/design/design-register.md: the heading "${head.replace(/^#+ /, '')}" still says awaiting, but every row under it says approved.`); };
    for (const line of designRegister.split(/\r?\n/)) {
      if (/^#{1,6} /.test(line)) { close(); head = line; rows = []; } else if (/^\| DV-\d+ \|/.test(line)) rows.push(line);
    }
    close(); }
  for (const [name, text, re] of [['docs/design/design-register.md', designRegister, /^\| DV-\d+ \|/]]) {
    for (const { row, ctx } of rowsWithContext(text, re)) {
      const id = /^\| ([\w-]+) \|/.exec(row)[1];
      if (!APPROVED.test(row) || PROPOSED.test(row)) continue;
      if (!MARKER.test(row) && !(APPROVED.test(ctx) && MARKER.test(ctx))) problems.push(`${name}: ${id} says "approved" but names no date or decision id (in the row or its section heading).`);
    }
  }
  for (const { row } of rowsWithContext(requirementsRegister, /^\| R-\d+ \|/)) {
    const cols = row.split('|').slice(1, -1).map((c) => c.trim());
    if (cols.length < 5 || !cols[2] || cols[2] === '-') problems.push(`docs/records/requirements-register.md: ${cols[0]} has no authority (third column).`);
  }
  return problems;
}

export function checkRecords(root) {
  const read = (p) => readFileSync(join(root, p), 'utf8');
  return [...checkDecisionRegister(read('docs/charter.md'), read('CLAUDE.md'), read('docs/records/current-state.md')), ...checkApprovals(read('docs/design/design-register.md'), read('docs/records/requirements-register.md'))];
}

import { fileURLToPath } from 'node:url';
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const problems = checkRecords(process.cwd());
  for (const p of problems) console.error(`FAIL: ${p}`);
  if (!problems.length) console.log('records check: ok');
  process.exit(problems.length ? 1 : 0);
}
