// F-695: a file or folder that got other capitals, and a restore to before that. To Windows the old and the new name are one file; to Git they are two. On a disk that keeps them apart (Linux) every one of
// these restores worked already: what the repair is for is seen on GitHub's Windows. SYNTHETIC files only, each test in its own throw-away folder.
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseTypes, planTypesChanges } from '@studio/core';
import { applyBatch, fixFromSnapshot, previewFix, rollbackTo, type FailureRecord } from '../src/index';
import { makeRig, rollBack, type Rig } from './api-helpers';
import { makeRepo, sha, typesFixture, type TestRepo } from './helpers';
import { step } from './step-mocks';
import { cleanUp, offered, press, startOn, status, stoppedAt } from './stopping';

vi.mock('node:child_process', async (original) => (await import('./step-mocks')).childProcessWithSteps(original));
vi.mock('node:fs/promises', async (original) => (await import('./step-mocks')).fsWithSteps(original));

const repos: TestRepo[] = []; let rig: Rig | undefined;
afterEach(async () => { await cleanUp(); while (repos.length) repos.pop()!.cleanup(); await rig?.cleanup(); rig = undefined; });
const ROOTS = ['server-copy']; const text = (r: Pick<TestRepo, 'read'>, p: string) => Buffer.from(r.read(p)).toString('utf8');
type Hooks = NonNullable<Parameters<typeof rollbackTo>[0]['testHooks']>;
const save = (r: TestRepo, path: string, nominal: number) => {
  const buf = r.read(path); const plan = planTypesChanges(parseTypes(buf), [{ name: 'AlphaItem', nominal, min: 1 }]);
  return applyBatch({ repoRoot: r.root, managedRoots: ROOTS, summary: 's', changes: [{ path, baseSha256: sha(buf), edits: plan.edits, entries: plan.items.filter((i) => i.status === 'planned').map((i) => ({ item: i.name, field: i.field, oldValue: String(i.before), newValue: String(i.after), proposal: 'P-1', source: 'arithmetic' as const })) }] });
};
const restore = (r: TestRepo, target: string, testHooks?: Hooks) => rollbackTo({ repoRoot: r.root, managedRoots: ROOTS, target, ...(testHooks ? { testHooks } : {}) });
const caught = async (p: Promise<unknown>): Promise<any> => p.then(() => { throw new Error('it should have failed'); }, (e) => e);
/** Are two names that differ in capitals one file here, as on Windows? */
const oneName = (root: string) => existsSync(join(root, 'SERVER-COPY'));
/** The names as they are on the disk, letter by letter. */
const onDisk = (root: string, at = 'server-copy'): string[] => readdirSync(join(root, at), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? onDisk(root, `${at}/${e.name}`) : [`${at}/${e.name}`])).sort();
const inGit = (git: (...a: string[]) => string) => git('ls-files', '-z', '--', 'server-copy').split('\0').filter(Boolean).sort();
/** Renames it on the disk, and has Git hold the new name: a plain `git add` on Windows keeps the old one. */
async function rename(r: Pick<TestRepo, 'root' | 'git'>, from: string, to: string): Promise<void> {
  for (let left = 30; ; left--) try { renameSync(join(r.root, from), join(r.root, to)); break; } catch (e) { if (!left || !['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e; await new Promise((t) => setTimeout(t, 100)); } // a virus scanner can hold it for a moment
  r.git('rm', '-r', '-q', '--cached', '--', from); r.git('add', '-A'); r.git('commit', '-q', '-m', 'other capitals');
}

const SAID = (git: string, now: string) => `The capitals of a name are not as Git has them: ${git} is called "${now}" on the disk. To Windows that is the same name, and what is in the files is right. Rename it to the capitals Git has before you save a change there.`;
const MOD = 'server-copy/mods/Demo Gear'; const FILE = `${MOD}/types.xml`; const MANY = 45; // more files than Studio gives Git at once
const CASES = [['a file', FILE], ['the folder of a mod', MOD], ['the folder of all mods', 'server-copy/mods']] as const;
/** Two saves, and then other capitals; `later`: and a save after that. */
async function renamed(what: string, how: 'capitals' | 'small letters', later: boolean, more = 2, added = false) {
  const cap = (p: string, f: (s: string) => string) => posix.join(posix.dirname(p), f(posix.basename(p)));
  // to small letters: it starts in capitals
  const was = how === 'capitals' ? what : cap(what, (s) => s.toUpperCase()); const will = how === 'capitals' ? cap(what, (s) => s.toUpperCase()) : cap(what, (s) => s.toLowerCase());
  const at = (now: string) => now + FILE.slice(what.length);
  const files: Record<string, Uint8Array> = { 'server-copy/mpmissions/a.map/db/types.xml': typesFixture(), [at(was)]: typesFixture() };
  for (let i = 0; i < more; i++) files[posix.join(posix.dirname(at(was)), `more/File ${i}.xml`)] = new TextEncoder().encode(`<types><!-- ${i} --></types>`);
  const r = makeRepo({ files }); repos.push(r);
  await save(r, at(was), 20); await save(r, at(was), 30); const names = onDisk(r.root); const back = text(r, at(was)); await rename(r, was, will); if (later) await save(r, at(will), 40);
  if (added) { r.write(posix.join(posix.dirname(at(will)), 'added.xml'), '<types></types>'); rmSync(join(r.root, posix.dirname(at(will)), 'more/File 1.xml')); r.git('add', '-A'); r.git('commit', '-q', '-m', 'the mod got a new version'); }
  return { r, old: at(was), now: at(will), names, back };
}

describe('F-695: a restore to before a file or folder got other capitals', () => {
  for (const [name, what] of CASES) for (const how of ['capitals', 'small letters'] as const) for (const then of what === MOD ? ['', ', with a save after it', ', and then one file was added and one went'] : [', with a save after it']) {
    it(`${name}, to ${how}${then}`, { timeout: 180_000 }, async () => {
      const later = then !== '';
      const { r, old, now, names, back } = await renamed(what, how, later, then.endsWith('save after it') && what === MOD ? MANY : 2, then.endsWith('went')); const bytes = text(r, now);
      const done = await restore(r, 'studio/B-0002-after'); expect(done.restoreVerified).toBe(true); expect(done.stagingNote).toBeUndefined(); expect(done.capitals).toBeUndefined();
      expect(text(r, old)).toBe(back); expect(onDisk(r.root)).toEqual(names); expect(inGit(r.git)).toEqual(names); expect(status(r)).toBe('');
      const between = inGit(r.git); // back again, to before that restore: the other way round
      const again = await restore(r, `studio/${done.id}-before`); expect(again.restoreVerified).toBe(true); expect(onDisk(r.root)).toEqual(inGit(r.git)); expect(inGit(r.git)).not.toEqual(between); expect(text(r, now)).toBe(bytes); expect((await restore(r, 'studio/B-0002-after')).restoreVerified).toBe(true);
      expect((await save(r, old, 50)).batch).toBe(later ? 'B-0004' : 'B-0003'); // and Studio can go on with it
      expect((await restore(r, 'studio/B-0001-before')).restoreVerified).toBe(true); expect(text(r, old)).toContain('<nominal>15<');
    });
  }

  it('what something else changed in it after the check still stops the restore, and stays', async () => {
    const { r, now } = await renamed(MOD, 'capitals', true); const names = onDisk(r.root); const mine = text(r, now).replace('<nominal>40<', '<nominal>41<');
    const e = await caught(restore(r, 'studio/B-0002-after', { beforeStart: () => r.write(now, mine) }));
    expect(e.code).toBe('external-change'); expect(e.message).toBe(`${now} was changed by something else after Studio checked the files, so Studio did not replace it and left it exactly as it is. Nothing was restored. Look at the file, then restore again.`);
    expect(text(r, now)).toBe(mine); expect(onDisk(r.root)).toEqual(names);
  });

  for (const later of [false, true]) for (const at of later ? ['afterRestore', 'afterStage', 'beforeCommit', 'the last snapshot'] as const : ['afterRestore', 'the last snapshot'] as const) it(`a restore that fails at ${at} is put back${later ? '' : ', when only the capitals differ'}`, async () => {
    const { r, old, now, back } = await renamed(MOD, 'capitals', later); const held = inGit(r.git); const bytes = text(r, now); const head = r.git('rev-parse', 'HEAD'); const tags = r.git('tag', '--list');
    const lock = join(r.root, '.git/refs/tags/studio/R-0001-after.lock'); const last = at === 'the last snapshot'; if (last) { mkdirSync(dirname(lock), { recursive: true }); writeFileSync(lock, ''); }
    const e = await caught(restore(r, 'studio/B-0002-after', last ? undefined : { [at]: () => { throw new Error('stopped by the test'); } })); if (last) rmSync(lock);
    expect(e.code, e.message).toBe('git-failed'); expect(e.message).toContain('Nothing was restored: Studio put back everything it had changed.'); const disk = onDisk(r.root);
    // on a disk that ignores capitals the folder can keep the ones of the chosen point: then that is said, and what to do
    if (disk.join() === held.join()) expect(e.message).toMatch(/everything it had changed\.$/); else { expect(disk.map((x) => x.toLowerCase()).sort()).toEqual(held.map((x) => x.toLowerCase()).sort()); expect(e.capitals).toBe(SAID('server-copy/mods/DEMO GEAR', 'Demo Gear')); expect(e.message.endsWith(` ${e.capitals}`)).toBe(true); }
    expect(text(r, now)).toBe(bytes); expect(inGit(r.git)).toEqual(held); expect(status(r)).toBe(''); expect(r.git('rev-parse', 'HEAD')).toBe(head); expect(r.git('tag', '--list')).toBe(tags);
    expect((await restore(r, 'studio/B-0002-after')).restoreVerified).toBe(true); expect(text(r, old)).toBe(back);
  });

  it('a file that something else changed while the restore ran is not touched when it is put back', async () => {
    const { r, old } = await renamed(FILE, 'capitals', true); const theirs = '<types><!-- theirs --></types>';
    const e = await caught(restore(r, 'studio/B-0002-after', { afterStage: () => { r.write(old, theirs); throw new Error('stopped by the test'); } }));
    expect(e.message).toMatch(/changed by something else while Studio was working, so Studio left it exactly as it is|Studio did not touch them/); expect(text(r, old)).toBe(theirs);
  });

  it('one that cannot be put back is finished by "Fix this for me"', async () => {
    const { r, now } = await renamed(MOD, 'capitals', true); const bytes = text(r, now); const held = inGit(r.git); const inTheWay = join(r.root, dirname(now), `.${posix.basename(now)}.studio-tmp`);
    const e = await caught(restore(r, 'studio/B-0002-after', { afterStage: () => { mkdirSync(inTheWay, { recursive: true }); throw new Error('stopped by the test'); } })); expect(e.code, e.message).toBe('restore-failed'); expect(e.recovery).toBeDefined();
    rmSync(inTheWay, { recursive: true }); const o = { repoRoot: r.root, managedRoots: ROOTS }; const see = await previewFix(o, e.recovery); expect(see.conflicts).toEqual([]); const done = await fixFromSnapshot(o, e.recovery, see.token); expect(done.capitals).toBe(oneName(r.root) ? SAID('server-copy/mods/DEMO GEAR', 'Demo Gear') : undefined);
    expect(text(r, now)).toBe(bytes); expect(inGit(r.git)).toEqual(held); expect(status(r)).toBe(''); expect((await restore(r, 'studio/B-0002-after')).restoreVerified).toBe(true);
  });

  it('"Fix this for me" also puts Git\'s own list right, under both names', async () => {
    const { r, now } = await renamed(MOD, 'capitals', true); const bytes = text(r, now); const held = inGit(r.git); let note: FailureRecord | undefined;
    await rollbackTo({ repoRoot: r.root, managedRoots: ROOTS, target: 'studio/B-0002-after', keepNote: (n) => { note = n; } }); expect(inGit(r.git)).not.toEqual(held); // as if Studio could not write down any more that this one is complete
    const o = { repoRoot: r.root, managedRoots: ROOTS }; await fixFromSnapshot(o, note!, (await previewFix(o, note!)).token);
    expect(text(r, now)).toBe(bytes); expect(inGit(r.git)).toEqual(held); expect(status(r)).toBe('');
  });
});

describe('F-695: what is left when Windows does not let go', () => {
  it('a folder that cannot be emptied keeps its capitals: the restore works, and says so', async () => {
    const { r, old, names, back } = await renamed(MOD, 'capitals', true); mkdirSync(join(r.root, 'server-copy/mods/DEMO GEAR/empty')); // Git does not see an empty folder
    const done = await restore(r, 'studio/B-0002-after'); expect(done.restoreVerified).toBe(true); expect(text(r, old)).toBe(back); expect(inGit(r.git)).toEqual(names);
    expect(done.capitals).toBe(oneName(r.root) ? SAID(MOD, 'DEMO GEAR') : undefined);
  });
  it('a file that Git could not take away under its old name is written over, and never called changed by something else', async () => {
    const { r, old, now, back } = await renamed(FILE, 'capitals', true); const bytes = text(r, now); let first = true;
    step.at = (name) => { if (first && name.startsWith('after git restore')) { first = false; expect(existsSync(join(r.root, now))).toBe(false); r.write(now, bytes); } }; // as if it had never gone
    const done = await restore(r, 'studio/B-0002-after').then((x) => x, (e) => e); step.at = null; expect(first).toBe(false);
    if (oneName(r.root)) { expect(done.restoreVerified, done.message).toBe(true); expect(text(r, old)).toBe(back); }
    else { expect(done.message).not.toContain('changed by something else'); expect(text(r, now)).toBe(bytes); } // two files here: the old one is still there, so the restore is put back
  });
  it('a restore that another program stops by holding a file says which capitals are left', async () => {
    rig = await makeRig(); const T = 'server-copy/mpmissions/empty.deerisle/db/types.xml'; const p = await rig.post('/api/proposals', { kind: 'types', file: T, name: 'Ratio', nominal: 20 }); await rig.post(`/api/proposals/${p.body.id}/approve`, { revision: p.body.revision }); await rig.post('/api/batches', { proposalIds: [p.body.id] });
    await rename(rig.repo, 'server-copy/mpmissions/empty.deerisle', 'server-copy/mpmissions/EMPTY.DEERISLE');
    step.at = (name) => { if (name.startsWith('before git write-tree')) { step.at = null; throw new Error("error: unable to create file server-copy/mods/held.xml: Permission denied"); } };
    const b = await rollBack(rig.post, 'studio/B-0001-after'); step.at = null; expect(b.status, JSON.stringify(b.body)).toBe(409); expect(b.body.error.code).toBe('file-in-use');
    if (oneName(rig.repo.root)) expect(b.body.error.message).toMatch(/Nothing was restored\. Close .* then restore again\. The capitals of a name are not as Git has them: server-copy\/mpmissions\/EMPTY\.DEERISLE is called "empty\.deerisle" on the disk\./); else expect(b.body.error.message).toMatch(/Nothing was restored or changed\. .* then restore again\.$/);
  });
});

describe('F-695: Studio is stopped dead in such a restore', () => {
  for (const later of [false, true]) it(`at every step Studio carries on, or one press of "Fix this for me" puts it right${later ? '' : ', when only the capitals differ'}`, { timeout: 600_000 }, async () => {
    rig = await makeRig(); const was = 'server-copy/mpmissions/empty.deerisle'; const T = `${was}/db/types.xml`; const will = 'server-copy/mpmissions/EMPTY.DEERISLE'; const NOW = `${will}/db/types.xml`;
    const nominal = async (file: string, n: number) => { const p = await rig!.post('/api/proposals', { kind: 'types', file, name: 'Ratio', nominal: n }); expect(p.status, JSON.stringify(p.body)).toBe(201); await rig!.post(`/api/proposals/${p.body.id}/approve`, { revision: p.body.revision }); expect((await rig!.post('/api/batches', { proposalIds: [p.body.id] })).status).toBe(201); };
    await nominal(T, 20); const after = text(rig.repo, T); await rename(rig.repo, was, will); if (later) await nominal(NOW, 40); const before = text(rig.repo, NOW); expect(before === after).toBe(!later);
    const shots = await stoppedAt(rig, async () => { const b = await rollBack(rig!.post, 'studio/B-0001-after'); expect(b.status, JSON.stringify(b.body)).toBe(201); }); expect(text(rig.repo, T)).toBe(after);
    const tried = new Set<string>();
    for (const shot of shots) {
      let how = 'put back'; const s = await startOn(shot.dir); const found = await offered(s); const done = s.git('ls-files', '--', T).trim() !== '' || s.git('ls-tree', '-r', '--name-only', 'HEAD', '--', T).trim() !== '';
      if (found.length) { const p = await press(s, found[0]!.uid); expect(p.status, `${shot.name}: ${JSON.stringify(p.body)}`).toBe(200); expect(p.body.leftovers, shot.name).toEqual([]); expect(await offered(s), shot.name).toEqual([]); expect(s.read(NOW), shot.name).toBe(before); expect(status(s), shot.name).toBe(''); }
      else if (done) { expect(s.read(T), shot.name).toBe(after); how = 'finished'; } else { expect(s.read(NOW), shot.name).toBe(before); expect(status(s), shot.name).toBe(''); how = 'nothing changed'; }
      if (!tried.has(how)) { const again = await rollBack(s.post, 'studio/B-0001-before'); expect(again.status, `${shot.name}: ${JSON.stringify(again.body)}`).toBe(201); expect(status(s), shot.name).toBe(''); }
      tried.add(how); await s.stop();
    }
    expect([...tried].sort()).toEqual(['finished', 'nothing changed', 'put back']);
  });
});
