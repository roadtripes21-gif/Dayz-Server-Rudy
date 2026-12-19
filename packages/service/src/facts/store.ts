// studio/item-facts.sqlite: the item-facts table (O-013). It is local, git-ignored and fully rebuildable from the mods'
// own files: a rebuild replaces every row in one transaction and never touches a server file.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ItemFact } from '@studio/core';

export interface ModRow { mod: string; status: 'read' | 'failed'; reason: string | null; configFiles: number; path?: string; }
export interface SourceRow { mod: string; sourceFile: string; status: 'read' | 'error' | 'no-config'; error: string | null; configHash: string | null; classes: number; warnings: string[]; }
export interface FactsData { items: ItemFact[]; mods: ModRow[]; sources: SourceRow[]; meta: Record<string, string>; }

/** Schema 3 (step 6e): one row per effective class, with defined_in and conflicts. */
export const SCHEMA = '3';
const json = (v: unknown): string | null => (v === undefined ? null : JSON.stringify(v));

const TABLES = ['item_facts', 'config_sources', 'mods', 'meta'];
const DDL = `
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS mods (mod TEXT PRIMARY KEY, path TEXT, status TEXT NOT NULL, reason TEXT, config_files INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS config_sources (mod TEXT NOT NULL, source_file TEXT NOT NULL, status TEXT NOT NULL, error TEXT, config_hash TEXT, classes INTEGER NOT NULL, warnings TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS item_facts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        mod TEXT NOT NULL, source_file TEXT NOT NULL, section TEXT NOT NULL, classname TEXT NOT NULL,
        parent TEXT, parent_chain TEXT NOT NULL, chain_status TEXT NOT NULL, unresolved_base TEXT, ambiguous_mods TEXT, base_mods TEXT NOT NULL,
        scope REAL, slot TEXT, ammo TEXT, magazines TEXT, chamberable_from TEXT, attachments TEXT,
        damage TEXT NOT NULL, protection TEXT NOT NULL, weight REAL, item_size TEXT, capacity TEXT NOT NULL, inherited_from TEXT NOT NULL, unreadable TEXT NOT NULL DEFAULT '[]',
        defined_in TEXT NOT NULL DEFAULT '[]', conflicts TEXT NOT NULL DEFAULT '[]',
        entry_hash TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS item_facts_class ON item_facts (classname COLLATE NOCASE);
      CREATE INDEX IF NOT EXISTS item_facts_mod ON item_facts (mod);`;
const schemaOf = (db: DatabaseSync): string | undefined => { try { return (db.prepare("SELECT value FROM meta WHERE key='schema'").get() as { value: string } | undefined)?.value; } catch { return undefined; } };

/** The only way any reader may open the facts database: read-only. It never creates the file, never drops or changes anything,
 *  and a database from another schema is reported, not touched (6e). Only `npm run facts` (FactsStore.rebuild) may rebuild it. */
export class FactsSchemaError extends Error { constructor(public found: string | undefined) { super(`The facts database was built by a different version of Studio (schema ${found ?? 'unknown'}, this Studio reads schema ${SCHEMA}). Run npm run facts to rebuild it. Nothing in the file was changed.`); this.name = 'FactsSchemaError'; } }
export class FactsReader {
  private constructor(private db: DatabaseSync, readonly schema: string) {}
  static open(path: string): FactsReader {
    if (path !== ':memory:' && !existsSync(path)) throw new Error('There is no facts database yet. Run npm run facts first.');
    const db = new DatabaseSync(path, { readOnly: true });
    try { const v = schemaOf(db); if (v !== SCHEMA) throw new FactsSchemaError(v); return new FactsReader(db, v); }
    catch (e) { try { db.close(); } catch { /* already closed */ } throw e; }
  }
  close(): void { this.db.close(); }
  countItems(): number { return (this.db.prepare('SELECT COUNT(*) AS n FROM item_facts').get() as { n: number }).n; }
  /** Runs a query on the read-only connection (a write would fail). */
  all<T = Record<string, unknown>>(sql: string, ...params: (string | number | null)[]): T[] { return this.db.prepare(sql).all(...params) as T[]; }
}

/** The writer: used only by `npm run facts` (run.ts). Opening it changes nothing; rebuild() is one transaction. */
export class FactsStore {
  private db: DatabaseSync;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
  }
  close(): void { this.db.close(); }
  countItems(): number { try { return (this.db.prepare('SELECT COUNT(*) AS n FROM item_facts').get() as { n: number }).n; } catch { return 0; } }

  /** Replaces the whole table. All or nothing: if anything fails the old rows stay. */
  rebuild(d: FactsData): void {
    this.db.exec('BEGIN');
    try {
      // A database from another schema is rebuildable from the mods' own files, so it is dropped, not migrated (F-025) - inside this transaction, so a failed rebuild leaves it as it was.
      if (schemaOf(this.db) !== SCHEMA) for (const t of TABLES) this.db.exec(`DROP TABLE IF EXISTS ${t}`);
      this.db.exec(DDL);
      for (const t of TABLES) this.db.exec(`DELETE FROM ${t}`);
      this.db.exec("DELETE FROM sqlite_sequence WHERE name='item_facts'");
      const m = this.db.prepare('INSERT INTO mods (mod, path, status, reason, config_files) VALUES (?,?,?,?,?)');
      for (const x of d.mods) m.run(x.mod, x.path ?? null, x.status, x.reason, x.configFiles);
      const s = this.db.prepare('INSERT INTO config_sources (mod, source_file, status, error, config_hash, classes, warnings) VALUES (?,?,?,?,?,?,?)');
      for (const x of d.sources) s.run(x.mod, x.sourceFile, x.status, x.error, x.configHash, x.classes, JSON.stringify(x.warnings));
      const i = this.db.prepare(`INSERT INTO item_facts (mod, source_file, section, classname, parent, parent_chain, chain_status, unresolved_base, ambiguous_mods, base_mods,
        scope, slot, ammo, magazines, chamberable_from, attachments, damage, protection, weight, item_size, capacity, inherited_from, unreadable, defined_in, conflicts, entry_hash)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
      for (const f of d.items) {
        i.run(f.mod ?? null, f.sourceFile ?? null, f.section ?? null, f.classname ?? null, f.parent ?? null, json(f.parentChain) ?? null, f.chainStatus ?? null,
          f.unresolvedBase ?? null, json(f.ambiguousMods), json(f.baseMods) ?? null, f.scope ?? null, json(f.slot), json(f.ammo), json(f.magazines), json(f.chamberableFrom),
          json(f.attachments), json(f.damage) ?? null, json(f.protection) ?? null, f.weight ?? null, json(f.itemSize), json(f.capacity) ?? null, json(f.inheritedFrom) ?? null, JSON.stringify(f.unreadable ?? []), JSON.stringify(f.definedIn ?? []), JSON.stringify(f.conflicts ?? []), f.entryHash ?? null);
      }
      const k = this.db.prepare('INSERT INTO meta (key, value) VALUES (?,?)');
      for (const [a, b] of Object.entries({ ...d.meta, schema: SCHEMA })) k.run(a, b);
      this.db.exec('COMMIT');
    } catch (e) {
      try { this.db.exec('ROLLBACK'); } catch { /* already rolled back */ }
      throw e;
    }
  }
}
