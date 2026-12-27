// The words and numbers of the AI settings screen. Amounts come in as whole pence.
import type { AiJob, AiRun, AiState } from './api';

export const pounds = (p: number): string => `£${(p / 100).toFixed(2)}`;
/** In a sentence: "40p", "£1.20". */
export const amount = (p: number): string => (p < 100 ? `${p}p` : pounds(p));
const whole = (n: number): string => n.toLocaleString('en-GB');
export function likelyText({ likely: { items, pence } }: Pick<AiJob, 'likely'>): string {
  if (items === 1) return `about ${amount(pence)} each`;
  return `about ${pence < 100 ? `${pence}p` : `£${Math.round(pence / 100)}`} for ${whole(items)}`;
}
/** What was typed as a limit, in pence; null when it is not an amount from £1 to £1,000. */
export function readLimit(typed: string): number | null {
  const m = /^£?\s*(\d{1,4})(?:\.(\d{1,2}))?$/.exec(typed.trim());
  if (!m) return null;
  const pence = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return pence >= 100 && pence <= 100_000 ? pence : null;
}
export const day = (iso: string): string => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
/** A run that did not get to the end says how far it came. */
export const itemsText = (r: AiRun): string => (r.done === r.items ? whole(r.items) : `${whole(r.done)} of ${whole(r.items)}`);
/** Under the list of runs: what came back that he should look at. Null: nothing. */
export function flaggedText({ unsure, missing, refused, tier, category }: AiState['answers']): string | null {
  const were = (n: number) => (n === 1 ? 'was' : 'were'); const out: string[] = [];
  if (unsure) out.push(`${whole(unsure)} unsure answer${unsure === 1 ? '' : 's'} ${were(unsure)} flagged.`);
  const it = (n: number) => (n === 1 ? 'it' : 'they');
  if (refused) out.push(`${whole(refused)} ${were(refused)} refused: ${tier === refused ? `${it(refused)} named a tier the map does not have.` : category === refused ? `${it(refused)} named a category or subcategory the map does not have.` : `${it(refused)} named something the map does not have, or could not be read.`}`);
  if (missing) out.push(`For ${whole(missing)} no answer came.`);
  return out.length ? out.join(' ') : null;
}
export const KEYS_PAGE = 'https://platform.claude.com/keys/api-keys';
export const BILLING_PAGE = 'https://platform.claude.com/spending/billing';
