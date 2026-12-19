// `npm run facts`: scan the mods folder(s), rebuild studio/item-facts.sqlite and return a plain-text summary.
// It writes only studio/item-facts.sqlite (inside the project folder). It never writes to a mod, a PBO or any server file.
import { join } from 'node:path';
import { buildFacts, MAX_DEFINITIONS_PER_CLASS } from '@studio/core';
import { scanMods, type ScanOptions } from './scan';
import { FactsStore, SCHEMA } from './store';

export interface FactsCounts {
  modsFound: number; modsRead: number; modsNotRead: number; configFilesRead: number; classesRead: number;
  itemsWithFacts: number; unresolvedBaseClasses: number; itemsWithUnresolvedBase: number; itemsAmbiguous: number; itemsInLoop: number;
  mergedClasses: number; itemsWithConflicts: number; cappedClasses: number;
}
export interface FactsRun { summary: string; counts: FactsCounts; dbPath: string; }

const wrap = (text: string, indent: string, width = 100): string[] => {
  const out: string[] = []; let line = indent;
  for (const w of text.split(/\s+/)) { if (line.length + w.length + 1 > width && line.trim()) { out.push(line); line = indent; } line += (line.trim() ? ' ' : '') + w; }
  if (line.trim()) out.push(line);
  return out;
};

export function runFacts(opts: { repoRoot: string; modsPaths: string[]; /** Test hooks for the scan. */ scan?: ScanOptions }): FactsRun {
  if (!opts.modsPaths.length) throw new Error('No mods folder given. Give the folder that holds your mods, for example: npm run facts -- "D:\\DayZServer\\mods". Or set STUDIO_MODS_PATH.');
  const scan = scanMods(opts.modsPaths, opts.scan); // throws before anything is written if a folder is wrong
  const facts = buildFacts(scan.configs);
  const dbPath = join(opts.repoRoot, 'studio', 'item-facts.sqlite');
  const builtAt = new Date().toISOString();
  const store = new FactsStore(dbPath);
  try { store.rebuild({ items: facts.items, mods: scan.mods, sources: scan.sources, meta: { builtAt, modsPaths: JSON.stringify(opts.modsPaths), schema: SCHEMA } }); }
  finally { store.close(); }

  const notRead = scan.mods.filter((m) => m.status === 'failed');
  const counts: FactsCounts = {
    modsFound: scan.mods.length, modsRead: scan.mods.length - notRead.length, modsNotRead: notRead.length,
    configFilesRead: scan.sources.filter((s) => s.status === 'read').length, classesRead: facts.classesRead,
    itemsWithFacts: facts.items.length, unresolvedBaseClasses: facts.unresolvedBases.length,
    itemsWithUnresolvedBase: facts.chainCounts.unresolved, itemsAmbiguous: facts.chainCounts.ambiguous, itemsInLoop: facts.chainCounts.cycle,
    mergedClasses: facts.mergedClasses, itemsWithConflicts: facts.itemsWithConflicts, cappedClasses: facts.cappedClasses.length,
  };
  const withProblems = scan.sources.filter((s) => s.status === 'error' && scan.mods.find((m) => m.mod === s.mod)?.status === 'read');
  const noConfig = scan.sources.filter((x) => x.status === 'no-config' && scan.mods.find((m) => m.mod === x.mod)?.status === 'read');
  const unreadableItems = facts.items.filter((f) => f.unreadable.length); const unreadable = unreadableItems.length;
  const noted = scan.sources.filter((s) => s.warnings.length).length;
  const L: string[] = [
    'Item facts summary', '------------------',
    `Mods folder${opts.modsPaths.length > 1 ? 's' : ''}: ${opts.modsPaths.join('; ')}`,
    `Mods found: ${counts.modsFound}`, `Mods read: ${counts.modsRead}`, `Mods that could not be read: ${counts.modsNotRead}`,
  ];
  for (const m of notRead) L.push(...wrap(`${m.mod}: ${m.reason}`, '  ').map((l, i) => (i ? '    ' + l.trim() : l)));
  L.push(`Config files read: ${counts.configFilesRead}`);
  if (scan.multiConfig.pbos) L.push(`PBOs that held more than one config: ${scan.multiConfig.pbos} (${scan.multiConfig.files} config files)`);
  if (withProblems.length) {
    L.push(`Config files that could not be read in mods that were otherwise read: ${withProblems.length}`);
    for (const s of withProblems.slice(0, 20)) L.push(...wrap(`${s.sourceFile}: ${s.error}`, '  ').map((l, i) => (i ? '    ' + l.trim() : l)));
    if (withProblems.length > 20) L.push(`  (and ${withProblems.length - 20} more, see the config_sources table)`);
  }
  if (noConfig.length) {
    L.push(...wrap(`${noConfig.length} PBO file${noConfig.length === 1 ? '' : 's'} had no config (textures, models or data only): ${noConfig.slice(0, 20).map((x) => x.sourceFile).join(', ')}${noConfig.length > 20 ? `, and ${noConfig.length - 20} more (see the config_sources table)` : ''}`, '  ').map((l, i) => (i ? '    ' + l.trim() : l.trim())));
  }
  if (scan.droppedLoose) L.push(`Loose config classes dropped because a PBO of the same mod defines the same class: ${scan.droppedLoose} (details in the config_sources table)`);
  if (scan.linkedMods.total) L.push(`Mod folders that are links: ${scan.linkedMods.total} (read: ${scan.linkedMods.read}, not read: ${scan.linkedMods.total - scan.linkedMods.read})`);
  if (scan.links.length) {
    L.push(`Links inside mods that were skipped (not followed): ${scan.links.length}`);
    for (const l of scan.links.slice(0, 20)) L.push(`  ${l.name}: ${l.reason}`);
    if (scan.links.length > 20) L.push(`  (and ${scan.links.length - 20} more)`);
  }
  for (const n of scan.notices) L.push(...wrap(n, '  ').map((l, i) => (i ? '    ' + l.trim() : l.trim())));
  if (noted) L.push(`Config files with notes (for example #include or #define not expanded): ${noted}`);
  L.push(`Classes read: ${counts.classesRead}`, `Items with facts: ${counts.itemsWithFacts}`,
    `Unresolved parent classes: ${counts.unresolvedBaseClasses} (items stopping at one: ${counts.itemsWithUnresolvedBase})`);
  for (const u of facts.unresolvedBases.slice(0, 25)) L.push(`  ${u.base} (${u.items} item${u.items === 1 ? '' : 's'})`);
  if (facts.unresolvedBases.length > 25) L.push(`  (and ${facts.unresolvedBases.length - 25} more, see the item_facts table)`);
  if (unreadable) {
    L.push(`Items with values Studio could not read: ${unreadable}`);
    for (const f of unreadableItems.slice(0, 10)) L.push(...wrap(`${f.mod}/${f.classname}: ${f.unreadable.join(', ')}`, '  ').map((l, i) => (i ? '    ' + l.trim() : l)));
    if (unreadable > 10) L.push(`  (and ${unreadable - 10} more, see the unreadable column of the item_facts table)`);
  }
  L.push(`Classes defined in more than one config and merged into one: ${counts.mergedClasses}`);
  if (facts.cappedClasses.length) {
    L.push(`Classes where some definitions were not used (more than ${MAX_DEFINITIONS_PER_CLASS} of them, or too large to merge): ${facts.cappedClasses.length}`);
    for (const c of facts.cappedClasses.slice(0, 10)) L.push(`  ${c.section}/${c.classname}: ${c.used} of ${c.definitions} definitions used (${c.reason === 'cost' ? 'too large to merge' : 'too many'})`);
    if (facts.cappedClasses.length > 10) L.push(`  (and ${facts.cappedClasses.length - 10} more)`);
  }
  if (counts.itemsWithConflicts) {
    L.push(`Items with facts in conflict (definitions that nothing puts in order give different values; the value is left empty): ${counts.itemsWithConflicts}`);
    const worst = facts.items.filter((f) => f.conflicts.length).sort((a, b) => b.conflicts.length - a.conflicts.length || (a.mod + a.classname < b.mod + b.classname ? -1 : 1)).slice(0, 10);
    for (const f of worst) L.push(...wrap(`${f.mod}/${f.classname}: ${f.conflicts.map((c) => `${c.fact} (${c.mods.join(', ')})`).join('; ')}`, '  ').map((l, i) => (i ? '    ' + l.trim() : l)));
    if (counts.itemsWithConflicts > 10) L.push(`  (and ${counts.itemsWithConflicts - 10} more, see the conflicts column of the item_facts table)`);
  }
  if (counts.itemsAmbiguous) L.push(`Items whose class or a parent class has definitions that name different parents (not guessed): ${counts.itemsAmbiguous}`);
  if (counts.itemsInLoop) L.push(`Items whose parent chain loops (not used): ${counts.itemsInLoop}`);
  L.push(`Built: ${builtAt}`, 'Written: studio/item-facts.sqlite (rebuilt from scratch; no server or mod file was changed)');
  return { summary: L.join('\n'), counts, dbPath };
}
