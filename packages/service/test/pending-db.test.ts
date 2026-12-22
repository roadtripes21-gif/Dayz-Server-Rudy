// studio/pending.sqlite is the default home of the pending proposals. It lives inside the repo, so it must be
// git-ignored by the project's own .gitignore and must never block, or end up in, a batch commit.
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeRepo, type TestRepo } from './helpers';
import { startService, type RunningService } from '../src/index';
import { rollBack, TYPES, MARKET, typesXml, marketJson } from './api-helpers';
import { ownerFetch } from './seen';

const realGitignore = readFileSync(fileURLToPath(new URL('../../../.gitignore', import.meta.url)), 'utf8');
let repo: TestRepo; let svc: RunningService | undefined;
afterEach(async () => { await svc?.close(); svc = undefined; repo?.cleanup(); });
const api = async (method: string, p: string, body?: unknown) => {
  const r = await ownerFetch(`http://127.0.0.1:${svc!.port}${p}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() as any };
};

describe('studio/pending.sqlite (default location)', () => {
  it("is ignored by the project's .gitignore, stays out of every commit and never blocks a batch", async () => {
    repo = makeRepo({ attributes: true, files: { [TYPES]: typesXml(), [MARKET]: marketJson(), '.gitignore': realGitignore } });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', port: 0 }); // no dbPath: the default
    expect(existsSync(`${repo.root}/studio/pending.sqlite`)).toBe(true);
    expect(repo.git('check-ignore', 'studio/pending.sqlite').trim()).toBe('studio/pending.sqlite');
    expect(repo.git('status', '--porcelain', '--untracked-files=all').trim()).toBe('');

    const p = (await api('POST', '/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    await api('POST', `/api/proposals/${p.id}/approve`, {});
    const r = await api('POST', '/api/batches', { proposalIds: [p.id] });
    expect(r.status).toBe(201);
    const committed = repo.git('show', '--name-only', '--format=', 'HEAD').trim().split('\n').sort();
    expect(committed).toEqual([TYPES, 'studio/ledger/B-0001.json'].sort());
    expect(repo.git('ls-files', 'studio').trim().split('\n')).toEqual(['studio/ledger/B-0001.json']);
    // a rollback is not blocked by it either
    expect((await rollBack((p, b) => api('POST', p, b), 'studio/B-0001-before')).status).toBe(201);
    expect(repo.git('status', '--porcelain', '--untracked-files=all').trim()).toBe('');
  });
  it('even without the ignore rule, the managed-folder check does not look at studio/ (it is not a managed path)', async () => {
    repo = makeRepo({ attributes: true, files: { [TYPES]: typesXml(), [MARKET]: marketJson() } });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', port: 0 });
    const p = (await api('POST', '/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    await api('POST', `/api/proposals/${p.id}/approve`, {});
    expect((await api('POST', '/api/batches', { proposalIds: [p.id] })).status).toBe(201);
    expect(repo.git('show', '--name-only', '--format=', 'HEAD')).not.toContain('pending.sqlite');
  });
});
