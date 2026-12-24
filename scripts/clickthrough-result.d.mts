// Types for scripts/clickthrough-result.mjs, so the TypeScript test setup can import it (step FR2).
export function judgeRun(run: { status: number | null; error?: unknown; signal?: string | null }, report: unknown, expectedFiles: string[]): { ok: boolean; failed: number; problems: string[] };
export function brokeOutsideChecks(file: unknown): boolean;
export function safeReason(error: unknown): string;
