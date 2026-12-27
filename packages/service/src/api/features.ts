// What each part of milestone 2 adds to the service: its addresses and its kinds of proposal, each from its own folder. A part is added to by changing its own folder only;
// this list, service.ts and proposals.ts stay as they are (docs/records/milestone-2.md, section 6).
import { ai } from '../ai';
import { loot } from '../loot';
import { prices } from '../prices';
import { lookup } from '../lookup';
import type { LookupFiles } from '../lookup/items';
import { sorting } from '../sorting';
import { stock } from '../stock';
import type { Built, TypesReads } from './proposals';
import type { Workspace } from './workspace';

export type Handler = (ctx: { q: URLSearchParams; body: any; params: string[] }) => Promise<{ status?: number; body: unknown }>;
export interface FeatureTools {
  route(method: string, path: string, fn: Handler): void;
  /** The files of the working copy, to read. Every change to them is a proposal. */
  ws: Workspace;
  /** Where the item facts file and the other server's list are, when there are any. */
  files: LookupFiles;
  /** Waits for a save or restore that is going on, and holds the next one back until this is done. */
  exclusive<T>(fn: () => Promise<T>): Promise<T>;
  now(): string;
}
/**
 * Makes a proposal from a request, and writes nothing. It is asked again each time the proposal is looked at: when it then fails, or says anything else than before, the
 * proposal is out of date. So the same request on the same files must give the same answer.
 */
export type ProposalMaker = (ws: Workspace, request: Record<string, unknown>, from: TypesReads) => Promise<Built>;
export interface Feature { name: string; routes?(tools: FeatureTools): void; /** Studio is closing: stop at once what goes on by itself. */ close?(): void; /** By kind. A kind starts with the feature's own name: "stock-suggested". */ kinds?: Record<string, ProposalMaker> }

export const FEATURES: readonly Feature[] = [lookup, sorting, stock, prices, ai, loot];

/** Every feature's kinds of proposal. A kind that does not start with its feature's name could take the place of another one, so Studio then does not start. */
export function proposalMakers(features: readonly Feature[]): Map<string, ProposalMaker> {
  const all = new Map<string, ProposalMaker>();
  for (const f of features) for (const [kind, make] of Object.entries(f.kinds ?? {})) {
    if (!kind.startsWith(`${f.name}-`) || all.has(kind)) throw new Error(`The kind of proposal "${kind}" of "${f.name}" must start with "${f.name}-" and be there once.`);
    all.set(kind, make);
  }
  return all;
}
