// What the Suggestions screen for loot shows. Read only: every change is a proposal (kinds.ts).
import { amountFor, sortItems, startPercent, stockMatch, type StockItem, type StockMatch } from '@studio/core';
import { bad, notFound } from '../api/errors';
import type { FeatureTools } from '../api/features';
import { groupsIn, withoutMarket } from '../api/subcategories';
import { economyHistory, remembered, type Remembered } from '../batch/economy';
import { sharedReader, type SortingNow } from '../sorting/read';
import { stockItems } from './items';

interface LootFile { path: string; mod: string | null; items: Map<string, StockItem>; known: Remembered }

/** Studio can show these amounts, but the owner should know that something about the file is not as usual (the same cases as on Economy). */
function doubt({ path, known }: LootFile): string[] {
  return [
    ...(known.knownAs ? [`Git knows ${path} as ${known.knownAs}, with other capital letters. A change to it cannot be saved before it has that name again.`] : []),
    ...(known.unsaved ? [`${path} is not saved in Git yet, so a change to it cannot be saved yet. Studio takes the numbers in the file as its 100%.`] : []),
    ...(known.mayBe ? [`${path} may be ${known.mayBe.slice(0, 3).join(' or ')} under a new name. Studio could not tell, so it takes the numbers this file came in with as its 100%.`] : []),
  ];
}

export function routes({ route, ws, files, exclusive }: FeatureTools): void {
  const reader = sharedReader(ws, files);
  const read = () => exclusive(async () => {
    const now = await reader.now(); const history = await economyHistory(ws.repoRoot); const loot: LootFile[] = [];
    for (const f of now.files) { const { doc } = await ws.types(f.path); const known = await remembered(ws.repoRoot, history, f.path, doc); loot.push({ path: f.path, mod: f.mod, items: stockItems(doc, known, known.parts.size ? { list: now.list, of: groupsIn(f.path, now.sorting, now.list) } : null), known }); }
    // a vanilla item's 100%, not the number its category's percentage makes of it now: else a percentage would count twice
    const stock = new Map(loot.filter((f) => f.mod === null).flatMap((f) => [...f.items.values()].map((i) => [i.name, i.stock?.nominal ?? i.nominal ?? 0] as const)));
    return { now, loot, stockOf: (name: string) => stock.get(name) };
  });
  const nameOf = (now: SortingNow, group: string | null) => now.list.groups.find((g) => g.id === group)?.name ?? null;

  route('GET', '/api/stock', async () => {
    const { now, loot, stockOf } = await read(); const of = new Map(loot.map((f) => [f.path, f]));
    /** By category: on the map now, how much of that is the map's own, and what the map's own came in with. */ const totals = new Map<string | null, { now: number; own: number; first: number }>();
    for (const f of now.files) for (const e of f.entries) {
      const t = totals.get(e.category) ?? { now: 0, own: 0, first: 0 }; totals.set(e.category, t); const v = e.nominal?.value ?? 0; t.now += v;
      if (f.mod === null) { t.own += v; t.first += of.get(f.path)!.items.get(e.name)!.first?.nominal ?? v; }
    }
    // an item only the owner sorts is a row of its own on Sorting; its amount it shares with the rest of its family all the same
    const parts = new Map<object, typeof now.sorting.families>(); for (const f of now.sorting.families) { const at = f.whole ?? f; const p = parts.get(at); if (p) p.push(f); else parts.set(at, [f]); }
    // F-387: with a stock such an item is still nowhere: every tier in its entry is one that is no place on the map
    const zones = new Set(now.unread.some((u) => u.own) ? [] : now.sorting.zones); /* while a file of the map cannot be read, nobody knows which tiers are places (F-688) */ const lost = new Map(now.files.map((f) => [f.path, new Map(f.entries.filter((e) => zones.size > 0 && e.tiers.length > 0 && !e.tiers.some((t) => zones.has(t))).map((e) => [e.name, e.tiers]))]));
    const families = [...parts.values()].map((rows) => {
      const f = { ...rows[0]!, ...rows[0]!.whole }; const items = [...new Set(rows.flatMap((r) => r.items.map((i) => i.name)))].map((name) => of.get(f.path)!.items.get(name)!);
      // a family of "all": items that only have the same mistake in their tiers in common. They are not alike, so there is no amount for them
      const adrift = items.flatMap((i) => { const t = i.locked ? undefined : lost.get(f.path)!.get(i.name); return t ? [t] : []; });
      return { id: f.id, path: f.path, mod: f.mod!, name: f.name, differ: f.differ, category: f.category, group: nameOf(now, f.group), items, ...(adrift.length ? { nowhere: { items: adrift.length, tiers: [...new Set(adrift.flat())] } } : {}), match: f.differ === 'all' ? null : stockMatch(now.sorting.why(rows[0]!.id)!.match, stockOf) };
    });
    const mods = [...new Set(families.map((f) => f.mod))].map((mod) => {
      // what the mod would add at 100% to what the map had by itself, from the amounts both came in with: so it stays the same after an approval
      const adds = new Map<string, number>();
      for (const f of families) if (f.mod === mod && f.match) for (const i of f.items) if (i.category !== null && i.first) adds.set(i.category, (adds.get(i.category) ?? 0) + amountFor(f.match.stock, 100, f.items.length).each - i.first.nominal);
      return { mod, items: now.files.reduce((n, f) => n + (f.mod === mod ? f.entries.length : 0), 0), start: startPercent([...adds].map(([category, n]) => ({ category, adds: n, own: totals.get(category)?.first ?? 0 }))) };
    });
    return { body: {
      categories: [...now.names.categories], totals: [...totals].map(([category, t]) => ({ category, now: t.now, own: t.own })), mods, families,
      percents: loot.flatMap((f) => [...f.known.percents].filter(([, p]) => p !== 100).map(([category, percent]) => ({ path: f.path, category, percent }))),
      own: now.files.reduce((n, f) => n + (f.mod === null ? f.entries.length : 0), 0), unread: now.unread, unreadMods: now.unreadMods, elsewhere: withoutMarket(now), sources: now.sources, doubts: loot.flatMap(doubt),
    } };
  });

  /** The map's own items, for the ones the owner wants a suggestion for too. The id has an item in it: Hatchback_02, and its colours Hatchback_02_Black and Hatchback_02_Blue, are two families with one name. */
  route('GET', '/api/stock/own', async () => {
    const { now, loot } = await read(); const of = new Map(loot.map((f) => [f.path, f]));
    return { body: { families: now.sorting.ownFamilies.map((f) => ({ id: `${f.path}\0${f.name}\0${f.category ?? ''}\0${f.group ?? ''}\0${f.items[0]}`, path: f.path, mod: null, name: f.name, differ: f.differ, category: f.category, group: nameOf(now, f.group), items: f.items.map((name) => of.get(f.path)!.items.get(name)!), match: null })) } };
  });
  /** One vanilla family looked at as if a mod had brought it: the closest of all the other vanilla items. */
  const asked = new WeakMap<SortingNow, Map<string, ReturnType<typeof likeOthers>>>();
  const likeOthers = (now: SortingNow, names: ReadonlySet<string>) => {
    const own = now.input.files.filter((f) => f.mod === null); const mine = own.flatMap((f) => f.entries.filter((e) => names.has(e.name)).map((e) => ({ path: f.path, e })));
    const s = sortItems({ ...now.input, files: [...own.map((f) => ({ ...f, entries: f.entries.filter((e) => !names.has(e.name)) })), { path: mine[0]!.path, mod: 'vanilla', entries: mine.map((x) => x.e) }] });
    return s.why(s.families[0]!.id)?.match ?? null;
  };
  route('POST', '/api/stock/like', async ({ body }): Promise<{ body: { match: StockMatch | null } }> => {
    const names = body?.names; if (!Array.isArray(names) || !names.length || !names.every((n) => typeof n === 'string')) throw bad('Say which items.');
    const { now, stockOf } = await read(); const family = now.sorting.ownFamilies.find((f) => f.items.length === names.length && names.every((n: string) => f.items.includes(n))); if (!family) throw notFound('Those items are not together any more. Load the screen again.');
    const known = asked.get(now) ?? asked.set(now, new Map()).get(now)!; const key = `${family.path}\0${family.items.join('\0')}`; if (!known.has(key)) known.set(key, likeOthers(now, new Set(family.items)));
    return { body: { match: stockMatch(known.get(key)!, stockOf) } };
  });
}
