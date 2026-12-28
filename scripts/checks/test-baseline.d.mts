// Types for scripts/checks/test-baseline.mjs, so the TypeScript test setup can import it (step P2).
export interface BaselineTest { file: string; name: string; state: 'passed' | 'failed' | 'skipped' | 'todo' }
export interface BaselineRun { files: number; tests: BaselineTest[] }
export interface Baseline { testFiles: number; tests: number; allowedSkips?: { file: string; name: string; reason: string }[]; fewerTests?: FewerTests[] }
export interface FewerTests { file: string; from: number; to: number; reason: string }
export function fewerTests(before: { files: { file: string; tests: number; broke: boolean }[] } | undefined, now: { file: string; tests: number }[], lines?: FewerTests[], used?: FewerTests[]): { ok: boolean; tests: number; files: number; notes: string[]; problems: string[] };
export function compareBaseline(baseline: Baseline, run: BaselineRun): { ok: boolean; problems: string[]; notes: string[] };
export function unusedSkips(baseline: Baseline, run: BaselineRun): { file: string; name: string; reason: string }[];
export function findOnly(files: [string, string][]): string[];
export function testSourceFiles(root: string): [string, string][];
export function fromModules(modules: unknown[], root: string): BaselineRun;
export function fromJsonReport(report: unknown, root: string): BaselineRun;
