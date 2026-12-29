// X1: a copy that cannot be written (disk full, antivirus) is said as such, not as a Git fault, and leaves nothing behind. SYNTHETIC files.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const block = vi.hoisted(() => ({ on: false, spoil: false, rename: false, half: false as false | true | 'none' | 'denied', markedFirst: null as boolean | null, noDelete: false, deletes: [] as string[][], meanwhile: null as null | ((part: string) => void), look: null as null | ((path: string) => string | null) }));
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>();
  return { ...real,
    readFile: async (path: string, ...rest: unknown[]) => { const b = await (real.readFile as any)(path, ...rest); return block.spoil && /E-\d{4}\.part/.test(String(path)) ? Buffer.concat([b, Buffer.from('x')]) : b; },
    readdir: (path: string, ...rest: unknown[]) => { const code = block.look?.(String(path).replaceAll('\\', '/')); return code ? Promise.reject(Object.assign(new Error(code), { code })) : (real.readdir as any)(path, ...rest); },
    rename: async (from: string, to: string) => {
      if (/E-\d{4}\.part$/.test(String(from))) {
        block.markedFirst = existsSync(join(String(from), '../../../.git/refs/tags/studio-export', `${String(to).slice(-6)}-made`));
        if (block.rename) throw Object.assign(new Error('EIO: i/o error, rename'), { code: 'EIO' });
      }
      return real.rename(from, to);
    },
    open: (path: string, ...rest: unknown[]) => { const part = /^.*E-\d{4}\.part/.exec(String(path))?.[0]; if (part && block.meanwhile) { const f = block.meanwhile; block.meanwhile = null; f(part); } return (block.on && /E-\d{4}\.part/.test(String(path)) ? Promise.reject(Object.assign(new Error('ENOSPC: no space left on device, open'), { code: 'ENOSPC' })) : (real.open as any)(path, ...rest)); } };
});
vi.mock('../src/batch/git', async (original) => {
  const real = await original<typeof import('../src/batch/git')>();
  return { ...real,
    gitText: (root: string, args: string[]) => (block.half === 'none' && args[0] === 'for-each-ref' && args[1] === '--format=%(objectname)' ? Promise.reject(new Error('no answer')) : real.gitText(root, args)),
    git: async (root: string, args: string[], opts: Parameters<typeof real.git>[2] = {}) => {
      if (args[0] === 'update-ref' && args[1] === '-d' && args[2]!.includes('studio-export')) { block.deletes.push(args.slice(2)); if (block.noDelete) throw new Error('spawn EPERM'); }
      if (!block.half || !opts.input?.startsWith('create ')) return real.git(root, args, opts);
      if (block.half === 'none') throw new Error('nothing was written');
      if (block.half === 'denied') throw new BatchError('git-failed', `git update-ref --stdin failed: fatal: cannot lock ref 'refs/x': Unable to create '${join(root, '.git', 'x.lock')}': Permission denied`);
      await real.git(root, args, { ...opts, input: opts.input.split('\n')[0] + '\n' }); throw new Error('unable to rename the second file');
    } };
});
import { makeRig, TYPES, type Rig } from './api-helpers';
import { BatchError } from '../src/batch/errors';
import { lastCheck } from '../src/api/last-check';

let rig: Rig;
afterEach(async () => { Object.assign(block, { on: false, spoil: false, rename: false, half: false, markedFirst: null, noDelete: false, deletes: [], meanwhile: null, look: null }); await rig?.cleanup(); });

describe('POST /api/export when a file cannot be written', () => {
  it('names the disk and antivirus, not Git; no folder and no mark stay behind; the next try works', async () => {
    rig = await makeRig();
    const p = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    await rig.post(`/api/proposals/${p.id}/approve`, {}); await rig.post('/api/batches', { proposalIds: [p.id] });
    const token = (await rig.get('/api/export')).body.token;
    block.on = true;
    const r = await rig.post('/api/export', { token });
    expect(r.status).toBe(500);
    expect(r.body.error.code).toBe('export-failed');
    expect(JSON.stringify(r.body)).toMatch(/ENOSPC.*Your working copy was not changed.*disk is not full.*antivirus/);
    expect(JSON.stringify(r.body)).not.toContain('git cat-file');
    expect(readdirSync(join(rig.repo.root, 'studio', 'export')).filter((f) => f.startsWith('E-'))).toEqual([]);
    expect(rig.repo.git('tag', '-l', 'studio-export/*').trim()).toBe('');
    block.on = false;
    expect((await rig.post('/api/export', { token })).status).toBe(201);
  });
  it('a copy that does not read back the same is never called made (R-6)', async () => {
    rig = await makeRig();
    const p = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    await rig.post(`/api/proposals/${p.id}/approve`, {}); await rig.post('/api/batches', { proposalIds: [p.id] });
    const token = (await rig.get('/api/export')).body.token;
    block.spoil = true;
    const r = await rig.post('/api/export', { token });
    expect(r.body.error).toMatchObject({ code: 'export-failed', message: expect.stringContaining('not the same when it was read back') });
    expect(readdirSync(join(rig.repo.root, 'studio', 'export')).filter((f) => f.startsWith('E-'))).toEqual([]);
  });
  it('the whole folder is looked at before it gets its name: something else in it, or a save meanwhile, and there is no folder', async () => {
    rig = await makeRig();
    const p = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    await rig.post(`/api/proposals/${p.id}/approve`, {}); await rig.post('/api/batches', { proposalIds: [p.id] });
    const token = (await rig.get('/api/export')).body.token; const none = () => { expect(readdirSync(join(rig.repo.root, 'studio', 'export')).filter((f) => f.startsWith('E-'))).toEqual([]); expect(rig.repo.git('tag', '-l', 'studio-export/*').trim()).toBe(''); };
    block.meanwhile = (part) => writeFileSync(join(part, 'stranger.xml'), 'x');
    expect((await rig.post('/api/export', { token })).body.error).toMatchObject({ code: 'export-failed', message: expect.stringContaining('stranger.xml was not put there by Studio') }); none();
    block.meanwhile = () => { rig.repo.git('commit', '-q', '--allow-empty', '-m', 'meanwhile'); };
    expect((await rig.post('/api/export', { token })).body.error).toMatchObject({ code: 'plan-changed', message: expect.stringContaining('Something was saved while the folder was being made') }); none();
    expect((await rig.post('/api/export', { token: (await rig.get('/api/export')).body.token })).status).toBe(201);
  });
  it('the last check needs the whole working copy: a folder that is held for a moment is looked at again, and one that is gone meanwhile is no answer', async () => {
    rig = await makeRig(); const o = { repoRoot: rig.repo.root, workDir: 'server-copy', head: rig.repo.git('rev-parse', 'HEAD').trim(), since: null, files: [], server: new Map(), looked: new Set<string>() }; const at = `/${TYPES.split('/').slice(0, -1).join('/')}`;
    let n = 0; block.look = (p) => (p.endsWith(at) && n++ < 2 ? 'EBUSY' : null); expect(await lastCheck(o)).toEqual([]); expect(n).toBe(3);
    for (const code of ['ENOENT', 'EPERM']) { block.look = (p) => (p.endsWith(at) ? code : null); await expect(lastCheck(o)).rejects.toMatchObject({ code: 'external-change', message: expect.stringContaining(`(${code}). Nothing was changed.`) }); }
    block.look = (p) => (p.endsWith('/server-copy') ? 'ENOENT' : null); expect(await lastCheck(o)).toEqual([]);
  });
  it('the folder is written down in Git before it gets its own name, so a crash leaves no folder Studio does not know; a failed rename leaves neither (review S-2)', async () => {
    rig = await makeRig();
    const p = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    await rig.post(`/api/proposals/${p.id}/approve`, {}); await rig.post('/api/batches', { proposalIds: [p.id] });
    const token = (await rig.get('/api/export')).body.token;
    block.rename = true;
    expect((await rig.post('/api/export', { token })).body.error.code).toBe('export-failed');
    expect(block.markedFirst).toBe(true);
    expect(readdirSync(join(rig.repo.root, 'studio', 'export')).filter((f) => f.startsWith('E-'))).toEqual([]);
    expect(rig.repo.git('for-each-ref', 'refs/tags/studio-export', 'refs/studio-export').trim()).toBe('');
    block.rename = false;
    expect((await rig.post('/api/export', { token })).body.latest).toMatchObject({ id: 'E-0001', state: 'complete' });
  });
  it('the clean-up names its own marks only, and finishes also when Git cannot remove them: Studio then asks about that folder (re-check T-3, T-5)', async () => {
    rig = await makeRig();
    const p = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    await rig.post(`/api/proposals/${p.id}/approve`, {}); await rig.post('/api/batches', { proposalIds: [p.id] });
    const token = (await rig.get('/api/export')).body.token;
    Object.assign(block, { rename: true, noDelete: true });
    expect((await rig.post('/api/export', { token })).body.error).toMatchObject({ code: 'export-failed', message: expect.stringContaining('antivirus') });
    const own = rig.repo.git('rev-parse', 'refs/tags/studio-export/E-0001-made').trim();
    expect(block.deletes).toEqual([['refs/tags/studio-export/E-0001-made', own], ['refs/studio-export/E-0001-made', own]]);
    expect(readdirSync(join(rig.repo.root, 'studio', 'export')).filter((f) => f.startsWith('E-'))).toEqual([]);
    expect((await rig.get('/api/export')).body).toMatchObject({ files: [{ path: TYPES }], latest: { id: 'E-0001', state: 'gone' } });
  });
  it('when only one of the two copies of a mark could be written, it counts as written: the owner is not told that it failed', async () => {
    rig = await makeRig();
    const p = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    await rig.post(`/api/proposals/${p.id}/approve`, {}); await rig.post('/api/batches', { proposalIds: [p.id] });
    block.half = true;
    const r = await rig.post('/api/export', { token: (await rig.get('/api/export')).body.token });
    expect([r.status, r.body.latest?.state]).toEqual([201, 'complete']);
    expect((await rig.post('/api/export/copied', { id: 'E-0001' })).body).toMatchObject({ files: [], latest: null, since: { id: 'E-0001' } });
    expect(rig.repo.git('for-each-ref', '--format=%(refname)', 'refs/tags/studio-export', 'refs/studio-export').trim().split('\n')).toHaveLength(2);
  });
  it('a lock file that is not there is never named as one to delete (T6-2)', async () => {
    rig = await makeRig();
    const p = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    await rig.post(`/api/proposals/${p.id}/approve`, {}); await rig.post('/api/batches', { proposalIds: [p.id] });
    block.half = 'denied';
    const e = (await rig.post('/api/export', { token: (await rig.get('/api/export')).body.token })).body.error;
    expect(e.code).toBe('export-failed'); expect(e.message).toContain('(Git gave an error)'); expect(e.message).not.toContain('x.lock');
  });
  it('when no copy of a mark could be written, or Studio cannot see whether one was, it is never called copied', async () => {
    rig = await makeRig();
    const p = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    await rig.post(`/api/proposals/${p.id}/approve`, {}); await rig.post('/api/batches', { proposalIds: [p.id] });
    expect((await rig.post('/api/export', { token: (await rig.get('/api/export')).body.token })).status).toBe(201);
    block.half = 'none';
    expect((await rig.post('/api/export/copied', { id: 'E-0001' })).body.error).toMatchObject({ code: 'export-failed', message: expect.stringContaining('could not write down that E-0001 was copied') });
    block.half = false;
    expect((await rig.get('/api/export')).body).toMatchObject({ latest: { id: 'E-0001' }, files: [{ path: TYPES }] });
  });
});
