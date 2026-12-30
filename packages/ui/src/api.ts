// Types of the service API (see packages/service) and the real fetch-based client. Screens take a StudioApi so tests can fake it.
import { tellHere, tellWindows } from './shell/otherWindows';

export interface LedgerEntryRow { batch: string; path: string; item: string; field: string; oldValue: string; newValue: string; proposal: string; source: string; status: string }
export interface BatchRecord { batch: string; createdAt: string; summary: string; files: { path: string; sha256Before: string; sha256After: string }[]; entries: unknown[]; tags: { before: string; after: string } }
export interface RollbackRecord { id: string; createdAt: string; target: string; targetCommit: string; undone: string[]; tags: { before: string; after: string } }
export interface HistoryData { batches: BatchRecord[]; rollbacks: RollbackRecord[]; entries: LedgerEntryRow[]; snapshots: { tag: string; commit: string }[]; /** Why no status can be given: one of Studio's own records, or its place in Git history, cannot be found or was changed. */ unavailable?: string }
export interface RestoreCheck { ok: boolean; files: number; mismatches: string[] }
export interface VerifyResult { batch: string; ok: boolean; before: RestoreCheck; after: RestoreCheck }
export interface RollbackPreview {
  target: string; blocked: string | null; nothingToDo: boolean;
  undone: { batch: string; summary: string; entryCount: number }[];
  /** What Studio remembers for the Economy percentages changes too. */
  economy?: true;
  files: { path: string; change: 'added' | 'modified' | 'deleted' }[];
  /** FR2 (X-5): identifies exactly this plan; sent back when the restore is confirmed. */
  token: string;
}
export interface RollbackResult { id: string; commit: string; undoneBatches: string[]; tags: { before: string; after: string }; restoreVerified: boolean; stagingNote?: string; /** A name has other capitals on the disk than in Git (F-695): the sentence that says so. */ capitals?: string }
export interface MinInfo { nominalBefore: number; nominalAfter: number; minBefore: number; minComputed: number | null; minProposed: number; rule: string | null; overridden: boolean }
export interface ProposalPreview {
  fields: { path: string; item: string; field: string; before: number | string | null; after: number | string; overridden?: boolean }[];
  bytes: { path: string; start: number; end: number; before: string; after: string; contextBefore: string; contextAfter: string }[];
  notes: string[]; warnings: string[]; minInfo?: MinInfo;
  /** E1: a whole category's percentage at a glance, or that of one subcategory (`part`). `parts`: the subcategories whose own percentages it takes the place of. */
  group?: { category: string | null; part?: { id: string | null; name: string }; parts?: { name: string; was: number }[]; percent: number; items: number; before: number; after: number; zeros: number; unchanged: number; locked: string[]; excepted: string[]; overLimit: { name: string; wouldBe: number }[];
    /** Absent in proposals made before percentages were remembered. */
    was?: number; own?: string[]; outside?: string[]; follow?: string[]; keep?: string[]; stock?: { name: string; from: number; to: number }[] };
  /** A change to the list of subcategories that gives items another percentage of their stock: from which to which, for how many, and what stays as it is and why. */
  amounts?: { moves: { from: number; to: number; items: number }[]; stays: string[] };
}
/** What a proposal would be, when it was only asked about. */
export interface CheckedProposal { preview: ProposalPreview; summary: string }
export interface Proposal {
  id: string; kind: string; /** Identifies exactly what is shown; an approval names it (Codex X-5). */ revision: string; status: 'pending' | 'approved' | 'rejected' | 'applied' | 'stale' | 'unconfirmed'; /** Why Studio cannot tell just now whether it still fits: a file could not be opened, or Git gave no answer. Until it can, nothing is approved or saved (F-685). */ unsure?: string; summary: string;
  request: Record<string, unknown>; preview: ProposalPreview; requiresConfirmation: boolean; confirmed: boolean;
  batch: string | null; conflictsWith: string[]; createdAt: string; updatedAt: string;
}
export interface BatchResult { batch: string; commit: string; tags: { before: string; after: string }; snapshotsVerified: boolean; stagingNote?: string }
export interface TypesEntryRow {
  name: string; nominal: number | null; min: number | null; locked: string | null; lockedReason: string | null;
  category: string | null; blankCategory: boolean; extraCategories: string[];
  tiers: string[]; usages: string[]; userTiers: string[]; userUsages: string[];
  /** What 100% means for this item (`first` and `firstMin`: what it came into Studio with); null when it is locked or Studio could not tell. */
  stock: { nominal: number; min: number; first: number; firstMin: number } | null;
  /** Percentages leave it alone: set by the owner in Studio, or changed outside Studio. */
  own: 'hand' | 'outside' | null;
}
export interface TypesLimits {
  path: string; userPath: string | null; ok: boolean;
  categories?: string[]; usages?: string[]; tiers?: string[]; userUsages?: string[]; userTiers?: string[];
}
export interface NameWarning { entry: string; kind: 'category' | 'usage' | 'tier' | 'extra-category'; name: string; caseOf?: string; message: string }
export interface TypesData {
  path: string; ok: boolean; issues: string[]; limits: TypesLimits | null; warnings: string[]; nameWarnings: NameWarning[]; entries: TypesEntryRow[];
  /** The percentages in use, by category (one that is not here is at 100). Not ok: Studio could not work out the stock amounts, and says why. */
  remembered: { ok: boolean; message?: string; /** Something to know about it: the file may be an earlier one under a new name. */ note?: string; percents: { category: string | null; percent: number }[];
    /** Subcategories with a percentage of their own (`group` null: the items in none of them). Absent when there are none. */ parts?: { category: string; group: string | null; percent: number }[] };
}
/** The owner's subcategories, as far as a types file needs them. They come from the Sorting screens. */
export interface Subcategories {
  groups: { id: string; category: string; name: string }[];
  /** The subcategory of each item of the file, by its name; an item in none is not here. */ of: Record<string, string>;
  /** The tiers that are places on the map. */ zones: string[];
  /** Why an item can be in another subcategory here than usual, when a file could not be read (F-693, F-696). */ unsure?: string[];
}
export interface TypesFile { path: string; kind: string; ok: boolean | null; issues: string[] }
export interface MinPreview { name: string; nominalBefore: number; minBefore: number; nominalAfter: number; minComputed: number; rule: string }
export interface AiSpend { spent: number; cap: number; currency: string }
export interface MarketItemRow {
  className: string; file: string; minPrice: number | null; maxPrice: number | null; itemSellPercent: number | null;
  locked: string | null; typesMatch: boolean; exchange: boolean; variants: { following: number; own: number };
  /** T3: the first types file that lists the item (the screen's "Mod" column comes from its folder), or null. */
  typesFile: string | null;
}
export interface MarketData { globalSellPercent: number | null; settingsOk: boolean | null; /** The places MarketSettings.json was found in, when which one the server reads is not known: then no percentage is given. */ settingsUnsure?: string[]; /** The one the percentage came from. */ settingsPath?: string; items: MarketItemRow[]; warnings: string[]; typesDuplicates: string[]; categoryFiles: string[]; /** Files that cannot be read: what is found nowhere can be in one of them. */ unread?: { market: string[]; types: string[] } }
export interface TraderEntryRow { raw: string; name: string; mode: number | null; locked: boolean; reason: string | null }
/** T3: what a trader file asks of players, read only; null where the file does not say (or says it in an unexpected form). */
export interface TraderToday { currencies: string[] | null; minReputation: number | null; maxReputation: number | null; faction: string | null; questId: number | null }
export interface TraderFile { path: string; file: string; ok: boolean; issues: string[]; displayName: string | null; categories: TraderEntryRow[]; items: TraderEntryRow[]; today: TraderToday }
export interface TraderZoneRow {
  path: string; name: string | null; ok: boolean; issues: string[];
  position: number[] | null; radius: number | null; buyPercent: number | null; sellPercent: number | null;
  /** This zone as it is in its file now. It goes along with a change to it, so that the service can tell whether it is still the same one. */ seen?: { name: string | null; position: number[] | null; radius: number | null; sha256: string };
}
export interface TradersMapData { path: string; ok: boolean; issues: string[]; entries: { index: number; name: string; position: [number, number, number]; locked: string | null; /** T5: the line's clothes list */ clothes?: string[]; /** Tells this line from every other; made by the service. */ mark?: string }[] }
/** T5: where a new zone file and a new traders.map would go, or why they cannot be made. */
export interface NewPlaces { zoneFolder: string | null; zoneProblem: string | null; tradersMap: string | null; tradersMapNew: string | null; tradersMapProblem: string | null }

/** R1: a failed run Studio kept a record of, what "Fix this for me" would do, and what it did. */
export interface FixOpen { id: string; uid: string; kind: 'batch' | 'rollback'; plain: string; createdAt: string; /** The save or restore is complete and stays; only a lock file that Git left is in the way (F-334). */ saved?: true; /** It failed and was put back completely; only a lock file that Git left is in the way (F-344). */ putBack?: true }
export interface FixPreview {
  id: string; uid: string; kind: 'batch' | 'rollback'; snapshot: string; restore: string[]; remove: string[]; takesBackCommit: string | null;
  conflicts: { path: string; why: string }[]; cleanup: string[]; willLeave: string[]; saved?: true; putBack?: true; token: string;
}
export interface FixResult { saved?: true; putBack?: true; /** Lock files of Git that are still in the way: of another program, so Studio left them (F-345). */ locked?: string[]; /** Another run has a box of its own, still to be pressed (F-483). */ more?: true; /** Git is not up to date yet: it is not said that Studio can work again. */ waits?: true; id: string; uid: string; kind: 'batch' | 'rollback'; restored: string[]; removed: string[]; commitTakenBack: boolean; untracked: string[]; leftovers: string[]; staged: string[]; /** the files are back but Studio could not clear its own note: pressing the button again finishes it */ noteKept?: boolean; /** As with a restore (F-695). */ capitals?: string }
/** An error from the service. `fixId` is set when Studio kept a record of the failed run, so the "Fix this for me" button can be offered (R1). */
export class ApiFailure extends Error {
  fixId?: string;
  /** FR2 (X-10): the failure text without terminal commands, sent with the fixId. */
  plain?: string;
  /** The service's error code (for example 'plan-changed'), when it sent one. */
  code?: string;
  constructor(message: string, fixId?: string, plain?: string, code?: string) { super(message); this.name = 'ApiFailure'; if (fixId) this.fixId = fixId; if (plain) this.plain = plain; if (code) this.code = code; }
}
export interface OfferIssueRow { change: number | null; level: 'error' | 'warning'; message: string }
/** What the service says a set of changes to one trader file would do, without making a proposal. */
export interface OfferCheck { file: string; ok: boolean; issues: OfferIssueRow[]; lines: string[] }

/** X1: what to copy to the server by hand, as the service's GET /api/export gives it. */
export interface ExportCheck { id: string; level: 'ok' | 'look' | 'fix'; items: { path: string; detail: string; /** Other files it is about. */ also?: string[] }[]; /** How many of `items`, the last ones, are only of a kind Studio does not check. */ unchecked?: number; /** `one-map` only: what the steps go by (service/src/api/one-map.ts). */ map?: ExportMap }
export interface ExportMap { missing: { path: string; known: 'server' | 'perhaps' | 'newer' | 'saved' }[]; atStart: boolean; never: string[]; further: boolean; unsaved: string[]; waiting: ExportCheck[] }
export interface ExportFile { path: string; name: string; /** The file in the working copy, when it goes to another place on the server: a mod's loot file. */ source?: string; change: 'replace' | 'new' | 'delete'; batches: string[] | null; undone: string[] | null; items: number | null; /** Listed only because an export folder held it: `same` = as it was at the start, `unsure` = no change Studio knows of. */ again?: 'same' | 'unsure' }
export interface ExportState {
  since: { kind: 'none' | 'start' | 'first' } | { kind: 'copied'; id: string; at: string; after: string | null };
  files: ExportFile[]; checks: ExportCheck[]; blocked: boolean; token: string;
  /** The newest folder made and not yet marked as copied. */
  latest: { id: string; folder: string; at: string; state: 'complete' | 'changed' | 'gone' | 'unknown'; problems: string[]; current: boolean; files: number; deletes: string[] } | null;
}

/** V1: the health of each mod folder in the working copy, as the service's GET /api/mods gives it. */
export interface ModProblem { path: string; level: 'broken' | 'look'; detail: string; line: number | null }
export interface ModHealth {
  name: string; state: 'broken' | 'no-files' | 'look' | 'unchecked' | 'ok'; files: number; checked: number;
  holds: { items: number; traderFiles: number; other: number }; problems: ModProblem[];
}
export interface ModsHealth { folder: 'found' | 'missing'; mods: ModHealth[]; rest: ModHealth }

export interface StudioApi {
  getHistory(): Promise<HistoryData>;
  getAiSpend(): Promise<AiSpend>;
  getOpenProposalCount(): Promise<number>;
  verifyBatch(batch: string): Promise<VerifyResult>;
  previewRollback(target: string): Promise<RollbackPreview>;
  /** FR2 (X-5): `token` is the one the restore's preview returned; the restore runs only if the plan is still that one. */
  rollback(target: string, token: string): Promise<RollbackResult>;
  listFailures(): Promise<FixOpen[]>;
  previewFix(uid: string): Promise<FixPreview>;
  fix(uid: string, token: string): Promise<FixResult>;
  listProposals(): Promise<Proposal[]>;
  /** `revision`: of the proposal as it is on the screen. */
  approveProposal(id: string, confirm: boolean, revision: string): Promise<Proposal>;
  rejectProposal(id: string): Promise<Proposal>;
  changeProposal(id: string, changes: Record<string, unknown>, revision: string): Promise<Proposal>;
  createProposal(request: Record<string, unknown>): Promise<Proposal>;
  applyBatch(proposalIds: string[]): Promise<BatchResult>;
  listTypesFiles(): Promise<TypesFile[]>;
  getTypes(file: string): Promise<TypesData>;
  /** Takes a few seconds the first time: the items of every mod are sorted for it. Without it (a screen in a test) there are no subcategories. */
  getSubcategories?(file: string): Promise<Subcategories>;
  /** By subcategory, the percentages its items are at: more than one when files differ. */
  getPercentages?(): Promise<{ groups: Record<string, number[]> }>;
  /** What a request would change. Nothing is stored. */
  checkProposal?(request: Record<string, unknown>): Promise<CheckedProposal>;
  previewMin(file: string, name: string, nominal: number): Promise<MinPreview>;
  getMarket(): Promise<MarketData>;
  getTraders(): Promise<TraderFile[]>;
  getZones(): Promise<TraderZoneRow[]>;
  listTradersMaps(): Promise<string[]>;
  getTradersMap(file: string): Promise<TradersMapData>;
  getNewPlaces(): Promise<NewPlaces>;
  checkTraderOffer(file: string, changes: Record<string, unknown>[]): Promise<OfferCheck>;
  /** X1. `all`: everything since Studio's first change, not only since the last copy. */
  getExport(all: boolean): Promise<ExportState>;
  /** `notCopied`: the folder still waiting, when the owner said it was not (all) copied. */
  makeExport(token: string, all: boolean, notCopied?: string): Promise<ExportState>;
  markCopied(id: string): Promise<ExportState>;
  /** V1. */
  getModsHealth(): Promise<ModsHealth>;
}

/** Asks the service. A part of milestone 2 asks for its own things from its own folder, with this and `save`. */
export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Error('Studio could not be reached. Is the Studio service running?');
  }
  const text = await r.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!r.ok) throw new ApiFailure(json?.error?.message ?? `Studio answered with an error (${r.status}).`, typeof json?.error?.fixId === 'string' ? json.error.fixId : undefined, typeof json?.error?.plain === 'string' ? json.error.plain : undefined, typeof json?.error?.code === 'string' ? json.error.code : undefined);
  return json as T;
}
/**
 * A request that changes the server files or what is marked as copied: the other Studio windows are told once it is over (Codex X-1 of 24 Dec). Also when it failed: a lost
 * answer can still have saved, and a save that could not be put back is refused with the files changed. A window told for nothing only checks once more.
 */
export async function save<T>(path: string, body: unknown): Promise<T> {
  try { return await call<T>('POST', path, body); } finally { tellWindows(path); tellHere(path); }
}

export const httpApi: StudioApi = {
  getHistory: () => call('GET', '/api/history'),
  getAiSpend: () => call('GET', '/api/ai-spend'),
  getOpenProposalCount: async () => {
    const r = await call<{ proposals: { status: string }[] }>('GET', '/api/proposals');
    return r.proposals.filter((p) => p.status === 'pending' || p.status === 'approved').length;
  },
  verifyBatch: (b) => call('GET', `/api/snapshots/verify?batch=${encodeURIComponent(b)}`),
  previewRollback: (t) => call('POST', '/api/rollbacks/preview', { target: t }),
  rollback: (t, token) => save('/api/rollbacks', { target: t, token }),
  listFailures: async () => (await call<{ failures: FixOpen[] }>('GET', '/api/fixes/open')).failures,
  previewFix: (uid) => call('POST', '/api/fixes/preview', { uid }),
  fix: (uid, token) => save('/api/fixes', { uid, token }),
  listProposals: async () => (await call<{ proposals: Proposal[] }>('GET', '/api/proposals')).proposals,
  approveProposal: (id, confirm, revision) => call('POST', `/api/proposals/${encodeURIComponent(id)}/approve`, { revision, ...(confirm ? { confirm: true } : {}) }),
  rejectProposal: (id) => call('POST', `/api/proposals/${encodeURIComponent(id)}/reject`, {}),
  changeProposal: (id, changes, revision) => call('PATCH', `/api/proposals/${encodeURIComponent(id)}`, { ...changes, revision }),
  createProposal: (request) => call('POST', '/api/proposals', request),
  applyBatch: (proposalIds) => save('/api/batches', { proposalIds }),
  listTypesFiles: async () => (await call<{ files: TypesFile[] }>('GET', '/api/workspace')).files.filter((f) => f.kind === 'types'),
  getTypes: (file) => call('GET', `/api/types?file=${encodeURIComponent(file)}`),
  getPercentages: () => call('GET', '/api/types/percentages'),
  checkProposal: (request) => call('POST', '/api/proposals/check', request),
  getSubcategories: (file) => call('GET', `/api/types/subcategories?file=${encodeURIComponent(file)}`),
  previewMin: (file, name, nominal) => call('POST', '/api/types/min-preview', { file, name, nominal }),
  getMarket: () => call('GET', '/api/market'),
  getTraders: async () => (await call<{ traders: TraderFile[] }>('GET', '/api/traders')).traders,
  getZones: async () => (await call<{ zones: TraderZoneRow[] }>('GET', '/api/zones')).zones,
  listTradersMaps: async () => (await call<{ files: TypesFile[] }>('GET', '/api/workspace')).files.filter((f) => f.kind === 'traders-map').map((f) => f.path),
  getTradersMap: (file) => call('GET', `/api/traders-map?file=${encodeURIComponent(file)}`),
  getNewPlaces: () => call('GET', '/api/traders/new-places'),
  checkTraderOffer: (file, changes) => call('POST', '/api/traders/offers/check', { file, changes }),
  getExport: (all) => call('GET', `/api/export${all ? '?from=start' : ''}`),
  makeExport: (token, all, notCopied) => save('/api/export', { token, all, ...(notCopied ? { notCopied } : {}) }),
  markCopied: (id) => save('/api/export/copied', { id }),
  getModsHealth: () => call('GET', '/api/mods'),
};

// ---- Block 4 D1: the first-start page (the Studio data folder). Not part of StudioApi: only the start of the app and the setup page use it.
export type SetupState =
  | { state: 'needs-folder'; suggested: string; problem?: string }
  | { state: 'needs-files'; dataFolder: string }
  | { state: 'ready'; dataFolder: string };
export interface FoundFiles {
  missions: { name: string; files: number; hasTypes: boolean }[]; mods: { name: string; files: number }[]; other: string[];
  files: number; skipped: number; problems: string[]; warnings: string[];
}
export interface SetupApi {
  getSetup(): Promise<SetupState>;
  makeFolder(path: string): Promise<SetupState>;
  finish(): Promise<{ found: FoundFiles; saved: boolean; commit: string | null; dataFolder: string }>;
  /** True once the main service answers (after the starting point is saved, it takes over on the same port). */
  mainIsUp(): Promise<boolean>;
}
export const httpSetupApi: SetupApi = {
  getSetup: () => call('GET', '/api/setup'),
  makeFolder: (path) => call('POST', '/api/setup/folder', { path }),
  finish: () => call('POST', '/api/setup/finish', {}),
  mainIsUp: async () => { try { return !(await call<{ setup?: boolean }>('GET', '/api/health')).setup; } catch { return false; } },
};
