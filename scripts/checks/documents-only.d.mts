// Types for scripts/checks/documents-only.mjs, so the TypeScript test setup can import it.
export const DOCUMENT_TESTS: string[];
export function isDocument(path: string): boolean;
export function documentsOnly(raw: string): { yes: boolean; why: string };
export function judgeTested(dir: string, tested: string | undefined, head: string | undefined): { yes: boolean; why: string };
