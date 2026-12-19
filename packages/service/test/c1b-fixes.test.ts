// Step C1b (F-202 to F-209): the fix round for the C1 deep review (Codex X-1 to X-8). Each test is one reproduction from
// docs/reviews/2026-12-16-step-c1/codex-review.md (appendices B and C). Every test works in its own throw-away repo.
// Where a failure leaves a recovery message, the test EXECUTES the commands printed in that message and then proves the next apply works.
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { applyBatch, rollbackTo, previewRollback, readLedger, computeStatuses, effectiveValue } from '../src/index';
import { previewFix, fixFromSnapshot } from '../src/batch/fix';
import { finishCleanup, type CleanupScope } from '../src/batch/recovery';
import { makeRepo, gitPriv, typesChange, TYPES_PATH, closeIfStarted, type TestRepo } from './helpers';
import { makeRig, TYPES as API_TYPES, type Rig } from './api-helpers';

const repos: TestRepo[] = [];
const rigs: Rig[] = [];
const fresh = () => { const r = makeRepo(); repos.push(r); return r; };
afterEach(async () => { while (repos.length) repos.pop()!.cleanup(); while (rigs.length) await rigs.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const apply = (r: TestRepo, changes: Parameters<typeof applyBatch>[0]['changes'], testHooks?: unknown) =>
  applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes, summary: 's', ...(testHooks ? { testHooks } : {}) } as Parameters<typeof applyBatch>[0]);
const rollback = (r: TestRepo, target: string, testHooks?: unknown) =>
  rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target, ...(testHooks ? { testHooks } : {}) } as Parameters<typeof rollbackTo>[0]);
const tags = (r: TestRepo) => r.git('tag', '--list', 'studio/*').trim().split('\n').filter(Boolean);
const nothingStaged = (r: TestRepo) => r.git('diff', '--cached', '--name-only').trim() === '';
const lock = (r: TestRepo, rel: string) => { mkdirSync(dirname(join(r.root, rel)), { recursive: true }); writeFileSync(join(r.root, rel), ''); };
const unlock = (r: TestRepo, rel: string) => rmSync(join(r.root, rel), { force: true });
const nominalOf = (r: TestRepo, name: string) => Number(new RegExp(`<type name="${name}">[\\s\\S]*?<nominal>(\\d+)</nominal>`).exec(new TextDecoder().decode(r.read(TYPES_PATH)))![1]);
const caught = async (p: Promise<unknown>): Promise<any> => { try { await p; } catch (e) { return e; } throw new Error('expected the call to fail, but it succeeded'); };

/** Splits a printed command line into arguments, honouring "double quotes". */
const words = (line: string): string[] => [...line.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]!);
/** The commands a message prints: every line that starts with "git ". They are executed exactly as printed. */
const commandsIn = (message: string): string[][] => message.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('git ')).map((l) => words(l).slice(1));
const followMessage = (r: TestRepo, message: string) => {
  const cmds = commandsIn(message);
  expect(cmds.length, 'the message must print the commands to run, one per line, starting with "git "').toBeGreaterThan(0);
  for (const args of cmds) r.git(...args); // a command that fails here throws and fails the test
};
/** FR6: no Git command is printed any more; where a failure keeps its snapshot, "Fix this for me" (the failure's own record) finishes it. */
const fixIt = async (r: TestRepo, err: any) => {
  expect(err.recovery, 'the failure must carry a record for "Fix this for me"').toBeTruthy();
  expect(commandsIn(err.message)).toEqual([]);
  const o = { repoRoot: r.root, managedRoots: MANAGED };
  const p = await previewFix(o, err.recovery);
  await fixFromSnapshot(o, err.recovery, p.token);
};
const usable = (r: TestRepo) => {
  expect(nothingStaged(r)).toBe(true);
  expect(r.git('status', '--porcelain').trim()).toBe('');
};

describe('F-202 (X-1): a rollback is verified against the chosen point, not against itself', () => {
  const setup = async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    return r;
  };

  it('a types file changed on disk after the ledger record is staged: refused, never reported as verified; the other program\'s version of the file (and its staged copy) is kept and named (FR1, X-3, FR6)', async () => {
    const r = await setup();
    const head = r.git('rev-parse', 'HEAD');
    const err = await caught(rollback(r, 'studio/B-0001-before', { afterStage: () => { r.write(TYPES_PATH, 'unexpected'); r.git('add', '--', TYPES_PATH); } }));
    expect(err.code).toBe('snapshot-verify-failed');
    expect(err.message).toContain(TYPES_PATH);
    expect(err.message).not.toMatch(/^ {2}git /m);
    expect(r.git('rev-parse', 'HEAD')).toBe(head); // no commit was made
    expect(existsSync(join(r.root, 'studio/ledger/R-0001.json'))).toBe(false);
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before']); // everything else was put back, so the rollback's own snapshot is let go
    expect(Buffer.from(r.read(TYPES_PATH)).toString()).toBe('unexpected'); // theirs: left exactly as it is
    expect(r.git('show', ':' + TYPES_PATH)).toBe('unexpected'); // and so is their staged copy: Studio never wrote the owner's index
    r.git('restore', '--source=HEAD', '--staged', '--worktree', '--', TYPES_PATH); // the owner puts the file back
    expect((await apply(r, [typesChange(r, 'BetaItem', 30, 20, 'P-2')])).batch).toBe('B-0002');
  });

  it('an unrelated file staged by another program after the ledger record: the rollback still succeeds and commits only its own files; the file stays staged exactly as it was (FR6)', async () => {
    const r = await setup();
    const res = await rollback(r, 'studio/B-0001-before', { afterStage: () => { r.write('README.md', 'edited by someone else\n'); r.git('add', '--', 'README.md'); } });
    expect(res.restoreVerified).toBe(true);
    expect(r.git('show', '--name-only', '--format=', res.commit).trim().split('\n').sort()).toEqual([TYPES_PATH, 'studio/ledger/R-0001.json'].sort());
    expect(r.git('diff', '--cached', '--name-only').trim()).toBe('README.md');
    expect(r.git('show', ':README.md')).toBe('edited by someone else\n');
    expect(new TextDecoder().decode(r.read('README.md'))).toBe('edited by someone else\n');
  });

  it('a change that gets in on disk after the check and before the commit: the commit holds exactly the chosen point, the file is left as the other program made it, and the rollback is not reported as verified (FR6)', async () => {
    const r = await setup();
    const err = await caught(rollback(r, 'studio/B-0001-before', { beforeCommit: () => { r.write(TYPES_PATH, 'sneaked in'); r.git('add', '--', TYPES_PATH); } }));
    expect(err.code).toBe('external-change');
    expect(err.message).toContain(TYPES_PATH);
    expect(err.message).not.toMatch(/^ {2}git /m);
    expect(Buffer.from(r.read(TYPES_PATH)).toString()).toBe('sneaked in'); // not overwritten
    expect(tags(r)).toContain('studio/R-0001-after'); // the commit and its snapshots are kept
    expect(r.git('show', `HEAD:${TYPES_PATH}`)).not.toBe('sneaked in');
  });

  it('the owner staged a different copy of the types file while the rollback ran: the rollback succeeds and that staged copy stays staged, byte for byte (FR6, X-53)', async () => {
    const r = await setup();
    const res = await rollback(r, 'studio/B-0001-before', { afterStage: () => { const good = r.read(TYPES_PATH); r.write(TYPES_PATH, 'unexpected'); r.git('add', '--', TYPES_PATH); r.write(TYPES_PATH, good); } });
    expect(res.restoreVerified).toBe(true);
    expect(r.git('show', ':' + TYPES_PATH)).toBe('unexpected');
    expect(r.git('diff', '--cached', '--name-only').trim()).toBe(TYPES_PATH);
    expect(r.git('show', `HEAD:${TYPES_PATH}`)).not.toBe('unexpected'); // not in the commit
  });

  it('the ledger record is not in the commit (unstaged after staging): refused, so History never loses a rollback', async () => {
    const r = await setup();
    const head = r.git('rev-parse', 'HEAD');
    const err = await caught(rollback(r, 'studio/B-0001-before', { afterStage: (c: { indexFile: string }) => { gitPriv(r, c, 'reset', '-q', '--', 'studio/ledger/R-0001.json'); } }));
    expect(err.code).toBe('snapshot-verify-failed');
    expect(r.git('rev-parse', 'HEAD')).toBe(head);
    expect(nothingStaged(r)).toBe(true);
    expect(existsSync(join(r.root, 'studio/ledger/R-0001.json'))).toBe(false);
    expect((await apply(r, [typesChange(r, 'BetaItem', 30, 20, 'P-2')])).batch).toBe('B-0002'); // C1c (F-220): the next operation works
  });

  it('an unrelated file staged by another program just before the commit does not get into it, and stays staged (FR6)', async () => {
    const r = await setup();
    const res = await rollback(r, 'studio/B-0001-before', { beforeCommit: () => { r.write('README.md', 'sneaked in\n'); r.git('add', '--', 'README.md'); } });
    expect(res.restoreVerified).toBe(true);
    expect(r.git('show', '--name-only', '--format=', res.commit).trim().split('\n').sort()).toEqual([TYPES_PATH, 'studio/ledger/R-0001.json'].sort());
    expect(r.git('diff', '--cached', '--name-only').trim()).toBe('README.md');
    expect(r.git('show', ':README.md')).toBe('sneaked in\n');
  });
  it('something put into Studio\'s own staging area before the commit is refused and nothing is committed (the private index is checked)', async () => {
    const r = await setup(); const head = r.git('rev-parse', 'HEAD');
    const err = await caught(rollback(r, 'studio/B-0001-before', { beforeCommit: (c: { indexFile: string }) => { r.write('README.md', 'sneaked in\n'); gitPriv(r, c, 'add', '--', 'README.md'); } }));
    expect(err.code).toBe('snapshot-verify-failed');
    expect(r.git('rev-parse', 'HEAD')).toBe(head);
    expect(nothingStaged(r)).toBe(true);
  });

  it('a good rollback is still reported as verified', async () => {
    const r = await setup();
    const res = await rollback(r, 'studio/B-0001-before');
    expect(res.restoreVerified).toBe(true);
    expect(r.git('diff', '--name-only', 'studio/B-0001-before', 'HEAD', '--', 'server-copy').trim()).toBe('');
  });
});

describe('F-203 (X-2) and F-205 (X-4): a failed clean-up says exactly what is left, and its commands, followed literally, make Studio usable', () => {
  it('case A (FR6): the owner\'s index is locked while the rollback fails: Studio never needs it, so the clean-up is complete, the ledger record is not left behind, and nothing is printed', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    await apply(r, [typesChange(r, 'AlphaItem', 40, 25, 'P-2')]);
    const bytes = Array.from(r.read(TYPES_PATH));
    const head = r.git('rev-parse', 'HEAD');
    const err = await caught(rollback(r, 'studio/B-0001-after', { afterStage: () => { lock(r, '.git/index.lock'); throw new Error('stop'); } }));
    expect(err.message).toContain('stop');
    expect(err.code, err.message).not.toBe('restore-failed');
    expect(commandsIn(err.message)).toEqual([]);
    expect(readLedger(r.root).rollbacks).toEqual([]); // History must not show a rollback that never happened
    unlock(r, '.git/index.lock');
    usable(r);
    expect(r.git('rev-parse', 'HEAD')).toBe(head);
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before', 'studio/B-0002-after', 'studio/B-0002-before']);
    expect(Array.from(r.read(TYPES_PATH))).toEqual(bytes);
    expect((await apply(r, [typesChange(r, 'BetaItem', 30, 20, 'P-3')])).batch).toBe('B-0003');
    expect((await rollback(r, 'studio/B-0001-after')).id).toBe('R-0001');
  });

  it('case B: the commit exists, the "after" tag and taking the commit back both fail: the message names the commit, prints no command, and "Fix this for me" finishes it', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    await apply(r, [typesChange(r, 'AlphaItem', 40, 25, 'P-2')]);
    const bytes = Array.from(r.read(TYPES_PATH));
    const head = r.git('rev-parse', 'HEAD');
    lock(r, '.git/refs/tags/studio/R-0001-after.lock');
    const err = await caught(rollback(r, 'studio/B-0001-after', { beforeTagRetry: () => lock(r, '.git/refs/heads/main.lock') }));
    expect(err.code).toBe('restore-failed');
    expect(err.message).toMatch(/commit/);
    expect(err.message).toContain('studio/R-0001-before');
    expect(readLedger(r.root).rollbacks).toEqual([]);
    unlock(r, '.git/refs/tags/studio/R-0001-after.lock');
    unlock(r, '.git/refs/heads/main.lock');
    await fixIt(r, err);
    usable(r);
    expect(r.git('rev-parse', 'HEAD')).toBe(head);
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before', 'studio/B-0002-after', 'studio/B-0002-before']);
    expect(Array.from(r.read(TYPES_PATH))).toEqual(bytes);
    expect((await apply(r, [typesChange(r, 'BetaItem', 30, 20, 'P-3')])).batch).toBe('B-0003');
  });

  it('apply: the "before" tag cannot be deleted: the failure is reported (not ignored), and "Fix this for me" makes the next apply work', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    await apply(r, [typesChange(r, 'AlphaItem', 40, 25, 'P-2')]);
    const bytes = Array.from(r.read(TYPES_PATH));
    const err = await caught(apply(r, [typesChange(r, 'BetaItem', 50, 30, 'P-3')], { afterWrite: () => { lock(r, '.git/refs/tags/studio/B-0003-before.lock'); throw new Error('stop'); } }));
    expect(err.code).toBe('restore-failed');
    expect(err.message).toContain('stop');
    expect(err.message).toContain('studio/B-0003-before');
    expect(Array.from(r.read(TYPES_PATH))).toEqual(bytes); // the files were put back
    unlock(r, '.git/refs/tags/studio/B-0003-before.lock');
    await fixIt(r, err);
    usable(r);
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before', 'studio/B-0002-after', 'studio/B-0002-before']);
    expect((await apply(r, [typesChange(r, 'BetaItem', 50, 30, 'P-3')])).batch).toBe('B-0003');
  });

  it('rollback: the "before" tag cannot be deleted: the failure is reported, and "Fix this for me" makes the next rollback work', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    const bytes = Array.from(r.read(TYPES_PATH));
    const err = await caught(rollback(r, 'studio/B-0001-before', { afterStage: () => { lock(r, '.git/refs/tags/studio/R-0001-before.lock'); throw new Error('stop'); } }));
    expect(err.code).toBe('restore-failed');
    expect(err.message).toContain('stop');
    expect(err.message).toContain('studio/R-0001-before');
    expect(Array.from(r.read(TYPES_PATH))).toEqual(bytes);
    unlock(r, '.git/refs/tags/studio/R-0001-before.lock');
    await fixIt(r, err);
    usable(r);
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before']);
    expect((await rollback(r, 'studio/B-0001-before')).id).toBe('R-0001');
  });

  it('apply: the files cannot be put back: no command is printed, and "Fix this for me" puts them back', async () => {
    const r = fresh();
    const original = Array.from(r.read(TYPES_PATH));
    const tmpOf = (p: string) => join(dirname(p), `.${p.split('/').pop()}.studio-tmp`);
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], { afterWrite: (p: string) => { mkdirSync(join(r.root, tmpOf(p))); throw new Error('stop'); } }));
    expect(err.code).toBe('restore-failed');
    expect(Array.from(r.read(TYPES_PATH))).not.toEqual(original);
    rmSync(join(r.root, tmpOf(TYPES_PATH)), { recursive: true }); // the one step the owner does by hand: the blocking folder
    await fixIt(r, err);
    usable(r);
    expect(Array.from(r.read(TYPES_PATH))).toEqual(original);
    expect(tags(r)).toEqual([]);
    expect((await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')])).batch).toBe('B-0001');
  });
});

describe('F-203: when the commit cannot be taken back, the printed command finishes the batch', () => {
  it('the batch stays committed without its "after" tag, no command is printed, the owner\'s index is left alone until the next save finishes it, and the next apply works once the tag is given', async () => {
    const r = fresh();
    lock(r, '.git/refs/tags/studio/B-0001-after.lock');
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], { beforeTagRetry: () => lock(r, '.git/refs/heads/main.lock') }));
    expect(err.message).toMatch(/could not be undone/);
    const head = r.git('rev-parse', 'HEAD').trim();
    unlock(r, '.git/refs/tags/studio/B-0001-after.lock');
    unlock(r, '.git/refs/heads/main.lock');
    expect(commandsIn(err.message)).toEqual([]);
    r.git('tag', 'studio/B-0001-after', head); // what the owner (or whoever helps) does with the kept commit
    expect(r.git('rev-parse', 'studio/B-0001-after^{commit}').trim()).toBe(head);
    // FR7 (X-71): the failure did not write the owner's index; the next save finishes the recorded staging update first, then works
    expect((await apply(r, [typesChange(r, 'BetaItem', 30, 20, 'P-2')])).batch).toBe('B-0002');
    usable(r);
    expect(nominalOf(r, 'AlphaItem')).toBe(30);
  });
});

describe('F-206 (X-5): the message names a kept snapshot only if it was really made', () => {
  it('the "before" tag cannot be made: no files had changed, nothing is restored, no snapshot is claimed', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    lock(r, '.git/index.lock');
    lock(r, '.git/refs/tags/studio/R-0001-before.lock');
    const err = await caught(rollback(r, 'studio/B-0001-before'));
    unlock(r, '.git/index.lock');
    unlock(r, '.git/refs/tags/studio/R-0001-before.lock');
    expect(err.code).not.toBe('restore-failed');
    expect(err.message).not.toContain('kept the snapshot');
    expect(err.message).toMatch(/no files were changed/i);
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before']);
    usable(r);
    expect((await rollback(r, 'studio/B-0001-before')).id).toBe('R-0001');
  });
  it('the same for an apply whose "before" tag cannot be made', async () => {
    const r = fresh();
    lock(r, '.git/refs/tags/studio/B-0001-before.lock');
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]));
    unlock(r, '.git/refs/tags/studio/B-0001-before.lock');
    expect(err.code).not.toBe('restore-failed');
    expect(err.message).toMatch(/no files were changed/i);
    usable(r);
    expect((await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')])).batch).toBe('B-0001');
  });
});

describe('F-204 (X-3): a missing snapshot tag never gives a wrong value', () => {
  const twoThenRollback = async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    await apply(r, [typesChange(r, 'AlphaItem', 40, 25, 'P-2')]);
    await rollback(r, 'studio/B-0001-after');
    return r;
  };
  it('case A: the rollback\'s own "after" tag is missing: its commit is found again from the ledger record, and History agrees with the file', async () => {
    const r = await twoThenRollback();
    r.git('tag', '-d', 'studio/R-0001-after');
    expect(nominalOf(r, 'AlphaItem')).toBe(30);
    const l = readLedger(r.root);
    expect(effectiveValue(l, TYPES_PATH, 'AlphaItem', 'nominal')).toBe('30');
    expect(computeStatuses(l).find((s) => s.entry.batch === 'B-0002' && s.entry.field === 'nominal')!.status).toBe('rolled back');
  });
  it('case B: a batch\'s "after" tag is missing across a rollback: History agrees with the file (40, not 30)', async () => {
    const r = await twoThenRollback();
    r.git('tag', '-d', 'studio/B-0002-after');
    await rollback(r, 'studio/R-0001-before'); // back to the state that contains B-0002
    expect(nominalOf(r, 'AlphaItem')).toBe(40);
    const l = readLedger(r.root);
    expect(effectiveValue(l, TYPES_PATH, 'AlphaItem', 'nominal')).toBe('40');
    expect(computeStatuses(l).find((s) => s.entry.batch === 'B-0002' && s.entry.field === 'nominal')!.status).toBe('in effect');
  });
  it('case C: a batch whose "after" tag is missing is still placed correctly when the target is from before it', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    await apply(r, [typesChange(r, 'AlphaItem', 40, 25, 'P-2')]);
    r.git('tag', '-d', 'studio/B-0002-after');
    const p = await previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-after' });
    expect(p.undone.map((u) => u.batch)).toEqual(['B-0002']); // B-0002 is in effect now, and was not at the target
    expect(p.nothingToDo).toBe(false);
  });
  it('when the commit cannot be found any other way the status is "unavailable", no value is invented, and no rollback preview is built', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    const rec = JSON.parse(new TextDecoder().decode(r.read('studio/ledger/B-0001.json')));
    rec.batch = 'B-0002'; rec.tags = { before: 'studio/B-0002-before', after: 'studio/B-0002-after' }; rec.entries.forEach((e: any) => { e.batch = 'B-0002'; e.newValue = '99'; });
    r.write('studio/ledger/B-0002.json', JSON.stringify(rec)); // a record that was never committed and whose tags are gone
    const l = readLedger(r.root);
    expect(computeStatuses(l).every((s) => s.status === 'unavailable')).toBe(true);
    expect(() => effectiveValue(l, TYPES_PATH, 'AlphaItem', 'nominal')).toThrow(/unavailable/i);
    await expect(previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' })).rejects.toMatchObject({ code: 'history-unavailable' });
    await expect(rollback(r, 'studio/B-0001-before')).rejects.toMatchObject({ code: 'history-unavailable' });
  });
});

describe('F-208 (X-7): a rollback target that cannot be a snapshot name is refused before any Git call', () => {
  const NOWHERE = join(tmpdir(), 'studio-c1b-no-such-repo'); // if any Git call were made first, the error would be "not a Git repository"
  const targets: [string, string][] = [['a NUL', 'studio/B-0001\0-before'], ['longer than 500 characters', 'x'.repeat(501)], ['140,000 characters (Codex X-7)', 'x'.repeat(140000)], ['empty', '']];
  for (const [label, target] of targets) {
    it(`${label}: previewRollback and rollbackTo refuse with bad-target`, async () => {
      await expect(previewRollback({ repoRoot: NOWHERE, managedRoots: MANAGED, target })).rejects.toMatchObject({ code: 'bad-target' });
      await expect(rollbackTo({ repoRoot: NOWHERE, managedRoots: MANAGED, target })).rejects.toMatchObject({ code: 'bad-target' });
    });
  }
  it('a normal long snapshot name is still accepted up to the limit', async () => {
    const r = fresh();
    await expect(previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'x'.repeat(500) })).rejects.toMatchObject({ code: 'bad-target', message: expect.stringContaining('is not a known snapshot') });
  });
  for (const [label, target] of targets) {
    it(`${label}: both endpoints answer 400 with a plain message`, async () => {
      const g = await makeRig(); rigs.push(g);
      for (const path of ['/api/rollbacks/preview', '/api/rollbacks']) {
        const res = await g.post(path, { target });
        expect(res.status, `${path} with ${label}`).toBe(400);
        expect(typeof res.body.error.message).toBe('string');
      }
      expect(API_TYPES).toBeTruthy();
    });
  }
});

describe('F-209 (X-8): a missing fixture shows only the fixture error', () => {
  it('closing a service that was never started does nothing and does not throw', async () => {
    await expect(closeIfStarted(undefined)).resolves.toBeUndefined();
    let closed = 0;
    await closeIfStarted({ close: async () => { closed++; } });
    expect(closed).toBe(1);
  });
});

describe('F-203: the clean-up reads back every kind of leftover (recovery.ts, one leftover at a time)', () => {
  const LEDGER = 'studio/ledger/R-0001.json';
  const scopeFor = (r: TestRepo): CleanupScope => ({
    repoRoot: r.root, kind: 'rollback', id: 'R-0001', tags: { before: 'studio/R-0001-before', after: 'studio/R-0001-after' },
    paths: MANAGED, ledgerRel: LEDGER, preHead: r.git('rev-parse', 'HEAD').trim(), made: '',
  });
  const withBeforeTag = (r: TestRepo) => r.git('tag', 'studio/R-0001-before', 'HEAD');

  it('nothing left: the snapshot tags are deleted and no error is thrown', async () => {
    const r = fresh(); withBeforeTag(r);
    await expect(finishCleanup(scopeFor(r), new Error('stop'), false)).resolves.toEqual([]); // C1c: it now returns the untracked files it found (none)
    expect(tags(r)).toEqual([]);
  });
  it('a ledger record only in the owner\'s index is not Studio\'s business (FR6): not reported, not unstaged, and the clean-up still finishes', async () => {
    const r = fresh(); withBeforeTag(r); r.write('README.md', 'edited\n'); r.git('add', '--', 'README.md');
    await expect(finishCleanup(scopeFor(r), new Error('stop'), false)).resolves.toEqual([]);
    expect(r.git('show', ':README.md')).toBe('edited\n'); // still staged, exactly as the owner left it
    expect(tags(r)).toEqual([]);
  });
  it('only the ledger record file is left on disk: named, no command is printed, the snapshot is kept', async () => {
    const r = fresh(); withBeforeTag(r); r.write(LEDGER, '{}\n');
    const err = await caught(finishCleanup(scopeFor(r), new Error('stop'), false));
    expect(err.message).toContain(`the record file ${LEDGER} is still on disk`);
    expect(commandsIn(err.message)).toEqual([]);
    expect(tags(r)).toEqual(['studio/R-0001-before']);
    rmSync(join(r.root, LEDGER)); // the owner deletes it
    await expect(finishCleanup(scopeFor(r), new Error('stop'), false)).resolves.toEqual([]);
    usable(r); expect(tags(r)).toEqual([]);
  });
  it('only a commit of the run is left on top: named, no command is printed, the snapshot is kept', async () => {
    const r = fresh(); withBeforeTag(r); const start = r.git('rev-parse', 'HEAD').trim(); const scope = scopeFor(r);
    r.git('commit', '-q', '--allow-empty', '-m', 'the rollback commit');
    const err = await caught(finishCleanup(scope, new Error('stop'), false));
    expect(err.message).toMatch(/still holds the commit/);
    expect(commandsIn(err.message)).toEqual([]);
    expect(tags(r)).toEqual(['studio/R-0001-before']);
    expect(r.git('rev-parse', 'HEAD').trim()).not.toBe(start); // Studio did not move anything
  });
  it('history moved: nothing is changed, no command is printed that could undo someone else\'s work', async () => {
    const r = fresh(); withBeforeTag(r); const scope = scopeFor(r);
    r.git('commit', '-q', '--allow-empty', '-m', 'someone else');
    const err = await caught(finishCleanup(scope, new Error('stop'), true));
    expect(err.message).toMatch(/history has moved/i);
    expect(commandsIn(err.message)).toEqual([]);
    expect(tags(r)).toEqual(['studio/R-0001-before']);
  });
});
