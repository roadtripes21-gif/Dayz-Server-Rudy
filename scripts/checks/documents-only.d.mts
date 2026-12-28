// Types for scripts/checks/documents-only.mjs, so the TypeScript test setup can import it.
export const DOCUMENT_TESTS: string[];
export function isDocument(path: string): boolean;
export function documentsOnly(text: string, expected: number): { yes: boolean; why: string };
