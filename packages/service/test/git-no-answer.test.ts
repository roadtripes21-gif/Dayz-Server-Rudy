// Git gives no answer for a moment (a virus scanner holds it, say). Studio may say so. It may not say something about the owner's files or backups that is not true (F-521).
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
vi.mock('node:child_process', async (original) => (await import('./step-mocks')).childProcessWithSteps(original as any));
vi.mock('node:fs/promises', async (original) => (await import('./step-mocks')).fsWithSteps(original as any));
import { savedPoint } from '../src/batch/commit';
import { assertNothingStaged, assertRepo, git, saidYes } from '../src/batch/git';
import { step } from './step-mocks';
import { cleanUp } from './stopping';
import { ce, CORE, core, drop, GEAR, load, OWN, studio, type, types } from './m2-loot-rig';

const empty = mkdtempSync(join(tmpdir(), 'studio-no-answer-'));
afterAll(async () => { step.at = null; await cleanUp(); await rm(empty, { recursive: true, force: true, maxRetries: 5 }); });

const UNTRUE = /is not a known snapshot|is not in this branch|is not a Git repository|no commits yet|already staged|could not be found in Git history/;
type Answer = { status: number; body: any };
/** Every question to Git, one at a time, gets no answer once. What Studio said then, and which questions were asked. */
async function noAnswer(ask: () => Promise<Answer>, steps: string[]): Promise<{ step: string; status: number; said: string }[]> {
  const out: { step: string; status: number; said: string }[] = [];
  for (let k = 0; k < steps.length; k++) {
    let i = 0; step.at = (n) => { if (n.startsWith('before git') && i++ === k) throw new Error('no answer'); };
    const r = await ask(); step.at = null; out.push({ step: steps[k]!, status: r.status, said: r.body.error?.message ?? r.body.blocked ?? '' });
  }
  return out;
}
async function questions(ask: () => Promise<Answer>): Promise<string[]> {
  const steps: string[] = []; step.at = (n) => { if (n.startsWith('before git')) steps.push(n); }; const r = await ask(); step.at = null;
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300); return steps;
}
const untrue = (l: { step: string; said: string }[]) => l.filter((x) => UNTRUE.test(x.said)).map((x) => `${x.step}: ${x.said}`);

describe('a question Git did not answer is not a "no" (F-521)', () => {
  const saved = async () => { const s = await studio(); await s.save({ kind: 'types', file: OWN, name: 'Crowbar', nominal: 30 }); return s; };

  it('looking at a restore', async () => {
    const s = await saved(); const ask = () => s.post('/api/rollbacks/preview', { target: 'studio/B-0001-before' });
    const steps = await questions(ask); expect(steps).toEqual(expect.arrayContaining(['before git merge-base --is-ancestor', 'before git diff --quiet', 'before git rev-parse --git-dir']));
    const l = await noAnswer(ask, steps); expect(untrue(l)).toEqual([]);
    for (const want of ['rev-parse --git-dir', 'rev-parse --verify', 'merge-base --is-ancestor', 'diff --quiet']) for (const x of l.filter((y) => y.step === `before git ${want}`)) expect(x.said, x.step).toContain('Git gave no answer just now');
  }, 120_000);
  it.each(['/api/stock', '/api/export'])('%s', async (path) => { const s = await saved(); const ask = () => s.get(path); expect(untrue(await noAnswer(ask, await questions(ask)))).toEqual([]); }, 120_000);
  it('saving: refused, nothing written, and the same press works after it', async () => {
    const s = await saved(); const p = await s.ask({ kind: 'types', file: OWN, name: 'Crowbar', nominal: 40 }); const id = p.id;
    expect((await s.post(`/api/proposals/${id}/approve`, { revision: p.revision })).status).toBe(200); const was = s.text(OWN);
    for (const q of ['rev-parse --git-dir', 'rev-parse --verify', 'diff --cached']) {
      let hit = false; step.at = (n) => { if (!hit && n === `before git ${q}`) { hit = true; throw new Error('no answer'); } };
      const r = await s.post('/api/batches', { proposalIds: [id] }); step.at = null;
      expect(hit, q).toBe(true); expect(r.status, q).toBe(500); expect(r.body.error.message).not.toMatch(UNTRUE); expect(s.text(OWN)).toBe(was);
    }
    expect((await s.post('/api/batches', { proposalIds: [id] })).status).toBe(201);
  }, 120_000);

  it('the history of a loot line: whatever part of an answer is missing, Export never goes on, and nothing wrong is remembered (fresh review of 28 December, F-542)', async () => {
    const s = await studio({}, { facts: false }); const swap = 'server-copy/mods/Demo-Gear/gear_types.xml'; await s.save(load(GEAR)); rmSync(s.full(GEAR)); s.write(swap, types(type('Unrelated'))); s.commit();
    const stop = await s.save(drop(['mod_loot/Demo_Gear', 'gear_types.xml'])); await s.save(load(swap)); await s.restore(stop); const main = s.repo.git('rev-parse', '--abbrev-ref', 'HEAD').trim();
    s.repo.git('checkout', '-q', '-b', 'side'); s.write('a.txt', 'a'); s.commit(); s.repo.git('checkout', '-q', main); s.write('b.txt', 'b'); s.commit(); s.repo.git('merge', '-q', '--no-ff', '-m', 'joined', 'side');
    // each time a new commit, so that nothing is remembered from the time before. Then the same commit once more, with every answer whole
    let n = 0; const ask = async (what: string) => { const r = await s.get('/api/export'); step.at = null; step.answer = null; if (r.status === 200) expect(r.body.blocked, what).toBe(true); const after = await s.get('/api/export'); expect(after.status, what + JSON.stringify(after.body)).toBe(200); expect([after.status, after.body.checks.filter((c: any) => c.level === 'fix').map((c: any) => c.id)], what).toEqual([200, ['loot-lines']]); };
    const fresh = () => { s.write('note.txt', String(++n)); s.commit(); };
    fresh(); const names: [string, Buffer][] = []; step.answer = (name, out) => { names.push([name, out]); return out; }; await ask('whole'); const about = names.map(([name, out], k) => ({ name, k, ends: [...out].flatMap((b, i) => (b === 0 || b === 10 || b === 1 ? [i, i + 1] : [])) })).filter((x) => /^git (log|cat-file --batch-check|for-each-ref|diff-tree|-c)/.test(x.name));
    expect(about.map((x) => x.name)).toEqual(expect.arrayContaining(['git log --no-show-signature', 'git cat-file --batch-check', 'git diff-tree -r']));
    for (const { name, k, ends } of about) {
      fresh(); let i = 0; step.at = (q) => { if (q.startsWith('before git') && q === `before ${name}` && i++ === about.filter((x) => x.name === name && x.k < k).length) throw new Error('no answer'); }; await ask(`${name}: none`);
      for (const at of [0, 0.2, 0.4, 0.6, 0.8, 0.99].map((x) => ends[Math.floor(x * ends.length)] ?? 0)) { fresh(); let j = 0; step.answer = (q, out) => (q === name && j++ === about.filter((x) => x.name === name && x.k < k).length ? out.subarray(0, at) : out); await ask(`${name}: ${at} bytes`); }
    }
  }, 400_000);

  it('a history with its oldest changes missing is not remembered: the next look, with nothing saved in between, is right again (third fresh review)', async () => {
    const s = await studio({ [CORE]: core(...ce('mod_loot/Demo_Gear', 'gear_types.xml')) }, { facts: false }); s.write('server-copy/note.txt', '1'); s.commit(); let cut = 0;
    // the last file of the very first commit is gone from the answer, and what is left looks whole
    step.answer = (name, out) => { if (!name.startsWith('git log') || !out.includes(1)) return out; cut++; const parts = out.toString('utf8').split('\0').filter((x, i, l) => x !== '' || i < l.length - 1); return Buffer.from(parts.slice(0, -2).join('\0')); };
    const r = await s.get('/api/export'); step.answer = null; expect(cut).toBeGreaterThan(0); expect(r.status).toBe(500); const after = await s.get('/api/export'); expect([after.status, after.body.blocked], JSON.stringify(after.body)).toEqual([200, false]);
  }, 60_000);

  /** From the moment `from` was asked, the questions that `fails` picks get no answer. */
  const failing = (fails: (n: string, seen: string[]) => boolean) => { const seen: string[] = []; const failed: string[] = []; step.at = (n) => { const no = n.startsWith('before git') && fails(n, seen); seen.push(n); if (no) { failed.push(n); throw new Error('no answer'); } }; return failed; };
  const count = (l: string[], n: string) => l.filter((x) => x === n).length;

  it('a proposal that cannot be worked out again just now is not out of date', async () => {
    const s = await saved(); const p = await s.ask({ kind: 'sorting-items', file: OWN, rows: [{ names: ['Crowbar'], category: 'tools', group: null, tiers: ['Tier2'], own: true }] });
    expect((await s.post(`/api/proposals/${p.id}/approve`, { revision: p.revision })).status).toBe(200);
    const ask = () => s.get(`/api/proposals/${p.id}`); const steps = await questions(ask); expect(steps.filter((x) => x.includes('rev-parse --verify')).length).toBeGreaterThan(1);
    for (let k = 0; k < steps.length; k++) { let i = 0; const failed = failing(() => i++ === k); const r = await ask(); step.at = null; if (r.status === 200) expect(r.body.status, failed.join()).toBe('approved'); else expect(r.body.error.message, failed.join()).not.toMatch(UNTRUE); }
    let i = 0; failing((n) => n === 'before git rev-parse --verify' && i++ < 2); const r = await s.post('/api/batches', { proposalIds: [p.id] }); step.at = null;
    expect(r.status).toBe(503); expect(r.body.error.message).toContain('because Git gave no answer. Try again.');
    expect((await s.post('/api/batches', { proposalIds: [p.id] })).status).toBe(201);
  }, 120_000);

  it.each(['diff --quiet', 'diff --name-only', 'cat-file blob'])('a good restore that could not be checked is not called wrong: %s', async (q) => {
    const s = await saved(); const target = 'studio/B-0001-before'; const plan = (await s.post('/api/rollbacks/preview', { target })).body;
    // the last check of a restore asks these after everything is saved, behind the tag; the one before the tag is the second case
    const failed = failing((n, seen) => n === `before git ${q}` && seen.includes('after git ls-tree -r') && seen.at(-1) !== n && count(seen, 'after git tag studio/R-0001-after') === 1 && seen.lastIndexOf('after git rev-parse HEAD') > seen.indexOf('after git tag studio/R-0001-after'));
    const r = await s.post('/api/rollbacks', { target, token: plan.token }); step.at = null;
    expect(failed).toEqual([`before git ${q}`]); expect(r.status).not.toBe(201); expect(r.body.error.message).toContain('is saved, with its snapshots'); expect(r.body.error.message).toContain('could not check it just now'); expect(r.body.error.message).not.toContain('Try again'); expect(s.text(OWN)).not.toContain('<nominal>30</nominal>');
  }, 120_000);
  it('a restore whose new commit could not be checked is put back, and nobody is told that it held something wrong', async () => {
    const s = await saved(); const target = 'studio/B-0001-before'; const plan = (await s.post('/api/rollbacks/preview', { target })).body; const was = s.text(OWN);
    for (const q of ['before git diff --cached', 'before git diff --quiet']) {
      const after = q.endsWith('--cached') ? 'after git add --' : 'after git update-ref -m'; const failed = failing((n, seen) => n === q && seen.includes(after) && !failed.length);
      const r = await s.post('/api/rollbacks', { target, token: plan.token }); step.at = null;
      expect(failed).toEqual([q]); expect(r.status).toBeGreaterThanOrEqual(400); expect(r.body.error.message).not.toMatch(/does not hold exactly|are not exactly/); expect(s.text(OWN)).toBe(was);
    }
    expect((await s.post('/api/rollbacks', { target, token: plan.token })).status).toBe(201);
  }, 120_000);

  it('"Fix this for me": Git history did not move because Git gave no answer', async () => {
    const s = await saved(); const p = await s.ask({ kind: 'types', file: OWN, name: 'Crowbar', nominal: 40 }); expect((await s.post(`/api/proposals/${p.id}/approve`, { revision: p.revision })).status).toBe(200);
    failing((n, seen) => seen.includes('after git update-ref -m') && /^before git (tag|update-ref -m)/.test(n)); const r = await s.post('/api/batches', { proposalIds: [p.id] }); step.at = null;
    const uid = r.body.error.fixId; expect(uid, JSON.stringify(r.body)).toBeTruthy();
    // a lock file that is really in the way is named: trying again does not help then
    const lock = s.full('.git/HEAD.lock'); const held = (await s.post('/api/fixes/preview', { uid })).body.token; writeFileSync(lock, ''); const b = await s.post('/api/fixes', { uid, token: held }); rmSync(lock);
    expect(b.status).toBeGreaterThanOrEqual(400); expect(b.body.error.message).toContain('Git gave no answer just now'); expect(b.body.error.message).toContain('HEAD.lock');
    // the commit is taken back; then where the branch is now; then, with the files back, where it is at the end
    for (const [q, from] of [['update-ref -m', ''], ['rev-parse HEAD', 'after git update-ref -m'], ['rev-parse HEAD', 'after rename']] as const) {
      const token = (await s.post('/api/fixes/preview', { uid })).body.token;
      const failed = failing((n, seen) => n === `before git ${q}` && (!from || seen.some((x) => x.startsWith(from))) && !failed.length);
      const a = await s.post('/api/fixes', { uid, token }); step.at = null; expect(failed, from).toEqual([`before git ${q}`]);
      expect(a.status).toBeGreaterThanOrEqual(400); expect(a.body.error.message).toContain('Git gave no answer just now'); expect(a.body.error.message).not.toContain('moved');
    }
    const open = async () => (await s.get('/api/fixes/open')).body.failures; if ((await open()).length) await s.post('/api/fixes', { uid, token: (await s.post('/api/fixes/preview', { uid })).body.token });
    expect(await open()).toEqual([]); expect(s.text(OWN)).toContain('<nominal>30</nominal>'); expect((await s.post('/api/rollbacks/preview', { target: 'studio/B-0001-before' })).body.blocked).toBeNull();
  }, 120_000);

  it('a snapshot that is there and cannot be read is not called unknown; one that is gone is', async () => {
    const s = await saved(); const target = 'studio/B-0001-before'; const file = s.full(`.git/refs/tags/${target}`); expect(existsSync(file)).toBe(true); writeFileSync(file, 'half');
    const r = await s.post('/api/rollbacks/preview', { target }); expect(r.body.error.message).toBe(`Git could not read the snapshot ${target} just now. Try again; if it keeps failing, ask for help.`);
    rmSync(file); expect((await s.post('/api/rollbacks/preview', { target })).body.error.message).toBe(`"${target}" is not a known snapshot.`);
  }, 120_000);
});

it('what Git does say is still said: no repository, no commit, something staged', async () => {
  await expect(assertRepo(empty)).rejects.toMatchObject({ code: 'not-a-repo', message: expect.stringContaining('is not a Git repository') });
  await git(empty, ['init', '-q']);
  await expect(assertRepo(empty)).rejects.toMatchObject({ code: 'not-a-repo', message: expect.stringContaining('no commits yet') });
  await git(empty, ['commit', '-q', '--allow-empty', '-m', 'x']); await assertRepo(empty); await assertNothingStaged(empty);
  await git(empty, ['update-index', '--add', '--cacheinfo', `100644,${(await git(empty, ['hash-object', '-w', '--stdin'], { input: 'x' })).stdout.toString().trim()},a.txt`]);
  await expect(assertNothingStaged(empty)).rejects.toMatchObject({ code: 'staged-changes' });
  // Git's words decide there, so they are asked for in English
  const asked: any[] = []; step.git = (args, opts: any) => { if (args.includes('--git-dir') || args.includes('--verify') || args.includes('--quiet')) asked.push(opts.env); }; await assertRepo(empty); await savedPoint(empty, 'studio/B-0009-before'); await assertNothingStaged(empty).catch(() => {}); step.git = null;
  expect(asked).toEqual(Array(4).fill(expect.objectContaining({ LC_ALL: 'C', LANGUAGE: 'C' })));
  const answer = (code: number, stderr = '') => ({ code, stderr, stdout: Buffer.alloc(0) });
  expect(saidYes(['x'], answer(0, 'warning: y'))).toBe(true); expect(saidYes(['x'], answer(1, 'warning: y'))).toBe(false);
  for (const no of [answer(1, 'error: unable to open loose object: Permission denied'), answer(1, 'warning: y\nfatal: z'), answer(128), answer(255)]) expect(() => saidYes(['x'], no)).toThrow('Git gave no answer just now');
});
