/**
 * The owner's yes to every deletion on a list, as the tick on the screen gives it: without it Studio makes no folder that deletes (Codex, 30 Dec 2026; map-advice.test.ts). By itself it says nothing about whether those deletions are right:
 * a test that uses it has to judge the list, or the server afterwards.
 */
export const gives = (now: { files?: { name: string; change: string }[] }): string[] => (now.files ?? []).filter((f) => f.change === 'delete').map((f) => f.name);
