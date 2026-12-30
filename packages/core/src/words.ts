// What the owner is told when something of his files is not right. He does word for word what a screen says, and each repair he can make by himself has lost him something he approved: going back in History undoes everything since, a copy
// from his server or fresh from a mod is older than what he approved, and a file he deletes can be the only good one. None of that shows on a list afterwards. So a sentence may tell him to wait, to close a program, or to press a button for
// something he wants; for everything else it says what Studio sees, and one of these (docs/records/milestone-2/export-stops.md, "What a sentence may say"; packages/ui/test/advice-words.test.ts looks after it).
export const HELPER = 'Claude, or someone who can help with your saved files';
export const ASK = `Ask ${HELPER}.`;
export const SAFE = `Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. ${ASK}`;
/** What Windows puts in a folder by itself, and nobody misses. A copy that an editor made is none of these: it can be the last good one. */
export const windowsOwn = (path: string): boolean => /(?:^|\/)(?:desktop\.ini|thumbs\.db)$/i.test(path);
/** Beside a button that deletes something. */
export const backAgain = (what: string): string => `Going back in History can bring ${what} back, but that also undoes everything that was saved after it, mod updates too.`;
