// SYNTHETIC types data in the exact shape of the service's GET /api/types (GR-033: labelled, not real server data).
// Names are invented on purpose (nothing here is a real item) and cover every case S-04 must show.
import type { MinPreview, Proposal, StudioApi, TypesData, TypesEntryRow } from '../src/api';
import { fakeApi, type FakeApi } from './fixtures';

export const FILE = 'server-copy/mpmissions/test.map/db/types.xml';
const row = (name: string, o: Partial<TypesEntryRow> = {}): TypesEntryRow => ({
  name, nominal: 10, min: 5, locked: null, lockedReason: null, category: null, blankCategory: false, extraCategories: [], own: null, stock: null,
  tiers: [], usages: [], userTiers: [], userUsages: [], ...o,
});

export const typesData = (): TypesData => ({
  path: FILE, ok: true, issues: [],
  limits: { path: 'server-copy/mpmissions/test.map/cfglimitsdefinition.xml', userPath: null, ok: true,
    categories: ['weapons', 'food', 'tools'], usages: ['Military', 'Town', 'Farm'], tiers: ['Tier1', 'Tier2', 'Tier3', 'Unique'], userUsages: [], userTiers: ['Tier12'] },
  warnings: ['x'], remembered: { ok: true, percents: [] },
  nameWarnings: [
    { entry: 'Demo_Cased', kind: 'tier', name: 'tier1', caseOf: 'Tier1', message: '"Demo_Cased": the tier "tier1" is not defined in cfglimitsdefinition.xml (it differs from "Tier1" only by case) (warning only).' },
    { entry: 'Demo_Far', kind: 'tier', name: 'Tier13', message: '"Demo_Far": the tier "Tier13" is not defined in cfglimitsdefinition.xml (warning only).' },
    { entry: 'Demo_Part', kind: 'category', name: 'vehiclesparts', message: '"Demo_Part": the category "vehiclesparts" is not defined in cfglimitsdefinition.xml (warning only).' },
    { entry: 'Demo_Blank', kind: 'category', name: '', message: '"Demo_Blank": the category name is empty, so it counts as no category (warning only).' },
  ],
  entries: [
    row('Demo_Rifle', { nominal: 20, min: 12, category: 'weapons', tiers: ['Tier3', 'Tier2'], usages: ['Military'] }),
    row('Demo_Pistol', { nominal: 0, min: 0, category: 'weapons', tiers: ['Tier1'], usages: ['Town'] }),
    row('Demo_Bread', { nominal: 30, min: 20, category: 'food', tiers: ['Tier1', 'Tier2', 'Tier3'], usages: ['Town', 'Farm'] }),
    row('Demo_Hammer', { category: 'tools', usages: ['Farm'] }),
    row('Demo_Loose', { nominal: 8, min: 4 }),
    row('Demo_Blank', { blankCategory: true }),
    row('Demo_Cased', { category: 'food', tiers: ['tier1'], usages: ['Town'] }),
    row('Demo_Far', { category: 'tools', tiers: ['Tier13'], usages: ['Farm'] }),
    row('Demo_Group', { category: 'tools', userTiers: ['Tier12'], usages: ['Farm'] }),
    row('Demo_Part', { nominal: 6, min: 3, category: 'vehiclesparts', tiers: ['Unique'], usages: [] }),
    row('Demo_Dup', { nominal: 5, min: 2, category: 'tools', locked: 'duplicate-name', lockedReason: 'appears twice in this file, so it is not edited' }),
    row('Demo_Dup', { nominal: 6, min: 3, category: 'tools', locked: 'duplicate-name', lockedReason: 'appears twice in this file, so it is not edited' }),
    row('Demo_Partial', { nominal: null, min: null, category: 'tools', locked: 'partial-entry', lockedReason: 'has only some of its fields in this file, so it is not edited' }),
  ],
});

/** The same rules the service applies, for the fake only (the real rule lives in the service and core). */
export const minRule = (oldNominal: number, oldMin: number, nominal: number): { min: number; rule: string } => {
  if (nominal === 0) return { min: 0, rule: 'zero' };
  if (oldNominal === 0) return { min: Math.ceil((6 * nominal) / 10), rule: 'raise-from-zero-60pct' };
  const m = Math.ceil((oldMin * nominal) / oldNominal);
  return m > nominal ? { min: nominal, rule: 'keep-ratio-clipped' } : { min: m, rule: 'keep-ratio' };
};

export interface EcoApi extends FakeApi { made: Record<string, unknown>[]; previews: [string, number][] }
export function fakeEcoApi(over: Partial<StudioApi> = {}, data: TypesData = typesData(), open: Proposal[] = []): EcoApi {
  // as the service does: an item Studio can edit has a stock amount (here the number it has now, unless the test says otherwise)
  const full: TypesData = { ...data, entries: data.entries.map((e) => (e.stock || e.locked ? e : { ...e, stock: { nominal: e.nominal!, min: e.min!, first: e.nominal!, firstMin: e.min! } })) };
  const made: Record<string, unknown>[] = [];
  const previews: [string, number][] = [];
  let n = 0;
  const api = fakeApi({
    listTypesFiles: async () => [{ path: FILE, kind: 'types', ok: true, issues: [] }],
    getTypes: async () => full,
    previewMin: async (_f, name, nominal) => {
      previews.push([name, nominal]);
      const e = data.entries.find((x) => x.name === name)!;
      const r = minRule(e.nominal!, e.min!, nominal);
      return { name, nominalBefore: e.nominal!, minBefore: e.min!, nominalAfter: nominal, minComputed: r.min, rule: r.rule };
    },
    listProposals: async () => open,
    createProposal: async (req) => {
      made.push(req);
      return { id: `P-${String(++n).padStart(4, '0')}`, kind: 'types', status: 'pending', summary: '', request: req, preview: { fields: [], bytes: [], notes: [], warnings: [] },
        revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: [], createdAt: '', updatedAt: '' } as Proposal;
    },
    ...over,
  }) as EcoApi;
  api.made = made; api.previews = previews;
  return api;
}
