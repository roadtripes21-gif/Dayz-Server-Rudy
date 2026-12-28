// Types for scripts/checks/test-baseline.mjs, so the TypeScript test setup can import it (step P2).
export interface BaselineTest { file: string; name: string; state: 'passed' | 'failed' | 'skipped' | 'todo' }
export interface BaselineRun { files: number; tests: BaselineTest[] }
export interface Baseline { testFiles: number; tests: number; allowedSkips?: { file: string; name: string; reason: string }[]; goneTests?: GoneTests[] }
export interface GoneTests { file: string; gone: number; tests: string; reason: string }
export type Counted = { files: { file: string; broke: boolean; names: { full: string; title: string; line?: number; fails?: boolean }[] }[]; unhandled: number } | undefined;
export function goneTests(before: Counted, now: Counted, lines: unknown, used: unknown, show: (file: string, title: string) => string): { ok: boolean; tests: number; files: number; notes: string[]; problems: string[] };
export function compareBaseline(baseline: Baseline, run: BaselineRun): { ok: boolean; problems: string[]; notes: string[] };
export function unusedSkips(baseline: Baseline, run: BaselineRun): { file: string; name: string; reason: string }[];
export function findOnly(files: [string, string][]): string[];
export function testSourceFiles(root: string): [string, string][];
export function fromModules(modules: unknown[], root: string): BaselineRun;
export function fromJsonReport(report: unknown, root: string): BaselineRun;
