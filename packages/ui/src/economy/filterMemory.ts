// Step T2 (DV-058, owner 15 Dec 2026): Economy remembers whether its filters are showing and which Group, Tier and Usage filters were
// chosen, for each types file, after Studio is closed and reopened. Stored only in this browser's localStorage (on the owner's PC),
// under one versioned key. Never written to server files, the working copy or Git. Search text is not remembered.
// Anything stored that is unreadable, of the wrong shape, or names something the file no longer has is ignored: never an error.

export interface FilterChoice { open: boolean; group: string; tier: string; usage: string }
export const DEFAULT_FILTERS: FilterChoice = Object.freeze({ open: false, group: 'all', tier: 'All', usage: 'All' }) as FilterChoice;
export const FILTER_MEMORY_KEY = 'studio.economy.filters.v1';

interface Stored { files: Record<string, FilterChoice> }

function readAll(): Stored {
  try {
    const raw = localStorage.getItem(FILTER_MEMORY_KEY);
    if (!raw) return { files: {} };
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return { files: {} };
    const files = (v as { files?: unknown }).files;
    if (!files || typeof files !== 'object' || Array.isArray(files)) return { files: {} };
    const out: Record<string, FilterChoice> = {};
    for (const [path, c] of Object.entries(files as Record<string, unknown>)) {
      if (!c || typeof c !== 'object' || Array.isArray(c)) continue;
      const o = c as Record<string, unknown>;
      if (typeof o.open !== 'boolean' || typeof o.group !== 'string' || typeof o.tier !== 'string' || typeof o.usage !== 'string') continue;
      out[path] = { open: o.open, group: o.group, tier: o.tier, usage: o.usage };
    }
    return { files: out };
  } catch { return { files: {} }; }
}

/** The remembered choice for one types file. A name the file no longer has goes back to "All"; nothing stored gives the default (folded). */
export function loadFilters(file: string, known: { groups: string[]; tiers: string[]; usages: string[] }): FilterChoice {
  const c = readAll().files[file];
  if (!c) return { ...DEFAULT_FILTERS };
  return {
    open: c.open,
    group: known.groups.includes(c.group) ? c.group : DEFAULT_FILTERS.group,
    tier: known.tiers.includes(c.tier) ? c.tier : DEFAULT_FILTERS.tier,
    usage: known.usages.includes(c.usage) ? c.usage : DEFAULT_FILTERS.usage,
  };
}

/** Remembers the choice for one types file. A browser that refuses storage is ignored (the screen works the same, it just forgets). */
export function saveFilters(file: string, c: FilterChoice): void {
  try {
    const all = readAll();
    all.files[file] = { open: !!c.open, group: String(c.group), tier: String(c.tier), usage: String(c.usage) };
    localStorage.setItem(FILTER_MEMORY_KEY, JSON.stringify(all));
  } catch { /* storage refused: nothing to do */ }
}
