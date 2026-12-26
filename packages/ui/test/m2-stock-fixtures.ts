// SYNTHETIC answers of the stock part of the service, in the exact shape of /api/stock (GR-033: labelled, not real server data).
import type { Proposal } from '../src/api';
import type { StockApi, StockData, StockFamily, StockItem, StockMatch } from '../src/stock/api';
import { fakeProposalApi, type ProposalApi } from './proposal-fixtures';

export const GUNS = 'mods/demo-guns/types.xml', GEAR = 'mods/demo-gear/types.xml', CARS = 'mods/demo-cars/types.xml', OWN = 'db/types.xml';
export const item = (name: string, nominal: number, min: number, o: Partial<StockItem> = {}): StockItem => ({ name, category: 'weapons', locked: null, nominal, min, stock: { nominal, min }, first: { nominal, min }, own: null, ...o });
export const match = (to: string, stock: number, o: Partial<StockMatch> = {}): StockMatch => ({ to, stock, by: 'closest', near: [{ name: to, stock }], sure: 'medium', ...o });
export const family = (name: string, o: Partial<StockFamily> = {}): StockFamily => ({ id: `${o.path ?? GUNS}|${name}`, path: GUNS, mod: 'Demo Guns', name, differ: null, category: 'weapons', group: 'Rifles', items: [item(name, 1, 1)], match: match('GameRifle', 8), ...o });
const gear = { path: GEAR, mod: 'Demo Gear', category: 'clothes', group: 'Vests' }; const VEST = Array.from({ length: 16 }, (_, k) => item(`DV_Vest_${k + 1}`, 0, 0, { category: 'clothes' }));
export const vanilla = (name: string, nominal: number): StockFamily => family(name, { id: `${OWN}|${name}`, path: OWN, mod: null, items: [item(name, nominal, Math.ceil(nominal / 2))], match: null });

export const stockData = (o: Partial<StockData> = {}): StockData => ({
  categories: ['tools', 'clothes', 'weapons', 'food', 'odd'], own: 2083, percents: [], unread: [], doubts: [], sources: { facts: { ok: true }, list: { ok: true } },
  totals: [{ category: 'tools', now: 8261, own: 6567 }, { category: 'weapons', now: 6379, own: 4910 }, { category: 'clothes', now: 10000, own: 10000 }, { category: 'containers', now: 986, own: 986 }, { category: 'odd', now: 10, own: 0 }, { category: null, now: 1043, own: 53 }],
  mods: [{ mod: 'Demo Cars', items: 2, start: { percent: 100, because: null } }, { mod: 'Demo Gear', items: 18, start: { percent: 100, because: null } }, { mod: 'Demo Guns', items: 6, start: { percent: 25, because: { category: 'weapons', adds: 3226, own: 4910 } } }],
  families: [
    family('DG_Carbine'),
    family('DG_Shotgun', { match: match('GameShotgun', 30, { sure: 'high', near: [{ name: 'GameShotgun', stock: 30 }, { name: 'GamePump', stock: 35 }, { name: 'GameDouble', stock: 20 }] }) }),
    family('DG_Rail', { differ: 'colours', items: [item('DG_Rail_Tan', 1, 1), item('DG_Rail_Black', 1, 1), item('DG_Rail_Red', 1, 1)], match: match('GameRail', 20, { sure: 'low', by: 'middle', near: [{ name: 'GameBolt', stock: 5 }, { name: 'GameRail', stock: 20 }, { name: 'GameGrip', stock: 40 }] }) }),
    family('DG_Odd', { group: null, match: null }),
    family('DV_Vest', { ...gear, differ: 'colours', items: VEST, match: match('GameVest', 15, { by: 'middle', near: [{ name: 'GamePlate', stock: 3 }, { name: 'GameVest', stock: 15 }] }) }),
    family('DV_Patch', { ...gear, group: null, items: [item('DV_Patch', 0, 0, { category: 'clothes' })], match: null }),
    family('DV_Hat', { ...gear, items: [item('DV_Hat', 0, 0, { category: 'clothes' })], match: match('GameHat', 20) }),
    family('DC_Truck', { path: CARS, mod: 'Demo Cars', category: null, group: null, items: [item('DC_Truck', 0, 0, { category: null }), item('DC_Truck_Door', 0, 0, { category: null })], match: null }),
  ], ...o,
});

export interface FakeStock extends StockApi { data: StockData; asked: string[] }
export function fakeStock(data: StockData = stockData(), over: Partial<StockApi> = {}): FakeStock {
  const api: FakeStock = {
    data, asked: [], get: async () => { api.asked.push('get'); return structuredClone(api.data); },
    own: async () => { api.asked.push('own'); return [vanilla('GameRifle', 8), vanilla('GameShotgun', 30), vanilla('GameRail', 20)]; },
    like: async (names) => { api.asked.push(`like ${names.join(',')}`); return names[0] === 'GameRail' ? null : match('GameOther', 12); }, ...over,
  };
  return api;
}
export const stockProposal = (id: string, request: Record<string, unknown>, o: Partial<Proposal> = {}): Proposal => ({
  id, kind: String(request.kind), status: 'pending', revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: [], createdAt: '2026-12-26T02:00:00', updatedAt: '2026-12-26T02:00:00', summary: 'Stock', request,
  preview: { fields: [], bytes: [], notes: [], warnings: [] } as Proposal['preview'], ...o,
});
/** The proposals part. As in the service, a new one that is about the same file as an open one conflicts with it, and one that takes the place of others does so whole or not at all. */
export function fakeQueue(o: { waiting?: Proposal[]; fail?: (n: number) => string | null } = {}): ProposalApi & { sent: any[]; log: string[] } {
  const api = fakeProposalApi(o.waiting ?? []) as ProposalApi & { sent: any[]; log: string[] }; api.sent = []; api.log = []; let n = api.list.length;
  api.createProposal = async (sent) => {
    const no = o.fail?.(api.sent.length + 1); if (no) throw new Error(no); const { replaces = [], ...request } = sent as { replaces?: { id: string; revision: string }[] } & Record<string, unknown>; const old = replaces.map((r) => api.list.find((x) => x.id === r.id)!);
    old.forEach((x, k) => { if (x.status !== 'pending' || x.revision !== replaces[k]!.revision) throw new Error(`${x.id} has been ${x.status === 'pending' ? 'changed' : x.status} in the meantime.`); }); for (const x of old) x.status = 'rejected'; const p = stockProposal(`P-${String(++n).padStart(4, '0')}`, request, { conflictsWith: api.list.filter((x) => x.status === 'pending' && x.request.file === request.file).map((x) => x.id) });
    api.sent.push(request); api.log.push(`made ${p.id}`, ...old.map((x) => `rejected ${x.id}`)); api.list.push(p); return structuredClone(p);
  };
  api.rejectProposal = async (id) => { throw new Error(`This screen rejects nothing by itself: ${id}.`); };
  return api;
}
