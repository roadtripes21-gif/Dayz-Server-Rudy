// What a class name says: its pieces, the words in it, and which of its pieces only name a colour or a design. Plain English, the engine's own abbreviations and the usual
// names of colours and camouflage patterns: nothing here names a mod or an item (D-016).

/** "ABC_AK103A" gives [["abc"], ["ak", "103", "a"]]: the parts between the underscores, each cut where capitals or digits start. */
export function pieces(name: string): string[][] {
  return name.split(/[_\s\-.]+/).filter(Boolean)
    .map((part) => (part.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+/g) ?? [part]).map((t) => t.toLowerCase()));
}

const COLOURS = new Set(('black blk bk white wht whi green grn gre blue blu navy red tan tan499 499tan 499 grey gray gry brown brn yellow ylw orange pink purple violet olive olv od odg beige khaki khk kaki lime gold golden silver '
  + 'bronze chrome cream wine teal turquoise cyan magenta maroon crimson burgundy sand coyote cb fde rg rgcb ranger dark light bright pale dirty clean rusty rust rusted').split(' '));
const DESIGNS = new Set(('camo camouflage multicam mc mcb mca mct mcal multi arid tropic alpine alp snow snowy winter summer autumn fall spring desert forest woodland wood wooden wdl jungle urban grass '
  + 'marpat m81 m90 aor aor1 aor2 abu acu ocp dcu bdu dpm dtg erdl emr ttsko flecktarn flecktran flora dubok atacs kryptek typhon digital partizan emerson tiger tigerstripe tiger stripe '
  + 'striped check checked plaid pattern skull skulls flag solid plain custom default').split(' '));

const alone = (part: string[]): string => part.join('');
/** Does this part of a name only say which colour or design it is? A number counts: "_1", "_2" are designs of one thing. */
export const isLook = (part: string[]): boolean => look(alone(part)) || part.every(look) || /^\d{1,3}$/.test(alone(part));
const look = (t: string): boolean => COLOURS.has(t) || DESIGNS.has(t);
export const isColour = (word: string): boolean => COLOURS.has(word);
/** Words that say more about the thing in front of them ("SafeLarge", "Barrel_Opened") and are no thing themselves. */
const MORE = new Set(('small medium large big mini micro tall long short open opened closed empty full filled new old left right front rear back upper lower heavy base deployed placed packed folded used worn damaged ruined destroyed broken').split(' '));
export const saysMore = (piece: string): boolean => /^\d+$/.test(piece) || look(piece) || MORE.has(piece);

/** Is `word` in this piece? Whole, or as more of the same ("gloves" has "glove"). `ends`: also at the end of a longer word ("softcap" has "cap"), which is not so for every word: "modified" has no "ied". */
const holds = (piece: string, word: string, ends = false): boolean => piece === word || (word.length >= 3 && ((ends && piece.endsWith(word)) || (piece.startsWith(word) && /^e?s$/.test(piece.slice(word.length)))));

/** Does this word run over at least two of the pieces, and begin or end where one of them does ("RISH|ndgrd" has "hndgrd")? "Woobie|Hoodie" has no "hood". */
function runsOver(part: string[], word: string): boolean {
  const all = alone(part); const cuts = [0]; for (const t of part) cuts.push(cuts[cuts.length - 1]! + t.length);
  for (let i = all.indexOf(word); i >= 0; i = all.indexOf(word, i + 1)) { const end = i + word.length; if ((cuts.includes(i) || cuts.includes(end)) && cuts.some((c) => c > i && c < end)) return true; }
  return false;
}

/**
 * Does the owner's own word stand in this name as a word of its own: from one edge to another, where an edge is an underscore, a digit or a new capital? So "AK" is in "ABC_AK103A" and
 * not in "Pacemaker". One word may run over edges ("Chest_Rig", "D3CRX"), and from three letters on its plural counts too. `mark`: what the mod writes in front of its names (markOf); where
 * that ends is an edge as well, because some mods glue it to the name ("ABCAR15").
 */
export function standsIn(name: readonly string[][], word: string, mark = ''): boolean {
  const cuts = new Set([0]); let all = ''; for (const t of name.flat()) { all += t; cuts.add(all.length); }
  if (mark && all.startsWith(mark)) cuts.add(mark.length);
  const w = pieces(word).flat().join(''); if (!w) return false;
  for (let i = all.indexOf(w); i >= 0; i = all.indexOf(w, i + 1)) { const end = i + w.length; if (cuts.has(i) && (cuts.has(end) || (w.length > 2 && ((all[end] === 's' && cuts.has(end + 1)) || (all.startsWith('es', end) && cuts.has(end + 2)))))) return true; }
  return false;
}

export interface Seen { part: number; /** Its last piece within that part. */ piece: number; /** Its first and last piece, counted through the whole name. */ from: number; to: number }
/**
 * Where a word (or two, "plate carrier") stands in a name, or null. A word may run over pieces ("Bttstck", "Plate|Carrier") or over an underscore ("gun_rack"). `ends`: see `holds`.
 */
export function findWord(name: readonly string[][], word: string, ends = false): Seen | null {
  const wanted = word.split(' '); const joined = wanted.join(''); let before = 0;
  for (let p = 0; p < name.length; p++) {
    const part = name[p]!; const at = (i: number, j: number): Seen => ({ part: p, piece: Math.min(j, part.length - 1), from: before + i, to: before + j });
    for (let i = part.length - wanted.length; i >= 0; i--) if (wanted.every((w, k) => holds(part[i + k]!, w, ends))) return at(i, i + wanted.length - 1);
    if (wanted.length === 2) for (let i = part.length - 1; i >= 0; i--) if (holds(part[i]!, joined)) return at(i, i); // "trashcan" is "trash can"
    if (part.length > 1 && joined.length > 3 && runsOver(part.filter((t) => !/^\d+$/.test(t)), joined)) return at(0, part.length - 1);
    const next = name[p + 1];
    if (wanted.length === 2 && next && holds(alone(part), wanted[0]!) && holds(alone(next), wanted[1]!)) return at(0, part.length + next.length - 1);
    before += part.length;
  }
  return null;
}
