// Pending proposals live in a local SQLite file (owner decision, 8 Dec 2026). Approved batches and the ledger live in Git.
// node:sqlite ships with Node, so no dependency is added; it is flagged experimental in Node 22 (see the step 4 report).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { FailureRecord } from '../batch/failure';

/** FR6 (X-59): 'applying' is stored from just before a batch is saved until it is recorded. A proposal that stays 'applying' (a crash, a failed database write, an unclear failure) can never be approved or applied again, whatever the files hold afterwards. */
export type ProposalStatus = 'pending' | 'approved' | 'rejected' | 'applied' | 'applying';
export interface StoredProposal {
  id: string; kind: string; status: ProposalStatus; request: unknown; payload: unknown;
  requiresConfirmation: boolean; confirmed: boolean; batch: string | null; createdAt: string; updatedAt: string;
}

export class Store {
  private db: DatabaseSync;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    try {
    this.db.exec(`CREATE TABLE IF NOT EXISTS proposals (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL,
      request TEXT NOT NULL, payload TEXT NOT NULL, requires_confirmation INTEGER NOT NULL, confirmed INTEGER NOT NULL DEFAULT 0,
      batch TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
    // R1: what Studio recorded about a failed run that could not put everything back (kept until "Fix this for me" succeeds)
    this.db.exec('CREATE TABLE IF NOT EXISTS failed_runs (id TEXT PRIMARY KEY, record TEXT NOT NULL, created_at TEXT NOT NULL)'); // id holds the failure's own uid (X-16), never a batch id (those can be used again)
    } catch (e) { try { this.db.close(); } catch { /* already closed */ } throw e; } // F-076: never leave the file open when set-up fails
  }
  close(): void { this.db.close(); }
  saveFailure(r: FailureRecord): void { this.db.prepare('INSERT OR REPLACE INTO failed_runs (id, record, created_at) VALUES (?,?,?)').run(r.uid, JSON.stringify(r), r.createdAt); }
  // a damaged stored note is skipped (never a server error that hides the others): it is simply not offered
  private parseFailure(text: string): FailureRecord | undefined {
    try { const r = JSON.parse(text) as FailureRecord; return r && typeof r.uid === 'string' && typeof r.id === 'string' && Array.isArray(r.files) && r.tags && r.tagOids ? r : undefined; } catch { return undefined; }
  }
  getFailure(uid: string): FailureRecord | undefined { const r = this.db.prepare('SELECT record FROM failed_runs WHERE id = ?').get(uid) as { record: string } | undefined; return r ? this.parseFailure(r.record) : undefined; }
  listFailures(): FailureRecord[] { return (this.db.prepare('SELECT record FROM failed_runs ORDER BY created_at, id').all() as { record: string }[]).map((r) => this.parseFailure(r.record)).filter((r): r is FailureRecord => !!r); }
  deleteFailure(uid: string): void { this.db.prepare('DELETE FROM failed_runs WHERE id = ?').run(uid); }
  private row(r: any): StoredProposal {
    return { id: r.id, kind: r.kind, status: r.status, request: JSON.parse(r.request), payload: JSON.parse(r.payload),
      requiresConfirmation: !!r.requires_confirmation, confirmed: !!r.confirmed, batch: r.batch, createdAt: r.created_at, updatedAt: r.updated_at };
  }
  nextId(): string {
    const r = this.db.prepare('SELECT MAX(seq) AS m FROM proposals').get() as { m: number | null };
    return `P-${String((r.m ?? 0) + 1).padStart(4, '0')}`;
  }
  /** `instead`: the pending proposals it takes the place of are rejected in the same transaction, all of them, or it is not there either. */
  insert(p: Omit<StoredProposal, 'createdAt' | 'updatedAt' | 'batch' | 'confirmed'>, now: string, instead: string[] = []): void {
    const add = () => this.db.prepare('INSERT INTO proposals (id, kind, status, request, payload, requires_confirmation, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(p.id, p.kind, p.status, JSON.stringify(p.request), JSON.stringify(p.payload), p.requiresConfirmation ? 1 : 0, now, now);
    if (instead.length) this.moveAll(instead, 'pending', 'rejected', now, add); else add();
  }
  get(id: string): StoredProposal | undefined {
    const r = this.db.prepare('SELECT * FROM proposals WHERE id = ?').get(id);
    return r ? this.row(r) : undefined;
  }
  list(): StoredProposal[] { return (this.db.prepare('SELECT * FROM proposals ORDER BY seq').all() as any[]).map((r) => this.row(r)); }
  /** FR6 (X-59): in ONE transaction, every id must be 'approved' (exactly one row each); they all become 'applying', or none does. Stored on disk before the batch is saved. */
  reserve(ids: string[], now: string): void { this.moveAll(ids, 'approved', 'applying', now); }
  /** FR6: only after a failure that is proven to have changed nothing: 'applying' goes back to 'approved'. */
  release(ids: string[], now: string): void { this.moveAll(ids, 'applying', 'approved', now); }
  private moveAll(ids: string[], from: ProposalStatus, to: ProposalStatus, now: string, also?: () => void): void {
    const stmt = this.db.prepare('UPDATE proposals SET status=?, updated_at=? WHERE id=? AND status=?');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const id of ids) { const r = stmt.run(to, now, id, from); if (Number(r.changes) !== 1) throw new Error(`Proposal ${id} could not be moved from ${from} to ${to}.`); }
      also?.();
      this.db.exec('COMMIT');
    } catch (e) { try { this.db.exec('ROLLBACK'); } catch { /* gone */ } throw e; }
  }
  /** F-183: marks every proposal of an applied batch in ONE transaction (one disk commit, all or none), changing only status, batch and update time. */
  markApplied(ids: string[], batch: string, now: string): void {
    const stmt = this.db.prepare("UPDATE proposals SET status='applied', batch=?, updated_at=? WHERE id=?");
    this.db.exec('BEGIN IMMEDIATE');
    try {
      // F-235: exactly one row must change for every proposal; a proposal that is not there, or is there twice, undoes the whole transaction
      for (const id of ids) { const r = stmt.run(batch, now, id); if (Number(r.changes) !== 1) throw new Error(`Proposal ${id} could not be marked as applied: ${Number(r.changes)} rows changed, expected 1.`); }
      this.db.exec('COMMIT');
    } catch (e) {
      try { this.db.exec('ROLLBACK'); } catch { /* the transaction is already gone */ }
      throw e;
    }
  }
  update(id: string, f: Partial<Pick<StoredProposal, 'status' | 'request' | 'payload' | 'requiresConfirmation' | 'confirmed' | 'batch'>>, now: string): void {
    const cur = this.get(id)!;
    const n = { ...cur, ...f };
    this.db.prepare('UPDATE proposals SET status=?, request=?, payload=?, requires_confirmation=?, confirmed=?, batch=?, updated_at=? WHERE id=?')
      .run(n.status, JSON.stringify(n.request), JSON.stringify(n.payload), n.requiresConfirmation ? 1 : 0, n.confirmed ? 1 : 0, n.batch, now, id);
  }
}
