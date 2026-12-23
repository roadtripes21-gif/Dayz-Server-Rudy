// SYNTHETIC history data in the exact shape of the service's /api/history (GR-033: labelled, not real server data).
import type { HistoryData, RollbackPreview, StudioApi } from '../src/api';

const T = 'server-copy/mods/Demo/Market/Demo.json';
const e = (batch: string, item: string, field: string, oldValue: string, newValue: string, status: string) =>
  ({ batch, path: T, item, field, oldValue, newValue, proposal: 'P-0001', source: 'manual', status });

export const history = (): HistoryData => ({
  batches: [
    { batch: 'B-0001', createdAt: '2026-12-03T09:30:00', summary: 'First Carbines price pass', files: [{ path: T, sha256Before: 'a', sha256After: 'b' }], entries: [], tags: { before: 'studio/B-0001-before', after: 'studio/B-0001-after' } },
    { batch: 'B-0002', createdAt: '2026-12-08T17:40:00', summary: 'Priced Carbines (3 items)', files: [{ path: T, sha256Before: 'b', sha256After: 'c' }], entries: [], tags: { before: 'studio/B-0002-before', after: 'studio/B-0002-after' } },
    { batch: 'B-0003', createdAt: '2026-12-09T14:02:00', summary: 'Raised Zero nominal', files: [{ path: 'server-copy/db/types.xml', sha256Before: 'c', sha256After: 'd' }], entries: [], tags: { before: 'studio/B-0003-before', after: 'studio/B-0003-after' } },
  ],
  rollbacks: [],
  entries: [
    e('B-0001', 'demo_carbine_01', 'MaxPriceThreshold', '900', '1050', 'replaced by B-0002'),
    e('B-0002', 'demo_carbine_01', 'MaxPriceThreshold', '1050', '1150', 'in effect'),
    e('B-0002', 'demo_carbine_02', 'MaxPriceThreshold', '900', '1090', 'in effect'),
    e('B-0002', 'demo_carbine_03', 'MaxPriceThreshold', '900', '760', 'replaced by B-0004'),
    { ...e('B-0003', 'Zero', 'nominal', '0', '10', 'in effect'), path: 'server-copy/db/types.xml', source: 'manual' },
    { ...e('B-0003', 'Zero', 'min', '0', '6', 'in effect'), path: 'server-copy/db/types.xml', source: 'arithmetic' },
  ],
  snapshots: [
    { tag: 'studio/B-0001-before', commit: 'aaaaaaa1111111111111111111111111111111111' },
    { tag: 'studio/B-0001-after', commit: 'bbbbbbb2222222222222222222222222222222222' },
    { tag: 'studio/B-0002-before', commit: 'bbbbbbb2222222222222222222222222222222222' },
    { tag: 'studio/B-0002-after', commit: 'ccccccc3333333333333333333333333333333333' },
    { tag: 'studio/B-0003-before', commit: 'ccccccc3333333333333333333333333333333333' },
    { tag: 'studio/B-0003-after', commit: 'ddddddd4444444444444444444444444444444444' },
  ],
});

export const preview = (over: Partial<RollbackPreview> = {}): RollbackPreview => ({
  target: 'studio/B-0002-before', blocked: null, nothingToDo: false, token: 'token-1',
  undone: [{ batch: 'B-0002', summary: 'Priced Carbines (3 items)', entryCount: 3 }, { batch: 'B-0003', summary: 'Raised Zero nominal', entryCount: 2 }],
  files: [{ path: T, change: 'modified' }, { path: 'server-copy/db/types.xml', change: 'modified' }],
  ...over,
});

export interface FakeApi extends StudioApi { calls: string[] }
export function fakeApi(over: Partial<StudioApi> = {}): FakeApi {
  const calls: string[] = [];
  const api: FakeApi = {
    calls,
    getHistory: async () => { calls.push('history'); return history(); },
    getAiSpend: async () => ({ spent: 0, cap: 20, currency: 'GBP' }),
    getOpenProposalCount: async () => 2,
    verifyBatch: async (b) => { calls.push(`verify ${b}`); return { batch: b, ok: true, before: { ok: true, files: 2, mismatches: [] }, after: { ok: true, files: 2, mismatches: [] } }; },
    previewRollback: async (t) => { calls.push(`preview ${t}`); return preview({ target: t }); },
    rollback: async (t) => { calls.push(`rollback ${t}`); return { id: 'R-0001', commit: 'eeeeeee', undoneBatches: ['B-0002', 'B-0003'], tags: { before: 'studio/R-0001-before', after: 'studio/R-0001-after' }, restoreVerified: true }; },
    listFailures: async () => [],
    previewFix: async () => { throw new Error('not used in this test'); },
    fix: async () => { throw new Error('not used in this test'); },
    listProposals: async () => [],
    approveProposal: async () => { throw new Error('not used in this test'); },
    rejectProposal: async () => { throw new Error('not used in this test'); },
    changeProposal: async () => { throw new Error('not used in this test'); },
    createProposal: async () => { throw new Error('not used in this test'); },
    applyBatch: async () => { throw new Error('not used in this test'); },
    listTypesFiles: async () => { throw new Error('not used in this test'); },
    getTypes: async () => { throw new Error('not used in this test'); },
    previewMin: async () => { throw new Error('not used in this test'); },
    getMarket: async () => { throw new Error('not used in this test'); },
    getTraders: async () => { throw new Error('not used in this test'); },
    getZones: async () => { throw new Error('not used in this test'); },
    listTradersMaps: async () => { throw new Error('not used in this test'); },
    getTradersMap: async () => { throw new Error('not used in this test'); },
    getNewPlaces: async () => { throw new Error('not used in this test'); },
    checkTraderOffer: async () => { throw new Error('not used in this test'); },
    getExport: async () => { throw new Error('not used in this test'); },
    makeExport: async () => { throw new Error('not used in this test'); },
    markCopied: async () => { throw new Error('not used in this test'); },
    getModsHealth: async () => { throw new Error('not used in this test'); },
    ...over,
  };
  return api;
}
