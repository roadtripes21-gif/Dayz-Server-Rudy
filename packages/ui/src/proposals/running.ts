// A save of approved proposals goes on when he leaves Proposals while it runs. The Proposals screen he comes back to follows it, and does not offer to start another (F-390).
import type { BatchResult, StudioApi } from '../api';

export type SaveEnd = { result: BatchResult; count: number } | { error: unknown };
export interface RunningSave { count: number; end: Promise<SaveEnd> }
/** One for each connection to the service, so in Studio itself there is only one. One that failed stays until a Proposals screen has said why. */
const running = new WeakMap<StudioApi, RunningSave>();

export const runningSave = (api: StudioApi): RunningSave | undefined => running.get(api);
export function shown(api: StudioApi, save: RunningSave): void { if (running.get(api) === save) running.delete(api); }
export function startSave(api: StudioApi, count: number, work: () => Promise<BatchResult>): RunningSave {
  const save: RunningSave = { count, end: work().then((result) => { shown(api, save); return { result, count }; }, (error: unknown) => ({ error })) };
  running.set(api, save); return save;
}
