// Which mods the owner put through the engine, at what percentage, and which colours share: remembered after Studio is closed. Only in this browser on his PC, like the filters of Economy
// (economy/filterMemory.ts): never in a server file, the working copy or Git, and nothing follows from it before he sends and approves. Anything stored that cannot be read is ignored.
import { PERCENT_MAX } from '@studio/core/src/percent';

export interface Choices { /** By mod: its items go through the engine. */ engine: Readonly<Record<string, boolean>>; /** By mod, where he changed it. */ percents: Readonly<Record<string, number>>; /** Colours share one item's stock. */ share: boolean; /** By family: his own choice for this one. */ shares: Readonly<Record<string, boolean>> }
export const FIRST: Choices = { engine: {}, percents: {}, share: true, shares: {} };
export const STOCK_MEMORY_KEY = 'studio.stock.choices.v1';
export const isPercent = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= PERCENT_MAX;

export function loadChoices(): Choices {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(STOCK_MEMORY_KEY) ?? 'null'); if (!v || typeof v !== 'object') return FIRST; const o = v as Record<string, unknown>;
    const only = <T,>(x: unknown, ok: (y: unknown) => y is T): Record<string, T> => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).filter((e): e is [string, T] => ok(e[1]))) : {});
    const yes = (y: unknown): y is boolean => typeof y === 'boolean';
    return { engine: only(o.engine, yes), percents: only(o.percents, isPercent), share: o.share !== false, shares: only(o.shares, yes) };
  } catch { return FIRST; }
}
export function saveChoices(c: Choices): void { try { localStorage.setItem(STOCK_MEMORY_KEY, JSON.stringify(c)); } catch { /* the browser refuses storage: the screen works the same, it only forgets */ } }
