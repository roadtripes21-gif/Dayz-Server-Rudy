// Which items are one thing in several colours or designs. The owner looks at families, not at thousands of separate rows, and the colours of one thing share their stock.
// A family is made from names alone, within one mod. Two things that were measured differently are never put together because of a design word.
import { isLook, pieces } from './words';

export interface Family { /** The name without its colour, or the item's own name when it is alone. */ name: string; members: string[]; /** What the members differ in, in one word for the screen. */ differ: 'colours' | 'designs' | null }
export interface FamilyInput {
  name: string;
  /** Does this name, or this part of one, say what a thing is ("Mag", "Holster")? Then it is no design. */
}
interface Draft { key: string; shown: string; members: string[]; designs: boolean }

const numberOnly = (part: string): boolean => /^\d{1,3}$/.test(part);
/** A part without the colour at its end: "M200Green" is "M200" in green. Null when nothing is left. */
function withoutLook(part: string): string | null {
  const p = pieces(part)[0] ?? []; if (isLook(p)) return null;
  let cut = p.length; while (cut > 1 && !/^\d+$/.test(p[cut - 1]!) && isLook([p[cut - 1]!])) cut--;
  return part.slice(0, p.slice(0, cut).reduce((n, t) => n + t.length, 0));
}
/** The name without its colours, wherever they stand, and without a number at the end. The first part always stays. */
export function stemOf(name: string): string {
  const parts = name.split('_'); const out = [parts[0]!];
  parts.slice(1).forEach((part, i) => {
    if (numberOnly(part) && i < parts.length - 2) { out.push(part); return; } // a number in the middle is a size or a length
    const kept = withoutLook(part); if (kept) out.push(kept);
  });
  return out.join('_');
}

/**
 * `says`: does this text hold a word for a kind of thing? `alike`: could these two be the same thing, as far as was measured?
 * Three steps: colours first; then a lone item joins the family its name starts with ("Pants_G3_Pantera" with the "Pants_G3" in ten colours); then at least three lone items that
 * differ in their last part only are designs of one thing ("Big_Patch_...").
 */
export function familiesOf(names: readonly string[], says: (text: string) => boolean, alike: (a: string, b: string) => boolean): Family[] {
  const drafts = new Map<string, Draft>();
  for (const n of names) {
    const shown = stemOf(n), key = shown.toLowerCase();
    const d = drafts.get(key); if (d) d.members.push(n); else drafts.set(key, { key, shown, members: [n], designs: false });
  }
  const upTo = (key: string, parts: number) => key.split('_').slice(0, -parts).join('_');
  const plain = (text: string) => !says(text) && !/\d[a-z]|[a-z]\d/i.test(text); // "46x30" is another calibre, not another design
  for (const d of [...drafts.values()]) {
    if (d.members.length > 2) continue;
    for (let cut = 1; cut <= 2 && d.key.split('_').length - cut >= 2; cut++) {
      const home = drafts.get(upTo(d.key, cut)); const rest = d.shown.split('_').slice(-cut).join('_');
      if (!home || home.members.length < 3 || !plain(rest) || !d.members.every((m) => alike(home.members[0]!, m))) continue;
      home.members.push(...d.members); drafts.delete(d.key); break;
    }
  }
  const lone = new Map<string, Draft[]>();
  for (const d of drafts.values()) {
    const home = upTo(d.key, 1); const last = d.shown.split('_').at(-1)!;
    if (d.members.length <= 2 && home.includes('_') && says(home) && plain(last)) lone.set(home, [...(lone.get(home) ?? []), d]);
  }
  for (const [home, group] of lone) {
    const same = group.filter((d) => d.members.every((m) => alike(group[0]!.members[0]!, m)));
    if (same.length < 3) continue;
    const into = drafts.get(home) ?? { key: home, shown: same[0]!.shown.split('_').slice(0, -1).join('_'), members: [], designs: true };
    for (const d of same) { into.members.push(...d.members); drafts.delete(d.key); }
    into.designs = true; drafts.set(home, into);
  }
  const place = new Map(names.map((n, i) => [n, i]));
  return [...drafts.values()].map((d) => { d.members.sort((a, b) => place.get(a)! - place.get(b)!); return d; }).sort((a, b) => place.get(a.members[0]!)! - place.get(b.members[0]!)!)
    .map((d) => (d.members.length === 1 ? { name: d.members[0]!, members: d.members, differ: null } : { name: d.shown, members: d.members, differ: d.designs || d.members.every((m) => /_\d{1,3}$/.test(m)) ? 'designs' as const : 'colours' as const }));
}
