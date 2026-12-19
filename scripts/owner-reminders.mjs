// Claude Code SessionStart hook (tooling Task 1). Prints the open items of docs/records/owner-actions.md so the assistant lists them to the owner at
// the start of a session, one short line per item (the text before the first " (", at most 140 characters) plus a pointer to the full list. Never blocks: it always exits 0, prints nothing when there is nothing open or the file is missing, and on any error
// prints a warning on stderr (fails open, like scripts/guard.mjs). OWNER_ACTIONS_FILE overrides the path (tests).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MAX = 20;
const CAP = 140;
const POINTER = 'Full list, sources and dates: docs/records/owner-actions.md';

// "- [ ] Text (source, date)" -> "- [ ] Text", with the text cut to CAP characters.
const shorten = (line) => {
  const body = line.replace(/^- \[ \]\s*/, '');
  const cut = body.indexOf(' (');
  let t = (cut > 0 ? body.slice(0, cut) : body).trim();
  if (t.length > CAP) t = `${t.slice(0, CAP - 3).trimEnd()}...`;
  return `- [ ] ${t}`;
};

try {
  const file = process.env.OWNER_ACTIONS_FILE || fileURLToPath(new URL('../docs/records/owner-actions.md', import.meta.url));
  let text = '';
  try { text = readFileSync(file, 'utf8'); } catch { process.exit(0); }
  const open = text.split(/\r?\n/).filter((l) => /^- \[ \]/.test(l));
  if (open.length) {
    const lines = open.slice(0, MAX).map(shorten);
    if (open.length > MAX) lines.push(`... and ${open.length - MAX} more`);
    lines.push(POINTER);
    console.log(`OWNER ACTIONS STILL OPEN (${open.length}). At the start of your first reply, list these to the owner in plain words:\n${lines.join('\n')}`);
  }
} catch (e) {
  console.error(`owner-reminders: ${e instanceof Error ? e.message : e} (ignored)`);
}
process.exit(0);
