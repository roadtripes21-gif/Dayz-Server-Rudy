// Studio's own file for the AI: the locked key, the owner's limit and switches, and what every request cost. It is ai.sqlite in a folder of the owner's Windows account, outside the data
// folder and the program folder, so that the key is never near the Git history, an export or a copy of the server files, and a new data folder does not start the counting again.
// Since version 2 it also holds what was sent about each item and what came back (GR-102: the owner can see it afterwards), and which items he wants a second opinion on.
// The file is opened for each question and closed again. It is made when something is first kept in it; before that everything has its starting value and there is no file.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ApiError } from '../api/errors';
import { JOBS, millionths, type JobId } from './cost';

export const AI_FILE = 'ai.sqlite';
/** The owner's limit to begin with, in pence: GBP 20 a month (D-007, D-021). */
export const FIRST_LIMIT = 2_000;
const VERSION = 2;
const DDL = `
  CREATE TABLE settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE runs (id INTEGER PRIMARY KEY, month TEXT NOT NULL, started_at TEXT NOT NULL, job TEXT NOT NULL, items INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0,
    expected INTEGER NOT NULL, state TEXT NOT NULL, message TEXT, ended TEXT);
  CREATE TABLE requests (id INTEGER PRIMARY KEY, run INTEGER NOT NULL REFERENCES runs (id), month TEXT NOT NULL, most INTEGER NOT NULL, cost INTEGER);
  CREATE INDEX requests_month ON requests (month);`;
/** What version 2 added. `about`: what was asked, as the part of Studio that asked names it; it names the state it was in too, so that an answer never outlives what it was about. */
const ANSWERS = `
  CREATE TABLE answers (id INTEGER PRIMARY KEY, run INTEGER NOT NULL, about TEXT NOT NULL, whose TEXT NOT NULL, label TEXT NOT NULL, sent TEXT NOT NULL, got TEXT, state TEXT NOT NULL, said TEXT NOT NULL, at TEXT NOT NULL);
  CREATE TABLE wanted (about TEXT PRIMARY KEY, at TEXT NOT NULL);`;

export interface KeptKey { locked: string; end: string; state: 'works' | 'refused' | 'unchecked' }
export interface RunRow { id: number; startedAt: string; job: JobId; items: number; done: number; /** pence */ expected: number; /** millionths */ cost: number; state: 'running' | 'done' | 'stopped'; message: string | null }
/** `kept`: it can be used; `unsure`: that too, but it is flagged; `refused`: it names something the map does not have, or cannot be read; `missing`: Claude left this item out. */
export type AnswerState = 'kept' | 'unsure' | 'refused' | 'missing';
export interface NewAnswer { /** What it is about, in the state it was in. */ about: string; /** The same in every state. */ whose: string; /** Its name, for a list. */ label: string; sent: string; /** The answer's own words; null when it is missing. */ got: string | null; state: AnswerState; /** What the part of Studio made of it, in its own form. */ said: string }
export interface AnswerRow extends NewAnswer { id: number; run: number; job: JobId; at: string }

export class AiStore {
  private constructor(private db: DatabaseSync) {}

  /** Asks or changes something in the file, in one go: all of it, or none. */
  static use<T>(folder: string | undefined, what: 'read' | 'write', fn: (s: AiStore) => T): T {
    const file = folder === undefined ? undefined : join(folder, AI_FILE);
    if (what === 'write') {
      if (!folder) throw new ApiError(409, 'ai-no-folder', 'This Studio was started without a folder for its AI settings, so nothing can be kept and the AI is off.');
      try { mkdirSync(folder, { recursive: true, mode: 0o700 }); } catch { throw unreadable(folder); }
    }
    let db: DatabaseSync | undefined;
    try {
      // SQLite makes an empty file before anything is in it. When the first thing could not be kept (a full disk), that is what is left: still nothing, so the next try begins again
      const there = !!file && !!statSync(file, { throwIfNoEntry: false })?.size;
      db = new DatabaseSync(what === 'read' && !there ? ':memory:' : file!);
      // Studio does nothing else while it waits. So a look, which every screen takes, waits a second for another program that holds the file, and only a change waits longer
      db.exec(`PRAGMA busy_timeout = ${what === 'read' ? 1_000 : 5_000}; PRAGMA secure_delete = ON; PRAGMA synchronous = FULL`); // secure_delete: a key that is removed is overwritten, not only forgotten
      db.exec(what === 'write' ? 'BEGIN IMMEDIATE' : 'BEGIN'); // a look does not wait for another one
      const version = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
      if (version === 0 && !db.prepare('SELECT 1 FROM sqlite_master').get()) { db.exec(DDL + ANSWERS); db.exec(`PRAGMA user_version = ${VERSION}`); }
      // a file of version 1 has no answers yet. A look leaves it as it is; the first change adds the tables, in the same go as the change itself
      else if (version === 1) { if (what === 'read') db.exec(ANSWERS.replaceAll('CREATE TABLE', 'CREATE TEMP TABLE')); else { db.exec(ANSWERS); db.exec(`PRAGMA user_version = ${VERSION}`); } } else if (version !== VERSION) throw new Error(`version ${version}`);
      const answer = fn(new AiStore(db));
      db.exec('COMMIT');
      return answer;
    } catch (e) {
      try { db?.exec('ROLLBACK'); } catch { /* there was nothing to undo */ }
      if (e instanceof ApiError) throw e;
      console.error('Studio: the file of the AI settings could not be used.', e instanceof Error ? e.message : ''); // SQLite's own words; they never hold a value
      throw unreadable(folder);
    } finally { try { db?.close(); } catch { /* it did not open */ } }
  }

  private get(name: string): string | undefined { return (this.db.prepare('SELECT value FROM settings WHERE name = ?').get(name) as { value: string } | undefined)?.value; }
  private set(name: string, value: string | null): void {
    if (value === null) this.db.prepare('DELETE FROM settings WHERE name = ?').run(name);
    else this.db.prepare('INSERT INTO settings (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value').run(name, value);
  }

  key(): KeptKey | null { const v = this.get('key'); return v === undefined ? null : JSON.parse(v) as KeptKey; }
  setKey(k: KeptKey | null): void { this.set('key', k && JSON.stringify(k)); }
  /** Pence. */
  limit(): number { const v = Number(this.get('limit') ?? FIRST_LIMIT); if (!Number.isSafeInteger(v) || v < 0) throw new Error('the limit is not a number'); return v; }
  setLimit(pence: number): void { this.set('limit', String(pence)); }
  /** On, unless the owner switched it off. One that starts switched off is on only when he switched it on. */
  isOn(job: JobId): boolean { return JOBS[job].startsOff ? this.get(`on ${job}`) !== undefined : this.get(`off ${job}`) === undefined; }
  setOn(job: JobId, on: boolean): void { if (JOBS[job].startsOff) this.set(`on ${job}`, on ? 'yes' : null); else this.set(`off ${job}`, on ? null : 'yes'); }
  /** The month the owner put this work off in: it comes back in the next one. */
  putOff(work: string): string | undefined { return this.get(`put off ${work}`); }
  setPutOff(work: string, month: string | null): void { this.set(`put off ${work}`, month); }

  /** Millionths of a pound. A request without a known cost counts as the most it can have cost: one that is going on, and one that Studio was stopped in. */
  spent(month: string): number { return (this.db.prepare('SELECT COALESCE(SUM(COALESCE(cost, most)), 0) AS n FROM requests WHERE month = ?').get(month) as { n: number }).n; }

  begin(r: { month: string; startedAt: string; job: JobId; items: number; expected: number }): number {
    return Number(this.db.prepare("INSERT INTO runs (month, started_at, job, items, expected, state) VALUES (?, ?, ?, ?, ?, 'running')").run(r.month, r.startedAt, r.job, r.items, r.expected).lastInsertRowid);
  }
  /** Puts aside the most a request can cost, before it is sent. Null, and nothing put aside: that would go over the limit. */
  putAside(run: number, month: string, most: number): number | null {
    if (this.spent(month) + most > millionths(this.limit())) return null;
    return Number(this.db.prepare('INSERT INTO requests (run, month, most) VALUES (?, ?, ?)').run(run, month, most).lastInsertRowid);
  }
  settle(request: number, cost: number): void { this.db.prepare('UPDATE requests SET cost = ? WHERE id = ?').run(cost, request); }
  progress(run: number, done: number): void { this.db.prepare('UPDATE runs SET done = ? WHERE id = ?').run(done, run); }
  end(run: number, month: string, state: 'done' | 'stopped', message: string | null): void { this.db.prepare('UPDATE runs SET state = ?, message = ?, ended = ? WHERE id = ?').run(state, message, month, run); }
  /** The runs of a month: those that began, asked something or ended in it, and the one that is going on. The cost is what it cost in that month, so that the list adds up to `spent`. */
  runs(month: string, live: number | null): RunRow[] {
    return (this.db.prepare(`SELECT id, started_at AS startedAt, job, items, done, expected, state, message, (SELECT COALESCE(SUM(COALESCE(cost, most)), 0) FROM requests WHERE run = runs.id AND requests.month = ?) AS cost
      FROM runs WHERE month = ? OR ended = ? OR id = ? OR id IN (SELECT run FROM requests WHERE month = ?) ORDER BY id DESC`).all(month, month, month, live, month) as unknown as RunRow[]).map((r) => ({ ...r }));
  }

  // ---- what came back
  keep(run: number, at: string, rows: readonly NewAnswer[]): void {
    const add = this.db.prepare('INSERT INTO answers (run, about, whose, label, sent, got, state, said, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const r of rows) add.run(run, r.about, r.whose, r.label, r.sent, r.got, r.state, r.said, at);
  }
  /** Every answer, the oldest first; with `month`, those of the runs that began in it. */
  answers(month?: string): AnswerRow[] {
    return (this.db.prepare(`SELECT a.id, a.run, runs.job, a.about, a.whose, a.label, a.sent, a.got, a.state, a.said, a.at FROM answers a JOIN runs ON runs.id = a.run ${month === undefined ? '' : 'WHERE runs.month = ?'} ORDER BY a.id`)
      .all(...(month === undefined ? [] : [month])) as unknown as AnswerRow[]).map((r) => ({ ...r }));
  }
  /** Changes when there is another answer. */
  lastAnswer(): number { return (this.db.prepare('SELECT COALESCE(MAX(id), 0) AS n FROM answers').get() as { n: number }).n; }
  /** What the owner wants a second opinion on. */
  wanted(): string[] { return (this.db.prepare('SELECT about FROM wanted ORDER BY at, about').all() as { about: string }[]).map((r) => r.about); }
  want(about: string, at: string | null): void {
    if (at === null) this.db.prepare('DELETE FROM wanted WHERE about = ?').run(about); else this.db.prepare('INSERT INTO wanted (about, at) VALUES (?, ?) ON CONFLICT (about) DO NOTHING').run(about, at);
  }
}

const unreadable = (folder: string | undefined) => new ApiError(503, 'ai-file', `Studio cannot use its own file for the AI settings (${folder ? join(folder, AI_FILE) : AI_FILE}), so it does not know what was spent and the AI is off. Everything else works. Close every Studio window and start Studio again. If this stays, ask Claude before you delete the file: the count of what was spent is in it.`);
