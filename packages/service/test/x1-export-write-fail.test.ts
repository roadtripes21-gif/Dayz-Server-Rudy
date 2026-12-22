// X1: a copy that cannot be written (disk full, antivirus) is said as such, not as a Git fault, and leaves nothing behind. SYNTHETIC files.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const block = vi.hoisted(() => ({ on: false }));
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>();
  return { ...real, open: (path: string, ...rest: unknown[]) => (block.on && /E-\d{4}\.part/.test(String(path)) ? Promise.reject(Object.assign(new Error('ENOSPC: no space left on device, open'), { code: 'ENOSPC' })) : (real.open as any)(path, ...rest)) };
});
import { makeRig, TYPES, type Rig } from './api-helpers';

let rig: Rig;
afterEach(async () => { block.on = false; await rig?.cleanup(); });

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
});
