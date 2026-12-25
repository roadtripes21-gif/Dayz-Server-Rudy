// Reads studio/item-facts.sqlite, the facts that `npm run facts` took from the mods' own files (facts/store.ts), and gives them back in the form they were written in
// (ItemFact). Read only: the file is opened, asked and closed again for each request, so Studio holds it for a moment only (`npm run facts` cannot save in that moment).
import type { ItemFact } from '@studio/core';
import { FactsReader } from '../facts/store';

const list = <T>(v: unknown): T => JSON.parse(v as string) as T;
const maybe = <T>(v: unknown): T | undefined => (v === null ? undefined : (JSON.parse(v as string) as T));
const plain = <T>(v: unknown): T | undefined => (v === null ? undefined : (v as T));

/** The columns that hold no number and no plain text hold JSON. A fact the file does not have is left out, as in ItemFact. */
function toFact(r: Record<string, unknown>): ItemFact {
  const f: ItemFact = {
    mod: r.mod as string, sourceFile: r.source_file as string, section: r.section as string, classname: r.classname as string,
    parent: r.parent as string | null, parentChain: list(r.parent_chain), chainStatus: r.chain_status as ItemFact['chainStatus'], baseMods: list(r.base_mods),
    unresolvedBase: plain(r.unresolved_base), ambiguousMods: maybe(r.ambiguous_mods), definedIn: list(r.defined_in), conflicts: list(r.conflicts),
    scope: plain(r.scope), slot: maybe(r.slot), ammo: maybe(r.ammo), magazines: maybe(r.magazines), chamberableFrom: maybe(r.chamberable_from), attachments: maybe(r.attachments),
    damage: list(r.damage), protection: list(r.protection), weight: plain(r.weight), itemSize: maybe(r.item_size), capacity: list(r.capacity),
    inheritedFrom: list(r.inherited_from), unreadable: list(r.unreadable), entryHash: r.entry_hash as string,
  };
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined)) as unknown as ItemFact;
}

/** One item's facts (capitals ignored, as the game does), or everything in the file. A class can stand in two sections of a mod's file, so one name can give two answers. */
export function readFacts(path: string, className?: string): ItemFact[] {
  const file = FactsReader.open(path);
  try {
    const rows = className === undefined ? file.all('SELECT * FROM item_facts ORDER BY id') : file.all('SELECT * FROM item_facts WHERE classname = ? COLLATE NOCASE ORDER BY id', className);
    return rows.map(toFact);
  } finally { file.close(); }
}
