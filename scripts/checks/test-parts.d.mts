// Types for scripts/checks/test-parts.mjs, so the TypeScript tests can import it.
import type { Baseline } from './test-baseline.mjs';
export interface CountedPart { files: { file: string; tests: number; skipped: number; broke: boolean }[]; unhandled: number }
export function divide(files: string[], times: unknown, count: number): string[][];
export function readPart(text: string | undefined): { index: number; count: number; others: string[] } | undefined;
export function divisionCode(index: number, own: { file: string; tests: number }[], others: { files: { file: string; tests: number }[] }[]): string;
export function judgeParts(baseline: Baseline, own: { file: string; passed: number; tests: number }[], others: (CountedPart | undefined)[], onDisk: string[]): { ok: boolean; files: number; tests: number; notes: string[]; problems: string[] };
