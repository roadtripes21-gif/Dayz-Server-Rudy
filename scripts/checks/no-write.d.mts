// Types for scripts/checks/no-write.mjs, so the TypeScript test setup can import it (step P2).
export type Io = { read?: (file: string) => Buffer; sleep?: (ms: number) => void };
export function hashTree(dir: string, io?: Io): string;
export function snapshot(root: string, io?: Io): Record<string, string>;
export function trySnapshot(root: string, io?: Io): { snap: Record<string, string> | null; problem: string | null };
export function differences(before: Record<string, string>, after: Record<string, string>): string[];
export function scanWriteCalls(files: [string, string][]): Record<string, Record<string, number>>;
export function checkWriteCalls(found: Record<string, Record<string, number>>, approved: Record<string, { calls?: Record<string, number> }>): string[];
export function sourceFiles(root: string): [string, string][];
