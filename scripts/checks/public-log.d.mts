// Types for scripts/checks/public-log.mjs, so the TypeScript test setup can import it (X-5).
export interface FileFaults { file: string; done: boolean; passed: number; skipped: number; broke: string[]; failed: { title: string; why: string[] }[] }
export interface TestFaults { finished: boolean; files: FileFaults[]; unhandled: string[] }
export function isPublicLog(env?: Record<string, string | undefined>): boolean;
export function privateEnv(env?: Record<string, string | undefined>): Record<string, string>;
export function safeReason(error: unknown): string;
export function publicTitle(title: string, source: string, line?: number): string;
export function publicProblem(text: string): string;
export function faultLines(file: Pick<FileFaults, 'broke' | 'failed'>): string[];
