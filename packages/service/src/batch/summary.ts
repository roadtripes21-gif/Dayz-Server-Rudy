// F-131: a batch's summary and its Git commit message stay short and fixed in size, however many changes the batch holds
// (a command line has a length limit, and on Windows it is about 32,000 characters). The ledger still lists every change.
export const COMMIT_SUMMARY_MAX = 500;
const SHOWN = 3;
const EACH_MAX = 120;

export const cutText = (text: string, max: number): string => (text.length <= max ? text : `${text.slice(0, max - 3)}...`);

const counted = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "N changes in M files: first; second; third; and K more". One change is one proposal. A percentage that changes no number changes no file: then it is only the proposals. */
export function batchSummary(proposalSummaries: string[], fileCount: number): string {
  const shown = proposalSummaries.slice(0, SHOWN).map((s) => cutText(s, EACH_MAX)).join('; ');
  const more = proposalSummaries.length - SHOWN;
  const all = `${shown}${more > 0 ? `; and ${more} more` : ''}`;
  if (!fileCount) return all;
  return `${counted(proposalSummaries.length, 'change')} in ${counted(fileCount, 'file')}: ${all}`;
}
