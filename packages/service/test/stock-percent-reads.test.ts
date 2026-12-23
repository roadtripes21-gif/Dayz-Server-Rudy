// Review A-2 (23 Dec 2026): sending and approving many category percentages must not read the first saved file from Git again for each of them. Counted, not timed. SYNTHETIC.
import { describe, it, expect, afterEach, vi } from 'vitest';

const calls: string[][] = [];
vi.mock('../src/batch/git', async (original) => {
  const real = await original<typeof import('../src/batch/git')>();
  return { ...real, git: (root: string, args: string[], ...rest: any[]) => { calls.push(args); return (real.git as any)(root, args, ...rest); }, gitText: (root: string, args: string[], ...rest: any[]) => { calls.push(args); return (real.gitText as any)(root, args, ...rest); } };
});
import { makeRig, TYPES, type Rig } from './api-helpers';

let rig: Rig;
afterEach(async () => { await rig?.cleanup(); });

describe('ten categories at once', () => {
  it('the first save is read once, and an approval costs as many Git calls with ten open percentages as with one', async () => {
    rig = await makeRig();
    const cats = Array.from({ length: 10 }, (_, i) => `cat${i}`);
    rig.repo.write(TYPES, '<types>\r\n' + Array.from({ length: 200 }, (_, i) => `  <type name="Item_${i}">\r\n    <nominal>${10 + (i % 7)}</nominal>\r\n    <min>5</min>\r\n    <category name="${cats[i % 10]}"/>\r\n  </type>\r\n`).join('') + '</types>');
    rig.repo.git('add', '-A', '--', 'server-copy'); rig.repo.git('commit', '-q', '-m', 'percent fixture');
    const cost: number[] = []; const ids: string[] = [];
    const count = async (fn: () => Promise<{ status: number; body: any }>, status: number) => { calls.length = 0; const r = await fn(); expect(r.status, JSON.stringify(r.body)).toBe(status); cost.push(calls.length); return r.body; };
    let blobs = 0;
    for (const category of cats) { ids.push((await count(() => rig.post('/api/proposals', { kind: 'types-percent', file: TYPES, category, percent: 120 }), 201)).id); blobs += calls.filter((a) => a[0] === 'cat-file' && a[1] === 'blob').length; }
    for (const id of ids) { await count(() => rig.post(`/api/proposals/${id}/approve`, {}), 200); blobs += calls.filter((a) => a[0] === 'cat-file' && a[1] === 'blob').length; }
    expect(blobs).toBe(1);
    expect([cost[0]! > 0, cost[10]! > 0]).toEqual([true, true]); // the counting works
    expect({ sends: cost.slice(1, 10), approves: cost.slice(11) }).toEqual({ sends: Array(9).fill(expect.closeTo(cost[1]!, -1)), approves: Array(9).fill(cost[10]) });
    expect((await rig.post('/api/batches', { proposalIds: ids })).status).toBe(201);
    expect((await rig.get(`/api/types?file=${encodeURIComponent(TYPES)}`)).body.remembered.percents).toHaveLength(10);
  });
});
