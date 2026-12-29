// Pure logic for the owner's table of tiers by ammunition: what is lit on each line, what is not saved yet, and the words about where a draft comes from.
import type { AmmoLine, AmmoRow, AmmoTable, AmmoTiers } from './api';
import { least, leastItems, OWN_UNREAD } from '../shell/notKnown';
import { count, items, sameTiers } from './model';

/** By line: what the owner clicked and has not saved. */
export type Picks = Readonly<Record<string, AmmoTiers>>;
const PARTS = ['guns', 'rest'] as const;
const same = (a: AmmoTiers, b: AmmoTiers): boolean => PARTS.every((p) => sameTiers(a[p], b[p]));
/** What is lit on a line: what he clicked, else what he saved, else the draft. */
export const lit = (r: AmmoRow, picks: Picks): AmmoTiers => { const t = picks[r.ammo] ?? r.saved ?? r.draft; return { guns: t.guns, rest: t.rest }; };
export const isDraft = (r: AmmoRow, picks: Picks): boolean => same(lit(r, picks), r.draft);
/** He clicked something on it that is not saved. */
export const isChanged = (r: AmmoRow, picks: Picks): boolean => !same(lit(r, picks), r.saved ?? r.draft);
/** Saving would change something: a line he changed, or one that is only a draft. */
export const isOpen = (r: AmmoRow, picks: Picks): boolean => r.saved === null || isChanged(r, picks);
export const drafts = (t: AmmoTable): Picks => Object.fromEntries(t.rows.map((r) => [r.ammo, r.draft]));
/** What saving sends: the lines that are new or changed. The others stay as they are saved, also those for ammunition nothing takes now, for when the mod is back. */
export const linesOf = (t: AmmoTable, picks: Picks): AmmoLine[] => t.rows.filter((r) => isOpen(r, picks)).map((r) => ({ ammo: r.ammo, name: ammoName(r.name), ...lit(r, picks), ...(isChanged(r, picks) ? {} : { draft: true as const }) }));

export const partsOf = (r: AmmoRow) => ({ guns: r.mods.reduce((n, m) => n + m.guns, 0), rest: r.mods.reduce((n, m) => n + m.rest, 0) });
export const sizeOfRow = (r: AmmoRow): number => { const { guns, rest } = partsOf(r); return guns + rest; };
/** "5.56x45mm" as it is printed on a box: 5.56×45 mm. */
export const ammoName = (name: string): string => name.replace(/(\d)x(\d+) ?mm/i, '$1×$2 mm');
const guns = (n: number) => `${count(n)} gun${n === 1 ? '' : 's'}`;
export const gunsText = (n: number, all = true): string => (all ? (n ? guns(n) : 'no guns') : `${least(n, false)} guns`);
const tiers = (t: readonly string[]) => t.join(', ');

/** In the place of where a draft comes from, while the map's own loot file could not be read. */
export const MAY_CHANGE = `${OWN_UNREAD.replace(/^The/, 'the')}, so this may change`;
/** Where a line's draft comes from, in a few words. */
export function cameFrom(r: AmmoRow): string {
  if (r.own.guns) return `follows the map's own ${guns(r.own.guns)}`;
  if (r.own.rest) return `follows the map's own ${count(r.own.rest)} for it; none is a gun`;
  return r.near ? `none on the map; nearest is ${ammoName(r.near)}` : 'nothing on the map to go by';
}
/** For the panel, while the map's own loot file could not be read. */
export const DRAFT_UNSURE = `${OWN_UNREAD}, so Studio does not know what the map has for this ammunition. The draft can be another one when it can be read again, so save the table after that.`;
/** The same in a sentence, for the panel. */
export function whyDraft(r: AmmoRow): string {
  if (r.own.guns) return `The draft is the set of tiers that fits the map's own ${guns(r.own.guns)} for this ammunition best.`;
  if (r.own.rest) return 'The map has no gun for this ammunition. The draft is the set of tiers that fits its magazines and ammunition best.';
  return r.near ? `The map has nothing for this ammunition. The draft is that of ${ammoName(r.near)}, the nearest to it in damage and speed.` : 'The map has nothing for this ammunition, and nothing to compare it with. So there is no draft.';
}
/** What the line is about: "46 items of Some Mod: 28 guns, 18 magazines and ammunition. Every one is in Tier4 today." */
export function aboutRow(r: AmmoRow, all = true): string { // `all`: every loot file of the mods could be read
  const n = sizeOfRow(r); if (!all) return `${leastItems(n, false)} of your mods take this ammunition or are for it, as far as Studio can read.`; const p = partsOf(r); const what = [p.guns ? guns(p.guns) : '', p.rest === 1 ? '1 magazine or box of ammunition' : p.rest ? `${count(p.rest)} magazines and ammunition` : ''].filter(Boolean).join(', ');
  const whose = r.mods.length === 1 ? ` of ${r.mods[0]!.mod}` : ''; const more = r.mods.length > 1 ? ` From ${r.mods.map((m) => `${m.mod} (${count(m.guns + m.rest)})`).join(', ')}.` : '';
  const today = r.today === null ? 'They are not all in the same tiers today.' : `${n === 1 ? 'It is' : r.today.length ? 'Every one is' : 'They are'} in ${r.today.length ? tiers(r.today) : 'no tier the map has'} today.`; return `${items(n)}${whose}: ${what}.${more} ${today}`;
}
/** What the draft says where he chose something else; null: he did not. */
export function draftSays(r: AmmoRow, picks: Picks): string | null {
  if (isDraft(r, picks)) return null; const now = lit(r, picks); const said = PARTS.filter((p) => !sameTiers(now[p], r.draft[p])).map((p) => `${tiers(r.draft[p]) || 'nothing'} for ${p === 'guns' ? 'the guns' : 'the magazines and ammunition'}`); return `You chose something else. The draft says ${said.join(' and ')}.`;
}
