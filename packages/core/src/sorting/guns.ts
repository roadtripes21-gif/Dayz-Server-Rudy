// Which group a gun belongs to when no word says it: from what it fires and how, compared with the guns whose group is known (from the owner's own Market files, or from their name).
import type { Clue, KindInput } from './kind';
import { likeness } from './match';

export interface KnownGun { input: KindInput; group: string }
/** Shorter than this, an automatic rifle is a carbine (metres). */
const SHORT = 0.75;
const LONG_GUNS = new Set(['assault-rifles', 'carbines', 'sniper-rifles', 'hunting-rifles']);
const HAND = new Set(['pistols', 'smgs']);
/** Every kind of gun there is in the start list. */
export const GUN_KINDS: ReadonlySet<string> = new Set([...LONG_GUNS, ...HAND, 'shotguns', 'launchers']);

/** Reads the group of a gun from its measurements. `known` are guns with a known group; the gun itself is never one of them. */
export function gunReader(known: readonly KnownGun[]): (i: KindInput) => Clue | null {
  const byRound = new Map<string, Map<string, number>>();
  for (const k of known) for (const r of k.input.traits.rounds) { const m = byRound.get(r) ?? new Map<string, number>(); m.set(k.group, (m.get(k.group) ?? 0) + 1); byRound.set(r, m); }
  /** Is this a round for pistols? Then a fully automatic gun that fires it is a submachine gun. */
  const pistolRound = (rounds: readonly string[]) => { let hand = 0, all = 0; for (const r of rounds) for (const [g, n] of byRound.get(r) ?? []) { all += n; if (HAND.has(g)) hand += n; } return all > 0 && hand * 2 > all; };
  return (i) => {
    const t = i.traits; if (!t.gun) return null;
    const near = known.map((k) => ({ k, d: likeness(i, k.input)?.distance ?? Infinity })).filter((x) => x.k.input.name !== i.name).sort((a, b) => a.d - b.d).slice(0, 5);
    const best = near[0]; if (!best || best.d > 0.75) return null;
    // far from every known gun: then the nearest five have to agree
    const far = best.d > 0.3; if (far && near.filter((x) => x.k.group === best.k.group).length < 3) return null;
    let group = best.k.group; let saw = `built like ${best.k.input.name}`;
    const length = t.numbers.list.length ?? t.numbers.mods.length;
    if (t.automatic && pistolRound(t.rounds) && group !== 'pistols') { group = 'smgs'; saw = 'automatic, and it fires pistol rounds'; }
    else if (t.automatic && length !== undefined && length < SHORT && LONG_GUNS.has(group)) { group = 'carbines'; saw = `an automatic rifle of only ${length} m`; }
    const basis = likeness(i, best.k.input)!.compared.every((c) => c.from === 'mods') ? 'mods' as const : 'list' as const;
    return { from: 'stats', basis, group, weight: group === 'carbines' && best.k.group !== 'carbines' ? 4 : best.d < 0.15 ? 2.5 : far ? 1 : 1.5, saw };
  };
}
