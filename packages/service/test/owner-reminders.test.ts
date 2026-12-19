// Tooling Task 1 (plan docs/superpowers/plans/2026-12-15-tooling-setup-batch-2.md): the SessionStart hook scripts/owner-reminders.mjs.
// It prints the open items of docs/records/owner-actions.md so the assistant lists them at the start of a session. It must never block or fail.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const script = join(root, 'scripts', 'owner-reminders.mjs');
let dir = '';
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'owner-actions-')); });
afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

const run = (file: string | null, text?: string) => {
  const env = { ...process.env };
  if (file !== null) { const p = join(dir, file); if (text !== undefined) writeFileSync(p, text); env.OWNER_ACTIONS_FILE = p; }
  const r = spawnSync(process.execPath, [script], { env, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
};

describe('owner-reminders hook', () => {
  it('prints the header and exactly the open items, not the done ones', () => {
    const r = run('a.md', '# Owner actions\n- [ ] Merge PR 59 (PR 59, 15 Dec 2026)\n- [x] Old thing\n- [ ] Decide F-162 (current-state, 14 Dec 2026)\nnot a list line\n');
    expect(r.code).toBe(0);
    expect(r.out).toContain('OWNER ACTIONS STILL OPEN (2)');
    expect(r.out).toContain('- [ ] Merge PR 59');
    expect(r.out).toContain('- [ ] Decide F-162');
    expect(r.out).not.toContain('Old thing');
    expect(r.out).not.toContain('not a list line');
  });
  it('gives the same answer for Windows line endings (CRLF)', () => {
    const r = run('crlf.md', '- [ ] One\r\n- [x] Two\r\n- [ ] Three\r\n');
    expect(r.code).toBe(0);
    expect(r.out).toContain('(2)');
    expect(r.out).not.toMatch(/\r/);
  });
  it('prints nothing when there is nothing open', () => {
    const r = run('none.md', '- [x] Done\n');
    expect(r.code).toBe(0); expect(r.out).toBe('');
  });
  it('prints nothing and exits 0 when the file is missing (fails open)', () => {
    const r = run('does-not-exist.md');
    expect(r.code).toBe(0); expect(r.out).toBe('');
  });
  it('caps the list at 20 lines and says how many more there are', () => {
    const r = run('many.md', Array.from({ length: 25 }, (_, i) => `- [ ] Item ${i + 1}`).join('\n'));
    expect(r.code).toBe(0);
    expect(r.out).toContain('(25)');
    expect(r.out).toContain('Item 20'); expect(r.out).not.toContain('Item 21');
    expect(r.out).toContain('and 5 more');
  });
  it('prints each open item as one short line: the text before the first " (", without the source and date', () => {
    const r = run('short.md', '- [ ] Merge PR 59 (PR 59, 15 Dec 2026)\n- [ ] Plain item with no brackets\n');
    expect(r.out).toContain('- [ ] Merge PR 59\n');
    expect(r.out).not.toContain('15 Dec 2026');
    expect(r.out).not.toContain('(PR 59');
    expect(r.out).toContain('- [ ] Plain item with no brackets');
  });
  it('caps a long item at 140 characters of text', () => {
    const r = run('long.md', `- [ ] ${'word '.repeat(60)}(source, date)\n`);
    const line = r.out.split('\n').find((l) => l.startsWith('- [ ]')) ?? '';
    expect(line.length).toBeGreaterThan(0);
    expect(line.slice('- [ ] '.length).length).toBeLessThanOrEqual(140);
    expect(line).not.toContain('source, date');
  });
  it('ends with a pointer to the master list', () => {
    const r = run('ptr.md', '- [ ] One (src, date)\n');
    expect(r.out.trimEnd().split('\n').pop()).toContain('docs/records/owner-actions.md');
  });
  it('ignores a checked box written with a capital X and indented sub-items', () => {
    const r = run('x.md', '- [X] Done in capitals\n  - [ ] indented sub item\n- [ ] Real one\n');
    expect(r.out).toContain('(1)'); expect(r.out).toContain('Real one'); expect(r.out).not.toContain('capitals');
  });
});
