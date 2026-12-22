// SYNTHETIC proposals in the exact shape of the service's /api/proposals (GR-033: labelled, not real server data).
import type { Proposal, StudioApi } from '../src/api';
import { fakeApi, type FakeApi } from './fixtures';

const T = 'server-copy/db/types.xml';
const M = 'server-copy/mods/Demo/Market/Demo.json';
const base = { revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: [] as string[], createdAt: '2026-12-09T14:00:00', updatedAt: '2026-12-09T14:00:00' };

export const typesProposal = (id: string, name: string, nominal: [number, number], min: [number, number], o: Partial<Proposal> = {}): Proposal => ({
  ...base, id, kind: 'types', status: 'pending', summary: `${name}: nominal ${nominal[0]} -> ${nominal[1]}, min ${min[0]} -> ${min[1]}`,
  request: { kind: 'types', file: T, name, nominal: nominal[1] },
  preview: {
    fields: [
      { path: T, item: name, field: 'nominal', before: nominal[0], after: nominal[1] },
      { path: T, item: name, field: 'min', before: min[0], after: min[1] },
    ],
    bytes: [
      { path: T, start: 120, end: 122, before: String(nominal[0]), after: String(nominal[1]), contextBefore: '<nominal>', contextAfter: '</nominal>' },
      { path: T, start: 210, end: 212, before: String(min[0]), after: String(min[1]), contextBefore: '<min>', contextAfter: '</min>' },
    ],
    notes: ['Min rule: keep-ratio (computed min 20).'], warnings: [],
    minInfo: { nominalBefore: nominal[0], nominalAfter: nominal[1], minBefore: min[0], minComputed: min[1], minProposed: min[1], rule: nominal[0] === 0 ? 'raise-from-zero-60pct' : 'keep-ratio', overridden: false },
  },
  ...o,
});
export const priceProposal = (id: string, cls: string, before: number, after: number, o: Partial<Proposal> = {}): Proposal => ({
  ...base, id, kind: 'market-price', status: 'pending', summary: `${cls}: fixed price ${after}`,
  request: { kind: 'market-price', className: cls, price: after },
  preview: {
    fields: [{ path: M, item: cls, field: 'MinPriceThreshold', before, after }, { path: M, item: cls, field: 'MaxPriceThreshold', before, after }],
    bytes: [{ path: M, start: 300, end: 303, before: String(before), after: String(after), contextBefore: '"MaxPriceThreshold": ', contextAfter: ',' }],
    notes: ['1 variant without an entry of their own follow this price; 0 have their own entry and do not.'], warnings: [],
  },
  ...o,
});
export const sellProposal = (id: string, cls: string, o: Partial<Proposal> = {}): Proposal => ({
  ...base, id, kind: 'market-item-sell', status: 'pending', requiresConfirmation: true, summary: `${cls}: item sell percentage 257`,
  request: { kind: 'market-item-sell', className: cls, value: 257 },
  preview: {
    fields: [{ path: M, item: cls, field: 'SellPricePercent', before: -1, after: 257 }],
    bytes: [{ path: M, start: 400, end: 404, before: '-1.0', after: '257.0', contextBefore: '"SellPricePercent": ', contextAfter: ',' }],
    notes: ["The game stores an item's own sell percentage with limited precision (bfloat16): 257 would become 256 in the game. Confirm to use it."], warnings: [],
  },
  ...o,
});

export const openSet = (): Proposal[] => [
  typesProposal('P-0001', 'Ratio', [15, 30], [10, 20]),
  priceProposal('P-0002', 'demo_carbine_01', 900, 1150),
  sellProposal('P-0003', 'demo_carbine_02'),
  typesProposal('P-0004', 'Big', [100, 200], [50, 100], { conflictsWith: ['P-0005'] }),
  typesProposal('P-0005', 'Big', [100, 300], [50, 150], { conflictsWith: ['P-0004'] }),
  priceProposal('P-0006', 'demo_smg_01', 400, 520, { status: 'stale' }),
  priceProposal('P-0007', 'demo_rifle_01', 700, 800, { status: 'approved' }),
  priceProposal('P-0008', 'old_done', 1, 2, { status: 'applied', batch: 'B-0001' }),
  priceProposal('P-0009', 'old_no', 1, 2, { status: 'rejected' }),
];

export interface ProposalApi extends FakeApi { list: Proposal[] }
/** A stateful fake of the proposal endpoints that behaves like the service (approve refuses conflicts, apply needs approval). */
export function fakeProposalApi(initial: Proposal[] = openSet(), over: Partial<StudioApi> = {}): ProposalApi {
  const list = initial.map((p) => structuredClone(p));
  const byId = (id: string) => list.find((p) => p.id === id)!;
  let n = list.length; let revisions = 1;
  /** As in the service: the revision says what the content is, so the same content gets the same revision again. */
  const byContent = new Map(list.map((p) => [p.id + JSON.stringify(p.preview), p.revision]));
  const api: ProposalApi = {
    ...fakeApi(),
    list,
    listProposals: async () => { api.calls.push('list'); return structuredClone(list); },
    getOpenProposalCount: async () => list.filter((p) => p.status === 'pending' || p.status === 'approved').length,
    approveProposal: async (id, confirm, revision) => {
      const p = byId(id);
      if (revision !== p.revision) { api.calls.push(`refused ${id}`); throw new Error(`${id} was changed after you looked at it, so it was not approved.`); }
      api.calls.push(`approve ${id}${confirm ? ' confirm' : ''}`);
      if (p.conflictsWith.length) throw new Error(`${id} changes the same value as ${p.conflictsWith.join(', ')}. Reject one of them before approving.`);
      if (p.requiresConfirmation && !confirm) throw new Error(`${id} needs your confirmation.`);
      p.status = 'approved'; p.confirmed = !!confirm;
      return structuredClone(p);
    },
    rejectProposal: async (id) => { api.calls.push(`reject ${id}`); const p = byId(id); p.status = 'rejected'; list.forEach((o) => { o.conflictsWith = o.conflictsWith.filter((c) => c !== id); }); return structuredClone(p); },
    changeProposal: async (id, body, revision) => {
      const p = byId(id);
      if (revision !== p.revision) { api.calls.push(`refused ${id}`); throw new Error(`${id} was changed after you looked at it, so this change was not made.`); }
      api.calls.push(`change ${id} ${JSON.stringify(body)}`);
      const mi = p.preview.minInfo!;
      if ('nominal' in body) { mi.nominalAfter = body.nominal as number; if (!('min' in body)) { mi.minProposed = mi.minComputed ?? mi.minProposed; mi.overridden = false; } }
      if ('min' in body) { mi.minProposed = body.min as number; mi.overridden = mi.minComputed !== null && mi.minComputed !== body.min; }
      const content = p.id + JSON.stringify(p.preview);
      if (!byContent.has(content)) byContent.set(content, `r${++revisions}`);
      p.revision = byContent.get(content)!;
      return structuredClone(p);
    },
    createProposal: async (req) => { api.calls.push(`create ${JSON.stringify(req)}`); const p = priceProposal(`P-${String(++n).padStart(4, '0')}`, 'remade', 1, 2); list.push(p); return structuredClone(p); },
    applyBatch: async (ids) => {
      api.calls.push(`apply ${ids.join(',')}`);
      for (const id of ids) if (byId(id).status !== 'approved') throw new Error(`${id} is ${byId(id).status}; only approved proposals can be applied.`);
      for (const id of ids) { byId(id).status = 'applied'; byId(id).batch = 'B-0004'; }
      return { batch: 'B-0004', commit: 'abc', tags: { before: 'studio/B-0004-before', after: 'studio/B-0004-after' }, snapshotsVerified: true };
    },
    ...over,
  };
  return api;
}
