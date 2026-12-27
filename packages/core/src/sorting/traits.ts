// What is known about an item, put in one form whichever source says it: the mods' own config files (facts.ts) or the list another server publishes (item-list.ts).
// The two measure in their own ways, so a number is only ever compared with one from the same source.
import type { ItemFact } from '../facts';
import type { ItemList, ListItem } from '../item-list';
import { pieces } from './words';

export type Measure = 'damage' | 'rate' | 'length' | 'speed' | 'weight' | 'width' | 'area' | 'capacity' | 'cargo' | 'bullet' | 'melee' | 'heat' | 'zoom' | 'energy' | 'water' | 'quantity' | 'noise' | 'recoil' | 'sway' | 'durability';
export type Numbers = Partial<Record<Measure, number>>;
export interface Traits {
  /** The name players see, and what the list calls its kind ("Magazines", "Vest"). */
  shown: string | null; calls: string | null;
  /** The broad heading the list has it under ("Vehicle Parts"). */ heading: string | null;
  /** `from`: which of the two sources says so. */
  slots: { name: string; from: 'mods' | 'list' }[];
  /** The classes it is made from, nearest first. */
  parents: { name: string; from: 'mods' | 'list' }[];
  /** By the mods' own files: the words in the names of the slots it goes in, in small letters. */
  places: ReadonlySet<string>;
  /** The rounds that go into it, in small letters. */
  rounds: string[];
  /** By the mods' own files: the bullet a magazine is made for, in small letters. Their files name that and not the rounds. */
  bullets: string[];
  /** It fires more than one shot for one pull of the trigger. Null: not known. */
  automatic: boolean | null; gun: boolean;
  numbers: { mods: Numbers; list: Numbers };
}

const num = (v: unknown): number | undefined => { const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN; return Number.isFinite(n) ? n : undefined; };
const put = (into: Numbers, key: Measure, v: number | undefined): void => { if (v !== undefined && into[key] === undefined) into[key] = v; };

/** The list's own names for its facts. One it no longer uses is simply not known. */
const LISTED: Record<string, Measure> = {
  'Damage (Health)': 'damage', 'Fire Rate (rpm)': 'rate', 'Length (m)': 'length', 'Muzzle Speed (m/s)': 'speed', 'Speed (m/s)': 'speed', 'Weight (g)': 'weight', Capacity: 'capacity', 'Rounds In Box': 'capacity', 'Rounds Per Stack': 'capacity',
  'Cargo Slots': 'cargo', 'Bullet Protection %': 'bullet', 'Melee Protection %': 'melee', 'Heat Isolation': 'heat', 'Zoom (x)': 'zoom', 'Energy (whole item)': 'energy', 'Water (whole item)': 'water', Quantity: 'quantity',
  'Noise Change %': 'noise', 'Recoil Change %': 'recoil', 'Sway Change %': 'sway', Durability: 'durability',
};

function fromList(it: ListItem, list: ItemList, t: Traits): void {
  const n = t.numbers.list; const f = it.facts;
  t.shown = it.name;
  const calibre = f['Rounds'] !== undefined || f['Takes Rounds'] !== undefined; // the group of a gun or a magazine is its ammunition, which says nothing about its kind
  t.calls = (calibre ? undefined : f['Group']) || null; t.heading = it.category || null;
  for (const s of [f['Worn Slot'], f['Fits Slot']]) if (s) t.slots.push(...s.split(', ').map((name) => ({ name, from: 'list' as const })));
  for (const [field, key] of Object.entries(LISTED)) put(n, key, num(f[field]));
  const size = /^(\d+)x(\d+)$/.exec(f['Size'] ?? '');
  if (size) { put(n, 'width', Number(size[1])); put(n, 'area', Number(size[1]) * Number(size[2])); }
  if (t.gun = t.gun || f['Fire Rate (rpm)'] !== undefined) t.automatic ??= /auto|burst/i.test(f['Fire Modes'] ?? '');
  // clothing without these says nothing about them, which means none
  if (f['Worn Slot']) { put(n, 'bullet', 0); put(n, 'melee', 0); put(n, 'cargo', 0); }
  const line = f['Rounds'] ?? f['Takes Rounds'] ?? f['Box Of'];
  if (line && !t.rounds.length) t.rounds = list.named(line).map((x) => x.classNames[0] ?? x.name).map((x) => x.toLowerCase());
  const base = f['Built On']; if (base && !t.parents.length) t.parents = [{ name: base, from: 'list' }];
}

const total = (v: unknown): number | undefined => (Array.isArray(v) ? (v.length ? v.reduce<number>((a, b) => a * (typeof b === 'number' ? b : NaN), 1) : 0) : num(v));
function fromMods(facts: readonly ItemFact[], t: Traits): void {
  const n = t.numbers.mods;
  for (const f of facts) {
    if (f.chainStatus !== 'ambiguous' && f.chainStatus !== 'cycle') t.parents.push(...f.parentChain.slice(1).map((name) => ({ name, from: 'mods' as const })));
    t.slots.push(...(f.slot ?? []).map((name) => ({ name, from: 'mods' as const })));
    if (f.chamberableFrom?.length) { t.gun = t.gun || f.section.toLowerCase() === 'cfgweapons'; t.rounds.push(...f.chamberableFrom.map((x) => x.toLowerCase())); }
    if (f.ammo && !f.parentChain.includes('Ammunition_Base')) t.bullets.push(...[f.ammo].flat().map((x) => x.toLowerCase())); // ammunition does not take a bullet, it is one
    put(n, 'weight', f.weight); put(n, 'durability', f.damage['DamageSystem.GlobalHealth.Health.hitpoints']);
    if (f.itemSize?.length === 2) { put(n, 'width', f.itemSize[0]); put(n, 'area', f.itemSize[0]! * f.itemSize[1]!); }
    put(n, 'capacity', num(f.capacity.count)); put(n, 'cargo', num(total(f.capacity.itemsCargoSize))); put(n, 'quantity', num(f.capacity.varQuantityMax));
    put(n, 'damage', f.damage['DamageApplied.Health.damage'] ?? f.damage.hit); put(n, 'speed', f.damage.initSpeed ?? f.damage.typicalSpeed);
  }
}

/** "weaponButtstockM4" and "weaponButtstockMP5" are both for a stock. That something goes on a weapon says little. */
const placesOf = (slots: readonly string[]) => new Set(slots.flatMap((s) => pieces(s).flat()).filter((w) => w.length > 2 && w !== 'weapon' && !/^\d+$/.test(w)));

export function traitsOf(facts: readonly ItemFact[], listed: ListItem | null | undefined, list: ItemList | null): Traits {
  const t: Traits = { shown: null, calls: null, heading: null, slots: [], places: new Set(), parents: [], rounds: [], bullets: [], automatic: null, gun: false, numbers: { mods: {}, list: {} } };
  if (facts.length) { fromMods(facts, t); t.places = placesOf(t.slots.map((s) => s.name)); } // the owner's own files come first
  if (listed && list) fromList(listed, list, t);
  t.rounds = [...new Set(t.rounds)];
  return t;
}
