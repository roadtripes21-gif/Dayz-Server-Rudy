// SYNTHETIC answers of the sorting part of the service, in the exact shape of /api/sorting (GR-033: labelled, not real server data).
import type { Proposal } from '../src/api';
import type { Family, Group, NowRow, SortingApi, SortingData, Why } from '../src/sorting/api';
import { fakeProposalApi, type ProposalApi } from './proposal-fixtures';

export const GEAR = 'mods/demo-gear/types.xml', GUNS = 'mods/demo-guns/types.xml', OWN = 'db/types.xml';
export const row = (names: string[], o: Partial<NowRow> = {}): NowRow => ({ category: 'weapons', tiers: ['Tier1'], aside: null, spawns: true, entries: names.length, names, ...o });
export const family = (name: string, o: Partial<Family> = {}): Family => ({
  id: `${o.path ?? GUNS}|${name}`, path: GUNS, mod: 'Demo Guns', name, differ: null, now: [row([name])], category: 'weapons', group: 'rifles', tiers: ['Tier2', 'Tier3'],
  kindSure: 'high', tiersSure: 'medium', sure: 'medium', how: 'match', based: 'GameRifle', note: null, approved: 'none', instead: null, ...o,
});
const group = (id: string, category: string, name: string, o: Partial<Group> = {}): Group => ({ id, category, name, rule: [], tiers: [], own: false, ...o });
export const GROUPS = [group('rifles', 'weapons', 'Rifles'), group('optics', 'weapons', 'Optics'), group('vests', 'clothes', 'Vests'), group('hats', 'clothes', 'Hats and masks'), group('own-1', 'clothes', 'Chest rigs', { rule: ['Rig'], own: true })];

export const sortingData = (o: Partial<SortingData> = {}): SortingData => ({
  counts: { items: 11, files: 2, spawning: 5, noTier: 3, misspelt: 2, own: 3 }, zones: ['Tier1', 'Tier2', 'Tier3'], tiers: ['Tier1', 'Tier2', 'Tier3', 'Unique'], categories: ['weapons', 'clothes', 'food'], groups: GROUPS,
  families: [
    family('DG_Carbine'),
    family('DG_Marksman', { sure: 'high', tiersSure: 'high', tiers: ['Tier3'], how: 'parent', based: 'GameSniper' }),
    family('DG_Odd', { sure: 'unknown', kindSure: 'unknown', tiersSure: 'unknown', category: null, group: null, tiers: null, how: 'none', based: null }),
    family('DG_Spelt', { sure: 'high', group: null, category: null, tiers: ['Tier1'], how: 'spelling', based: null, differ: 'all', now: [row(['DG_Spelt_1', 'DG_Spelt_2'], { tiers: ['tier1'] })] }),
    family('DV_Vest', { path: GEAR, mod: 'Demo Gear', differ: 'colours', category: 'clothes', group: 'vests', tiers: null, how: 'none', based: null, now: [row(['DV_Vest_Tan', 'DV_Vest_Black', 'DV_Vest_Red'], { category: 'clothes', tiers: ['Unique'], aside: 'not a place', spawns: false }), row(['DV_Vest_Blue'], { tiers: ['Unique'], aside: 'no stock', spawns: false })] }),
    family('DV_Hat', { path: GEAR, mod: 'Demo Gear', category: 'clothes', group: 'hats', approved: 'all', how: 'yours', based: null, now: [row(['DV_Hat'], { category: 'clothes', tiers: ['Tier2', 'Tier3'] })], instead: { category: 'clothes', group: 'hats', tiers: ['Tier1'], sure: 'medium' } }),
    family('DV_Rig', { path: GEAR, mod: 'Demo Gear', category: 'clothes', group: 'own-1', how: 'rule', based: null, tiers: null, now: [row(['DV_Rig'], { category: 'clothes', aside: 'no stock', spawns: false })] }),
  ],
  own: [{ path: OWN, name: 'GameRifle', differ: null, category: 'weapons', group: 'rifles', items: ['GameRifle'] }, { path: OWN, name: 'GameVest', differ: 'colours', category: 'clothes', group: 'vests', items: ['GameVest_Black', 'GameVest_Green'] }, { path: OWN, name: 'GameCloth', differ: null, category: 'clothes', group: null, items: ['GameCloth'] }, { path: OWN, name: 'GameBeans', differ: null, category: 'food', group: null, items: ['GameBeans'] }],
  lost: [], unread: [], sources: { facts: { ok: false, message: 'There is no item facts file yet.' }, list: { ok: true } }, fromFacts: null, changes: [], ...o,
});

export const whyOf = (o: Partial<Why> = {}): Why => ({
  item: 'DG_Carbine', shown: 'Demo Carbine', clues: [{ from: 'name', group: 'rifles', saw: 'Carbine' }, { from: 'list', group: 'rifles', saw: 'Rifles' }], parent: { name: null, used: false, note: 'no entry' }, rule: null,
  match: { to: 'GameRifle', toShown: 'Game Rifle', tiers: ['Tier2', 'Tier3'], mine: ['Long tracer rounds', 'Long rounds'], theirs: ['Long rounds'], sure: 'medium', used: true,
    likeness: { sameRounds: true, compared: [{ measure: 'damage', mine: 110, theirs: 110 }, { measure: 'rate', mine: 600, theirs: 612 }, { measure: 'length', mine: 0.94, theirs: 0.9 }, { measure: 'weight', mine: 3400, theirs: 2140 }, { measure: 'brandNew', mine: 1, theirs: 2 }] } }, ...o,
});

export interface FakeSorting extends SortingApi { data: SortingData; asked: string[] }
export function fakeSorting(data: SortingData = sortingData(), over: Partial<SortingApi> = {}): FakeSorting {
  const api: FakeSorting = {
    data, asked: [],
    get: async () => { api.asked.push('get'); return structuredClone(api.data); },
    why: async (id) => { api.asked.push(`why ${id}`); return whyOf({ item: id.split('|')[1]! }); },
    words: async (names) => { api.asked.push(`words ${names.join(',')}`); return ['Carbine']; },
    zones: async () => ({ ok: false, message: 'There is no map file yet.' }) as never, places: async () => ({ ok: false, message: 'x' }), ...over,
  };
  return api;
}

/** The proposal the service makes of a sorting request. `inFile`: how many entries change in a loot file. */
export const sortingProposal = (id: string, request: Record<string, unknown>, inFile = 1, o: Partial<Proposal> = {}): Proposal => ({
  id, kind: String(request.kind), status: 'pending', revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: [], createdAt: '2026-12-25T14:00:00', updatedAt: '2026-12-25T14:00:00', summary: 'Sorting', request,
  preview: { fields: [], bytes: [], notes: [], warnings: [], sorting: { title: 'Sorting: Demo', change: 'a demo change', suggested: true, rows: 1, inFile, inStudio: 0 } } as unknown as Proposal['preview'], ...o,
});
/** The proposals part, with nothing waiting at first. Each request that is sent is kept in `sent`. */
export function fakeQueue(o: { waiting?: Proposal[]; inFile?: number; fail?: (n: number, request: Record<string, unknown>) => string | null; conflict?: string[] } = {}): ProposalApi & { sent: Record<string, unknown>[] } {
  const sent: Record<string, unknown>[] = []; const api = fakeProposalApi(o.waiting ?? []) as ProposalApi & { sent: Record<string, unknown>[] }; api.sent = sent; let n = api.list.length;
  api.createProposal = async (request) => {
    const no = o.fail?.(sent.length + 1, request); if (no) throw new Error(no);
    sent.push(request); const p = sortingProposal(`P-${String(++n).padStart(4, '0')}`, request, o.inFile ?? 1, { conflictsWith: o.conflict ?? [] }); api.list.push(p); return structuredClone(p);
  };
  return api;
}
