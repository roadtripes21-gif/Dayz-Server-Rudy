// The Studio service: a small HTTP API on 127.0.0.1 over the working copy, the pending-proposal store and the batch library.
import { HELPER } from '@studio/core';
import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, dirname, isAbsolute, join, relative } from 'node:path';
import { readdirSync } from 'node:fs';
import { checkTypesNames, isExchangeCategory, zoneDisplayName, offerLine, tokenizeLines, parseTradersMap, sha256Hex, type ByteEdit, type TypesDoc, type TraderEntry, type MarketIndex } from '@studio/core';
import { Store, type StoredProposal } from './store';
import { Workspace, classify, noting } from './workspace';
import { build, fromStored, named, previewMin, planOffer, type Built, type TypesReads } from './proposals';
import { exportState, makeExport, markCopied } from './export';
import { modsHealth } from './mods';
import { isPlaceNote, lineMarks, newPlaces, removeMapLines, saysNotWhich, zoneLook } from './places';
import { groupPercents, isAsMade, subcategories } from './subcategories';
import { FEATURES, proposalMakers, type Feature, type Handler } from './features';
import type { LookupFiles } from '../lookup/items';
import { ApiError, bad, conflict, couldNotLook, CouldNotLook, notFound, rangeErrorToApi } from './errors';
import { applyBatch, type ProposedFileChange } from '../batch/batch';
import { rollbackTo, previewRollback } from '../batch/rollback';
import { verifySnapshotRestores } from '../batch/verify';
import { serveStatic } from './static';
import { readLedger, recordToCheckBy, computeStatuses, LEDGER_DIR, type EconomyNote } from '../batch/ledger';
import { batchSummary } from '../batch/summary';
import { economyHistory, partsOf, remembered } from '../batch/economy';
import { BatchError } from '../batch/errors';
import { previewFix, fixFromSnapshot } from '../batch/fix';
import { FIX_TAIL, NO_FIX_TAIL, type FailureRecord } from '../batch/failure';
import { asPutBack, asSaved, closeLocks, failedText, lockReplaced, locksInTheWay, locksOf, stillOwn, stoppedState, stoppedText, watchLocks, type Complete, type KeepNote, type StoppedState } from '../batch/stopped';
import { git, gitText } from '../batch/git';

export interface ServiceOptions extends LookupFiles { repoRoot: string; workDir: string; dbPath?: string; port?: number; host?: string; now?: () => Date; /** Folder with the built screens to serve at / (same origin as the API). */ staticDir?: string }
export interface RunningService { port: number; address: string; close(): Promise<void> }

const MAX_BODY = 1_000_000;
const dec = new TextDecoder();
const LOCK_REASON: Record<string, string> = {
  'duplicate-name': 'This item appears twice in the file, so it is not edited.',
  'partial-entry': 'This entry has only some of its fields, so it is not edited.',
  'unparseable-value': 'This entry has a value Studio cannot read safely.',
  'duplicate-field': 'This entry has a repeated field.',
  'odd-structure': 'This entry has an unusual layout.',
};
/** F-521: said with a proposal that could not be worked out again. It is not out of date, as far as Studio knows. */
const UNSURE = 'Studio could not work out just now whether this still fits, because Git gave no answer. Try again.';
/** A file it rests on could not be read. That is no change, so the proposal stays what it is until Studio can look again (F-685). */
const UNSEEN = (path: string | null) => `Studio cannot tell just now whether this still fits, because it could not read ${path ?? 'a file that this rests on'}. Another program may be using it, Windows does not let Studio open it, or it is damaged. Nothing was changed. Try again in a moment. If this stays, ask ${HELPER}, to look at that file.`;
const BATCH_STATUS: Record<string, number> = {
  'bad-path': 400, 'bad-target': 400, 'empty-batch': 400, 'staged-changes': 409, 'external-change': 409, 'stale-proposal': 409, 'nothing-to-roll-back': 409, 'plan-changed': 409, 'unsafe-result': 422,
  // F-212: a clean-up that left something behind is a state the owner has to resolve with the printed commands (a conflict with the state of the working copy, 409);
  // history that cannot be read is a service that cannot answer right now (503). The wording of both messages is unchanged.
  'restore-failed': 409, 'history-unavailable': 503,
  // R1: nothing kept to fix, or history moved since: both are the state of the working copy, so 409
  'unfinished-run': 409, 'nothing-to-fix': 409, 'history-moved': 409, 'fix-conflict': 409, 'fix-stale': 409,
  'nothing-to-export': 409, 'export-blocked': 409, 'answer-needed': 409, 'deletes-not-agreed': 409, 'export-failed': 500, // X1
};

export async function startService(opts: ServiceOptions, features: readonly Feature[] = FEATURES): Promise<RunningService> {
  const makers = proposalMakers(features);
  const ws = new Workspace(opts.repoRoot, opts.workDir);
  const roots = [opts.workDir];
  const since = Date.now(); // what a stopped save or restore left behind is older than this
  const store = new Store(opts.dbPath ?? join(opts.repoRoot, 'studio', 'pending.sqlite'));
  const now = () => (opts.now?.() ?? new Date()).toISOString();
  let chain: Promise<unknown> = Promise.resolve();
  /** Studio is being stopped: what is going on is finished, and nothing new is started. */
  let stopping = false; let waiting = 0;
  const exclusive = <T>(fn: () => Promise<T>): Promise<T> => {
    const go = async () => { if (stopping) throw new ApiError(503, 'stopping', 'Studio is being stopped, so this was not done and nothing was changed by it. Start Studio again, then try again.'); return fn(); };
    waiting++;
    const r = chain.then(go, go).finally(() => { waiting--; }); chain = r.catch(() => {}); return r;
  };

  // ---- the note of a save or restore that is going on, and what is left when Studio was stopped in the middle of one (batch/stopped.ts)
  /** The save or restore that is going on now: its note is not a failure. */
  let going: string | null = null;
  /** The failure that is being fixed now: its files are half way, so its note is not judged. */
  let fixing: string | null = null;
  /** What went wrong with a run that failed while Studio was running, for when the database could not keep it: its note then says only that it was not finished. */
  const failed = new Map<string, string>();
  async function noted<T>(run: (keepNote: KeepNote, complete: Complete) => Promise<T>): Promise<T> {
    const last: { note?: FailureRecord; complete?: true; done?: true } = {}; let over = true;
    const began = new Date().toISOString();
    const drop = () => { if (last.note) try { store.deleteFailure(last.note.uid); } catch { /* the next look sees that it is over */ } };
    await eachNote(watchLocks); // Studio's own Git first finishes what an earlier run left unfinished
    const { earlier, locks, from } = await earlierNotes();
    // a database that cannot keep the note stops no save and no restore: they then work as they did before there was a note
    const keep: KeepNote = (note) => {
      // F-349: a lock file that an earlier run left is still Studio's own; every other one that is there now is not. Whatever `there` does not name came after Studio began
      const n = note.locks ? { ...note, locks: { ...note.locks, there: note.locks.there.filter((f) => !locks.has(f)), from: [began, note.locks.from, ...from].sort()[0]! } } : note;
      try { going = n.uid; store.saveFailure(n); last.note = n; } catch { return; /* an earlier note of this run still says which run it was */ }
      // F-343: one note at a time. What an earlier run was still waiting for was finished at the start of this one, and the lock files it left are looked for from this note on. Left behind,
      // that note would be judged by files that a later run has written. Only a lock file at a snapshot of that run itself is not looked for from here: for that alone its note stays (F-480)
      for (const { note: was, own } of earlier.splice(0)) try { const rest = stillOwn(was, own, n); if (rest) store.saveFailure(rest); else store.deleteFailure(was.uid); } catch { /* two notes: each still says what is true of its own run */ }
    };
    // F-334: the run is complete, and Git's staging area still has to follow. The note says so until that is done too: from here on nothing takes the run back, but a stop can still leave a lock file
    const complete: Complete = () => { last.complete = true; if (!last.note) return; last.note = asSaved(last.note); try { store.saveFailure(last.note); } catch { /* Git says the same (stoppedState), and below it is tried once more */ } };
    try { const r = await run(keep, complete); last.done = !(r as { stagingNote?: string }).stagingNote || undefined; return r; }
    catch (e) {
      const n = last.note;
      // F-328: a run that is complete is saved, whatever could not be checked after it. One that failed before it touched anything left nothing
      if (!n || last.complete || (e instanceof BatchError && e.untouched)) throw e;
      const left = e instanceof BatchError && (e.recovery || (e.code === 'restore-failed' && !e.noFix)); // not everything could be put back
      // F-325: the note goes only when it is certain that nothing of this run is left. A Git that gives no answer is not certain
      if (!left && ['over', 'later', 'ending'].includes(await stoppedState(opts.repoRoot, n, since).catch(() => 'unfinished' as const))) throw e;
      over = false;
      if (e instanceof BatchError && e.recovery) {
        // what the failure recorded takes the place of the note. When that cannot be stored the note stays, and it leads to the same fix
        e.recovery.uid = n.uid; failed.set(n.uid, e.recovery.plain); try { store.saveFailure(e.recovery); } catch { /* the note stays */ }
        throw e;
      }
      const technical = !(e instanceof BatchError) || (e.plain === undefined && ['git-failed', 'read-back-failed'].includes(e.code));
      if (technical) console.error(`Studio: ${n.id} failed.`, e);
      const f = technical ? Object.assign(new BatchError('restore-failed', failedText(n.kind, n.id)), { cause: e }) : e;
      f.plain = (f.plain ?? f.message).replace(NO_FIX_TAIL, ''); f.message = f.message.replace(NO_FIX_TAIL, '') + FIX_TAIL; f.fixId = n.uid;
      failed.set(n.uid, f.plain); try { store.saveFailure({ ...n, plain: f.plain }); } catch { /* the note stays */ }
      throw f;
    } finally {
      // the note stays while something of the run is left that is not a file of his: a staging area that is not up to date, or a lock file (F-334)
      if (over && last.note) {
        const n = last.note;
        const state = last.done ? null : await stoppedState(opts.repoRoot, n, since).catch(() => null);
        const rest = last.done ? (await locksOf(opts.repoRoot, n, Infinity).catch(() => [''])).length : state !== 'over';
        if (!rest) drop(); else try { store.saveFailure(last.complete ? n : state === 'later' ? asPutBack(n) : { ...n, plain: failedText(n.kind, n.id) }); } catch { /* the note stays */ }
      }
      going = null;
      await eachNote(closeLocks); // Studio's own Git has stopped: from here on nothing more is its own
    }
  }
  /**
   * A save, a restore or Export was refused, or failed and was put back, while a lock file is in the way. The file is always named, with the way out. As long as Studio runs it cannot tell one
   * that its own Git left from one that a program is using; after a new start it can. One that was there before the save or restore is not Studio's to delete, so the owner is told how (F-345).
   */
  async function wayOut(e: unknown, codes = ['git-failed', 'staged-changes', 'apply-failed']): Promise<unknown> {
    if (!(e instanceof Error) || !codes.includes((e as BatchError).code) || (e as BatchError).fixId) return e;
    const locks = new Set<string>(); let notes: FailureRecord[] = [];
    try { notes = store.listFailures(); } catch { /* what went wrong is still said */ }
    for (const r of notes) if (r.running) for (const f of await locksOf(opts.repoRoot, r, Infinity).catch(() => [])) locks.add(f);
    const said = e.message.replace(/; if (?:this keeps happening|it keeps failing), ask for help(?: before you copy anything)?\.$/, '.');
    const others = locks.size ? [] : await lockPaths();
    if (others.length) e.message = `${said} ${others.length === 1 ? 'A lock file of Git is' : 'Lock files of Git are'} in the way (${others.join(', ')}): another program that uses Git is busy, or it stopped and left ${others.length === 1 ? 'that' : 'those'} behind. Close every program that uses Git (GitHub Desktop, an editor) and try again. If ${others.length === 1 ? 'it is' : 'they are'} still there then, close Studio, delete only ${others.length === 1 ? 'that lock file' : 'those lock files'}, and start Studio again. Studio does not do that itself, because it cannot tell whose ${others.length === 1 ? 'it is' : 'they are'}.`;
    if (locks.size) e.message = `${said} Git left a lock file behind, or another program is using Git (${[...locks].join(', ')}). If this keeps happening, stop Studio and start it again: it then offers "Fix this for me" for it.`;
    return e;
  }
  /** Every lock file that would stop a save now, with its whole path: he may have to find it himself. */
  const lockPaths = async (): Promise<string[]> => (await locksInTheWay(opts.repoRoot).catch(() => [])).map((f) => join(opts.repoRoot, f));
  /** The notes that are kept although nothing is offered for them (`later`, `ending`: any other is refused or dropped before a run starts), with the lock files that are theirs, and since when those count (F-334). */
  async function earlierNotes(): Promise<{ earlier: { note: FailureRecord; own: string[] | null }[]; locks: Set<string>; from: string[] }> {
    const notes = store.listFailures().filter((r) => r.running); const locks = new Set<string>(); const from: string[] = []; const earlier: { note: FailureRecord; own: string[] | null }[] = [];
    for (const r of notes) { const own = await locksOf(opts.repoRoot, r, Infinity).catch(() => null); for (const f of own ?? []) locks.add(f); if (own?.length) from.push(r.locks!.from); earlier.push({ note: r, own }); }
    return { earlier, locks, from };
  }
  /** F-349: writes down what is seen now of Git's lock files, in every note that is kept. A note that cannot be written keeps what it said (F-359, point 3). */
  async function eachNote(look: typeof watchLocks): Promise<void> {
    let notes: FailureRecord[] = []; try { notes = store.listFailures(); } catch { /* see above */ }
    for (const r of notes) try {
      if (r.uid === going) continue;
      const { locks } = await look(opts.repoRoot, r); if (locks === r.locks) continue;
      const now = store.getFailure(r.uid); if (now) store.saveFailure({ ...now, locks }); // only this: a screen may have judged the note meanwhile
    } catch { /* see above */ }
  }
  /** F-349: around everything outside a save or restore in which Studio's own Git may finish or put right what an earlier run left. A lock file that comes meanwhile is Studio's own; one that comes at any other time is not. */
  async function atWork<T>(work: () => Promise<T>): Promise<T> { await eachNote(watchLocks); try { return await work(); } finally { await eachNote(closeLocks); } }
  /** What the note of a run means now. One that turns out to be over is dropped: only Studio's own note, never a file. `null`: not such a note, but the record of a failure. */
  async function judged(r: FailureRecord): Promise<StoppedState | null> {
    if (!r.running || r.uid === fixing) return null;
    const state = await stoppedState(opts.repoRoot, r, since).catch(() => (r.saved ? 'ending' as const : r.putBack ? 'later' as const : 'unfinished' as const)); // it cannot be looked at just now: said, not hidden
    if (r.uid === fixing) return null;
    if (state === 'over') try { if (store.getFailure(r.uid)?.running) store.deleteFailure(r.uid); } catch { /* next time */ }
    // F-343: seen once to be complete, it is written down. What the files hold later says nothing about that any more
    if ((state === 'staging' || state === 'ending') && !r.saved && r.uid !== going) try { const now = store.getFailure(r.uid); if (now?.running && !now.saved) store.saveFailure(asSaved(now)); } catch { /* next time */ }
    return state;
  }
  const nothingToDo = (state: StoppedState | null): boolean => state === 'over' || state === 'later' || state === 'ending';
  /** The failures "Fix this for me" can be offered for. */
  async function openFailures(): Promise<FailureRecord[]> {
    const out: FailureRecord[] = [];
    for (const r of store.listFailures()) {
      if (r.uid === going) continue;
      const state = await judged(r);
      if (state === 'staging') out.push(asSaved(r));
      else if (!nothingToDo(state)) out.push(r.running && failed.has(r.uid) ? { ...r, plain: failed.get(r.uid)! } : r);
    }
    return out;
  }
  const unfinished = async (): Promise<FailureRecord | undefined> => (await openFailures()).find((r) => r.running);
  /** Nothing is saved, restored or exported on top of a run that Studio was stopped in: the owner is told what happened and where the button is. */
  async function refuseUnfinished(): Promise<void> {
    const r = await unfinished();
    if (r) throw Object.assign(new BatchError('unfinished-run', `${r.plain} Open Proposals or History and press "Fix this for me".`), { fixId: r.uid, plain: r.plain });
  }

  /** Makes a proposal: a feature's own kind, or one of proposals.ts. */
  const make = (req: Record<string, unknown>, from: TypesReads): Promise<Built> => (makers.get(req.kind as string) ?? build)(ws, req, from);

  // ---- proposals as shown to the client
  const isAmount = (e: { field: string }) => e.field === 'nominal' || e.field === 'min';
  /** The lowest and the highest price of an item are one price (they are written as the same), as `nominal` and `min` are one amount (F-385). */
  const isPrice = (path: string, e: { field: string }) => classify(path) === 'market-category' && (e.field === 'MinPriceThreshold' || e.field === 'MaxPriceThreshold');
  /** Items that no Market file had, and their colours: two proposals that both add one conflict, also when they add it to different files. It would stand in both, and nobody knows which of the two the game uses (F-391). */
  const newInMarket = (f: Built['files'][number]): string[] => classify(f.path) !== 'market-category' ? [] : [...new Set(f.entries.filter((e) => e.oldValue === '' && ((isPrice(f.path, e) && e.item) || e.field === 'Variants')).flatMap((e) => (e.field === 'Variants' ? e.newValue.split(', ') : [e.item])).map((name) => `\0${name.toLowerCase()}\0the new Market item`))];
  const percentKey = (n: Pick<EconomyNote, 'path' | 'category' | 'group'>) => `${n.path}\0${n.category ?? 'no category'}\0percentage${n.group ? ` of ${n.group.said}` : ''}`;
  const byGroup = (path: string) => `${path}\0\0amounts by subcategory`;
  const theGroup = (id: string | null) => `\0${id ?? ''}\0the subcategory`; const anyGroup = '\0\0any subcategory'; // null: "Not sorted yet"
  // A trader file also gets one key for the whole file: two proposals that change the same trader file are planned against the
  // same bytes and cannot both be applied, so they always conflict (step 8b).
  // T5: two proposals that make the same new file, or that both add lines at the end of traders.map, always conflict (only one can be applied as made)
  // T6: so do two that delete the same file. Two that take traders.map lines out can go together: the batch takes out all their lines at once (see POST /api/batches)
  // Review R-3 (block 5): the nominal and the min of one item belong together (min is never above nominal), so two proposals for the same item in a types file conflict,
  // also when one changes only its nominal and the other only its min
  // So do the lowest and the highest price of one item (F-385): one that writes only the lowest and one that writes only the highest would leave it with a lowest price above its highest
  // A percentage is remembered for its category also when it changes no number, so two for one category always conflict; so do an item put back to stock (or kept) and a hand edit of it
  // Sorting: two that decide the same item, or that both change the list of subcategories, always conflict, also when one of them changes nothing in a file
  // A subcategory's percentage is a value of its own, so two subcategories go together; what it does not go together with is in `under`
  const keys = (b: Built) => b.files.flatMap((f) => [...(f.sorting ?? []).flatMap((n) => [...(n.list?.length ? [`${f.path}\0\0the list of subcategories`, ...n.list.flatMap((c) => (c.do === 'merge' ? [theGroup(c.group), theGroup(c.into)] : c.do === 'remove' || c.do === 'undo' ? [anyGroup] : []))] : []), ...(n.items ?? []).flatMap((i) => i.names.map((name) => `${f.path}\0${name}\0sorting`))]), ...(f.economy ?? []).flatMap((n) => [...(n.percent === undefined ? [] : [percentKey(n)]), ...[...(n.follow ?? []), ...(n.keep ?? [])].map((x) => `${f.path}\0${x.name}\0nominal and min`)]),
    ...new Set(f.entries.map((e) => (classify(f.path) === 'types' && isAmount(e) ? `${f.path}\0${e.item}\0nominal and min` : isPrice(f.path, e) ? `${f.path}\0${e.item}\0price` : `${f.path}\0${e.item}\0${e.field}`))), ...newInMarket(f), ...(classify(f.path) === 'trader' ? [`${f.path}\0\0the whole trader file`] : []),
    ...(f.entries.some(isAmount) && b.files.some((x) => x.sorting?.some((n) => n.list?.length)) ? [byGroup(f.path)] : []),
    ...(f.create ? [`${f.path.toLowerCase()}\0\0the new file (Windows file names ignore case)`] : []), ...(f.remove ? [`${f.path.toLowerCase()}\0\0the file it deletes`] : []), ...(classify(f.path) === 'traders-map' && f.edits.some((e) => e.start === e.end && e.text.length) ? [`${f.path}\0\0new lines at the end`] : []),
]);
  /**
   * What a percentage does not go together with, found by the other's key, so that two for two subcategories do not get in each other's way. One for a subcategory: with one for its whole
   * category, which takes its place, and with a change to the list that takes items out of that subcategory or puts items in it (after removing one, or undoing a change, items can land in any other, so
   * those go together with none of them): each says what its items get, and neither knows of the other. Any: with a change to the list that gives items of that file other amounts, which rest on the percentages.
   */
  const under = (b: Built) => b.files.flatMap((f) => (f.economy ?? []).flatMap((n) => (n.percent === undefined ? [] : [byGroup(f.path), ...(n.group ? [percentKey({ ...n, group: undefined }), theGroup(n.group.id), anyGroup] : [])])));
  // T6: a proposal that deletes a file clashes with every other proposal that changes, makes or deletes that file (whatever value it changes)
  const touched = (b: Built) => [...new Set(b.files.map((f) => f.path.toLowerCase()))];
  const deleted = (b: Built) => [...new Set(b.files.filter((f) => f.remove).map((f) => f.path.toLowerCase()))];
  /** The file a proposal deletes that another proposal also changes (or the other way round), or null. */
  const deleteClash = (a: Built, b: Built): string | null => deleted(a).find((x) => touched(b).includes(x)) ?? deleted(b).find((x) => touched(a).includes(x)) ?? null;
  /**
   * F-172: one request reads and hashes each file ONCE (the answer, or the failure, is kept for the rest of that request), however many proposals point at it.
   * It is made per request and never kept between requests, so the "has the file changed" check still looks at the file as it is when the request starts.
   */
  const UNCONFIRMED_TEXT = (id: string) => `Studio started saving ${id} but did not record that the save finished, so it will not be applied again. Open History to see whether it was saved; do not make it again before you have looked. You can discard this proposal.`;
  // Step 8b (T1): the same request also reads the Market ONCE (each status of a trader-offer proposal re-plans against it). `verifiedMarket`
  // reads the Market files and compares their hashes (no size/time shortcut): used by approve and apply (F-141 round 2).
  interface Reads { sha(path: string): Promise<string>; market(): Promise<MarketIndex>; once<T>(key: string, fn: () => Promise<T>): Promise<T>; from: TypesReads; /** The files that this request could not open. */ held: Set<string>;
    /** Proposals that could not be checked just now, because Git gave no answer or a file could not be opened, and why. That is not "stale": what they were made from may well be the same. */
    unsure: Map<string, string> }
  const reads = (verifiedMarket = false): Reads => {
    const seen = new Map<string, Promise<string>>();
    let m: Promise<MarketIndex> | undefined;
    const done = new Map<string, Promise<unknown>>(); // review R-10: a proposal's rebuild is made once per request, not once for its status and again for its view
    const once = <T,>(key: string, fn: () => Promise<T>) => { let r = done.get(key) as Promise<T> | undefined; if (!r) { r = fn(); done.set(key, r); } return r; };
    return {
      once, unsure: new Map(), held: new Set(),
      from: { types: (path) => once(`types|${path}`, () => ws.types(path)), remembered: (path, doc) => once(`remembered|${path}`, () => rememberedNow(path, doc, once('history', () => economyHistory(opts.repoRoot)))) }, // the history once for all files: each reading of it asks Git several things
      sha: (path) => { let r = seen.get(path); if (!r) { r = ws.sha(path); seen.set(path, r); } return r; },
      market: () => (m ??= ws.marketIndex({ verify: verifiedMarket })),
    };
  };
  /** What Studio remembers for a types file. When Git cannot say, that is said plainly: never a guess. */
  async function rememberedNow(path: string, doc: TypesDoc, history = economyHistory(opts.repoRoot)) {
    try { return await remembered(opts.repoRoot, await history, path, doc); }
    catch (e) {
      console.error('Studio: the stock amounts could not be worked out.', e);
      throw e instanceof BatchError && e.code === 'history-unavailable' ? e : new BatchError('history-unavailable', 'Studio cannot work out the stock amounts: it could not read its history in Git. Nothing was changed. Try again.');
    }
  }
  async function currentStatus(p: StoredProposal, rd: Reads): Promise<string> {
    if (p.status === 'applying') return 'unconfirmed'; // FR6 (X-59), FR7 (X-75): never approvable or applicable again; the owner can discard it. Its own status: it is NOT "the files changed", and "make it again" is the wrong advice
    if (p.status !== 'pending' && p.status !== 'approved') return p.status;
    for (const f of (p.payload as Built).files) {
      if (f.create) { if (await ws.isThere(f.path).catch((e: unknown) => !unseen(p, rd, e))) return 'stale'; continue; } // T5: a file the proposal makes must still be absent
      let sha: string;
      try { sha = await rd.sha(f.path); } catch (e) { if (!unseen(p, rd, e)) return 'stale'; continue; }
      if (sha !== f.baseSha256) return 'stale';
    }
    // F-141 (GR-100, GR-041): a trader-offer proposal also relied on the Market (an added item or category must still be there).
    // Plan the stored request again against the current files, read only: if it no longer plans, or plans other bytes, it is stale.
    // A Market change that leaves the planned edits identical (a price change, say) does not make it stale.
    if (p.kind === 'trader-offer' && !(await offerStillPlansTheSame(p, rd))) return 'stale';
    // Codex X-1 (block 3; GR-041, GR-100): a proposal that MAKES a file was built from other files too (the zone file it copies, the trader file a line names,
    // the mission folder, whether a traders.map exists). It is built again from its request, read only: if that fails, or gives other bytes or another file, it is stale.
    // F-623: the global sell percentage rests on where MarketSettings.json lies and on there being only one
    // T6: a delete was built from other files too (which traders stand in the zone, whether those are the last traders.map lines): built again the same way
    if ((p.kind === 'zone-new' || p.kind === 'trader-place' || p.kind === 'zone-delete' || p.kind === 'trader-remove' || p.kind === 'market-global-sell') && !(await rd.once(`rebuild|${p.id}|${p.updatedAt}`, () => stillBuildsTheSame(p, rd)))) return 'stale';
    // a percentage rests on the stock amounts and on what is remembered, which can change without the file changing; what a feature's proposal rests on, only that feature knows
    if ((p.kind === 'types-percent' || makers.has(p.kind)) && !(await rd.once(`rebuild|${p.id}|${p.updatedAt}`, () => stillBuildsTheSame(p, rd)))) return 'stale';
    return p.status;
  }
  /** Only a file that could not be opened just now: the proposal keeps its state, and the reason is kept for the list, and for approve and save, which refuse. */
  function unseen(p: StoredProposal, rd: Reads, e: unknown): boolean {
    const path = couldNotLook(e); if (path === undefined) return false;
    if (!rd.unsure.has(p.id)) rd.unsure.set(p.id, UNSEEN(path)); return true;
  }
  /** Nothing is done with a proposal that could not be checked just now. */
  const sureOf = (p: StoredProposal, rd: Reads): void => { const why = rd.unsure.get(p.id); if (why) throw new BatchError('history-unavailable', why); };
  /** What a file that could not be read was is no part of what a proposal does (F-693, F-696): when it can be read again and the rest is the same, it still fits. */
  const does = (b: Built) => JSON.stringify({ ...b.preview, warnings: b.preview.warnings.filter((w) => !isAsMade(w)) });
  const said = (b: Built) => JSON.stringify((b.preview.notes ?? []).filter((n) => !isPlaceNote(n)));
  /** Another answer, or none, while a file could not be opened says nothing about the proposal: it can come from that file alone. */
  const orUnseen = (p: StoredProposal, rd: Reads, same: boolean): boolean => same || (rd.held.size > 0 && unseen(p, rd, new CouldNotLook([...rd.held][0]!, '')));
  const stillBuildsTheSame = async (p: StoredProposal, rd: Reads): Promise<boolean> => orUnseen(p, rd, await noting(rd.held, () => buildsTheSame(p, rd)));
  async function buildsTheSame(p: StoredProposal, rd: Reads): Promise<boolean> {
    try {
      const now = named(await make(p.request as Record<string, unknown>, rd.from), p.id);
      const was = (p.payload as Built).files;
      if (p.kind === 'types-percent' && JSON.stringify(now.preview.group) !== JSON.stringify((p.payload as Built).preview.group)) return false;
      // Codex X-7: what a zone delete says about the traders standing in it must still be true (another batch may have moved or removed them)
      if (p.kind === 'zone-delete' && (now.summary !== (p.payload as Built).summary || said(now) !== said(p.payload as Built))) return false;
      // everything a feature's proposal says must still be true, not only what it writes
      if (makers.has(p.kind) && (now.summary !== (p.payload as Built).summary || does(now) !== does(p.payload as Built))) return false;
      return now.files.length === was.length && now.files.every((f, i) => {
        const w = was[i]!;
        return f.path === w.path && !!f.create === !!w.create && !!f.remove === !!w.remove && f.baseSha256 === w.baseSha256 && JSON.stringify(f.economy) === JSON.stringify(w.economy) && JSON.stringify(f.sorting) === JSON.stringify(w.sorting) && f.edits.length === w.edits.length
          && f.edits.every((e, k) => e.start === w.edits[k]!.start && e.end === w.edits[k]!.end && e.text === w.edits[k]!.text);
      });
    } catch (e) {
      if ((p.kind === 'types-percent' || makers.has(p.kind)) && e instanceof BatchError && (e.code === 'history-unavailable' || e.code === 'git-failed')) { rd.unsure.set(p.id, e.code === 'git-failed' ? UNSURE : e.message); return true; } // could not tell (also when Git gave no answer, F-521): said in the list, and refused on approve and apply
      if (e instanceof ApiError && e.code === 'no-facts') { rd.unsure.set(p.id, `Studio cannot tell just now whether this still fits. ${e.message}`); return true; } // what the mods have is known from that file alone, and it is not one that a proposal changes
      return unseen(p, rd, e);
    }
  }
  // The answer of the last re-plan for each trader-offer proposal. A plan depends only on the trader file's bytes (already shown to be the
  // proposal's own by the hash check above) and on the Market, and `ws.marketIndex()` hands out the same object for as long as no Market
  // file has changed, so the same index means the same answer. Keyed by the proposal and its last update time.
  // X-3 (Codex, block 1): the re-plan's warnings are kept too, so the proposal shows the warnings as they are NOW (a Market price change can add
  // or remove one, for example "Min and Max differ", without changing the trader edit). `null` when the re-plan failed.
  const replans = new Map<string, { index: MarketIndex; same: boolean; warnings: string[] | null }>();
  async function offerStillPlansTheSame(p: StoredProposal, rd: Reads): Promise<boolean> { return (await replanOffer(p, rd)).same; }
  async function replanOffer(p: StoredProposal, rd: Reads): Promise<{ same: boolean; warnings: string[] | null }> {
    try {
      const index = await rd.market();
      const memoKey = `${p.id}|${p.updatedAt}`;
      const known = replans.get(memoKey);
      if (known && known.index === index) return known;
      const { plan } = await planOffer(ws, p.request as Record<string, unknown>, index);
      const stored = (p.payload as Built).files[0]?.edits ?? [];
      const same = plan.ok && plan.edits.length === stored.length && plan.edits.every((e, i) => e.start === stored[i]!.start && e.end === stored[i]!.end && dec.decode(e.replacement) === stored[i]!.text);
      const r = { index, same, warnings: plan.ok ? plan.warnings : null };
      replans.set(memoKey, r);
      return r;
    } catch (e) { return { same: unseen(p, rd, e), warnings: null }; }
  }
  type Row = { p: StoredProposal; status: string };
  /**
   * F-172: the proposals that change the same value, found through an index (value -> the pending or approved proposals that change it), built once per list
   * instead of comparing every proposal with every other one. The answer is the same ids in the same order (the order of the list).
   */
  const conflictIndexes = new WeakMap<Row[], { keys: Map<string, number[]>; under: Map<string, number[]>; touches: Map<string, number[]>; deletes: Map<string, number[]> }>();
  function conflictsOf(p: StoredProposal, all: Row[]): string[] {
    let index = conflictIndexes.get(all);
    if (!index) {
      index = { keys: new Map(), under: new Map(), touches: new Map(), deletes: new Map() };
      const put = (m: Map<string, number[]>, k: string, i: number) => { const at = m.get(k); if (at) at.push(i); else m.set(k, [i]); };
      all.forEach((o, i) => {
        if (o.status !== 'pending' && o.status !== 'approved') return;
        for (const k of new Set(keys(o.p.payload as Built))) put(index!.keys, k, i);
        for (const k of new Set(under(o.p.payload as Built))) put(index!.under, k, i);
        for (const f of touched(o.p.payload as Built)) put(index!.touches, f, i);
        for (const f of deleted(o.p.payload as Built)) put(index!.deletes, f, i);
      });
      conflictIndexes.set(all, index);
    }
    const hit = new Set<number>();
    for (const k of new Set(keys(p.payload as Built))) for (const i of [...(index.keys.get(k) ?? []), ...(index.under.get(k) ?? [])]) hit.add(i);
    for (const k of new Set(under(p.payload as Built))) for (const i of index.keys.get(k) ?? []) hit.add(i);
    for (const f of touched(p.payload as Built)) for (const i of index.deletes.get(f) ?? []) hit.add(i); // T6
    for (const f of deleted(p.payload as Built)) for (const i of index.touches.get(f) ?? []) hit.add(i);
    return [...hit].filter((i) => all[i]!.p.id !== p.id).sort((a, b) => a - b).map((i) => all[i]!.p.id);
  }
  async function view(p: StoredProposal, all: Row[] | undefined, rd: Reads) {
    const b = p.payload as Built;
    const status = await currentStatus(p, rd);
    const conflictsWith = conflictsOf(p, all ?? []);
    // X-3: an open trader-offer proposal shows the warnings of its current re-plan (the same Market read as its status), not the stored ones
    let preview = b.preview;
    if (p.kind === 'trader-offer' && (status === 'pending' || status === 'approved')) {
      const { warnings } = await replanOffer(p, rd);
      if (warnings) preview = { ...b.preview, warnings };
    }
    // Codex X-5 (F-142): identifies exactly what is shown here and what would be written; an approval has to name it
    const revision = sha256Hex(Buffer.from(JSON.stringify([p.kind, p.request, b.summary, preview, p.requiresConfirmation, b.files])));
    const unsure = status === 'pending' || status === 'approved' ? rd.unsure.get(p.id) : undefined;
    if (unsure) preview = { ...preview, warnings: [...preview.warnings, unsure] }; // not in the revision: it says nothing about the change itself
    return { id: p.id, kind: p.kind, status, ...(unsure ? { unsure } : {}), revision, summary: b.summary, request: p.request, preview, requiresConfirmation: p.requiresConfirmation,
      confirmed: p.confirmed, batch: p.batch, conflictsWith: status === 'pending' || status === 'approved' ? conflictsWith : [], createdAt: p.createdAt, updatedAt: p.updatedAt };
  }
  async function statusesOfAll(rd: Reads): Promise<Row[]> { return Promise.all(store.list().map(async (p) => ({ p, status: await currentStatus(p, rd) }))); }
  async function viewOne(id: string, rd: Reads) { return view(store.get(id)!, await statusesOfAll(rd), rd); }
  async function viewAll(rd: Reads) { const all = await statusesOfAll(rd); return Promise.all(all.map((x) => view(x.p, all, rd))); }
  const need = (id: string): StoredProposal => store.get(id) ?? (() => { throw notFound(`There is no proposal ${id}.`); })();

  const routes: { method: string; re: RegExp; fn: Handler }[] = [];
  const route = (method: string, path: string, fn: Handler): void => {
    const re = new RegExp(`^${path.replace(/:[a-z]+/g, '([^/]+)')}$`);
    if (routes.some((r) => r.method === method && r.re.source === re.source)) throw new Error(`The address ${method} ${path} is there twice.`);
    routes.push({ method, re, fn });
  };

  route('GET', '/api/health', async () => ({ body: { ok: true } }));
  route('GET', '/api/setup', async () => ({ body: { state: 'ready', dataFolder: opts.repoRoot } })); // block 4 D1: the first-start page is done (or was never needed)
  route('GET', '/api/workspace', async () => ({ body: { workDir: opts.workDir, files: await ws.scan() } }));

  route('GET', '/api/types', async ({ q }) => {
    const path = ws.path(q.get('file'), 'types');
    const { doc } = await ws.types(path);
    const own = doc.ok ? await ws.limitsFor(path) : null; const lim = own?.missing === undefined ? own : null;
    const warnings = !doc.ok ? [] : !lim
      ? [`${own!.missing}, so category, usage and tier names are not checked (warning only).`]
      : !lim.doc.ok
        ? [`${lim.path} could not be read (${lim.doc.issues[0]?.message ?? 'unreadable'}), so category, usage and tier names are not checked (warning only).`]
        : checkTypesNames(doc, lim.doc).map((w) => w.message);
    const found = doc.ok && lim?.doc.ok ? checkTypesNames(doc, lim.doc) : [];
    const limits = lim ? {
      path: lim.path, userPath: lim.userPath, ok: lim.doc.ok,
      ...(lim.doc.ok ? { categories: [...lim.doc.categories], usages: [...lim.doc.usages], tiers: [...lim.doc.values], userUsages: [...lim.doc.userUsages], userTiers: [...lim.doc.userValues] } : {}),
    } : null;
    const nameWarnings = found.map(({ entry, kind, name, caseOf, message }) => ({ entry, kind, name, ...(caseOf ? { caseOf } : {}), message }));
    return { body: { path, ok: doc.ok, issues: doc.issues.map((i) => i.message), limits, warnings, nameWarnings, ...(await economyRows(path, doc)) } };
  });
  // The subcategories of the items of a file. Apart from the file itself, because sorting every item takes a few seconds the first time. It takes its turn, so nothing half saved is seen.
  route('GET', '/api/types/subcategories', async ({ q }) => {
    const path = ws.path(q.get('file'), 'types'); const { list, zones, of, unsure } = await exclusive(() => subcategories(ws, path));
    return { body: { groups: list.groups.map(({ id, category, name }) => ({ id, category, name })), of: Object.fromEntries(of), zones, unsure } };
  });
  // The percentage of each subcategory, for the Categories tab. A percentage is for one types file, so a subcategory with items in several files can have more than one.
  route('GET', '/api/types/percentages', async () => ({ body: { groups: await exclusive(() => groupPercents(ws, reads().from)) } }));
  const maybeRenamed = (gone: string[]) => `Studio changed ${gone.slice(0, 3).join(', ')}${gone.length > 3 ? ` and ${gone.length - 3} more` : ''} before, and ${gone.length === 1 ? 'that file is' : 'those files are'} gone now. If this is the same file under a new name, Studio could not tell. It starts again here: the numbers this file came in with are its stock, and every percentage is 100%.`;
  const otherCapitals = (git: string) => `Git knows this file as ${git}, with other capital letters. Studio can show it, but it cannot save a change to it. Give the file the capitals that Git has first.`;
  const NOT_SAVED = 'This file is not saved in Git yet, so Studio cannot tell its stock amounts or percentages: it shows the numbers in the file as 100%. If it is an older file under a new name, what Studio remembers for it comes back once it is saved. Changes to it cannot be saved before that.';
  /** The rows, with each item's stock amount and whether the owner set it himself, and the percentages remembered. When Git cannot say, that is said: never a guess (the items can still be changed one by one). */
  async function economyRows(path: string, doc: TypesDoc) {
    const rows = typesRows(doc);
    if (!doc.ok) return { remembered: { ok: true, percents: [] }, entries: rows.map((r) => ({ ...r, stock: null, own: null })) };
    try {
      const m = await rememberedNow(path, doc); const own = [...m.parts.keys()].flatMap((category) => partsOf(m, category).map(({ id, percent }) => ({ category, group: id, percent })));
      return {
        remembered: { ok: true, percents: [...m.percents].map(([category, percent]) => ({ category, percent })), ...(own.length ? { parts: own } : {}), ...(m.mayBe || m.knownAs || m.unsaved ? { note: [m.knownAs ? otherCapitals(m.knownAs) : '', m.unsaved ? NOT_SAVED : '', m.mayBe ? maybeRenamed(m.mayBe) : ''].filter(Boolean).join(' ') } : {}) },
        entries: rows.map((r) => { const k = r.locked ? undefined : m.items.get(r.name); return { ...r, stock: k ? { ...k.stock, first: k.first.nominal, firstMin: k.first.min } : null, own: k?.own ?? null }; }),
      };
    } catch (e) {
      if (!(e instanceof BatchError)) throw e;
      return { remembered: { ok: false, message: e.message, percents: [] }, entries: rows.map((r) => ({ ...r, stock: null, own: null })) };
    }
  }
  route('POST', '/api/types/min-preview', async ({ body }) => ({ body: await previewMin(ws, body as Record<string, unknown>) }));
  const typesRows = (doc: TypesDoc) => doc.entries.map((e) => ({
    name: e.name, nominal: e.nominal?.value ?? null, min: e.min?.value ?? null,
    category: e.category, blankCategory: e.blankCategory, extraCategories: e.extraCategories, tiers: e.tiers, usages: e.usages, userTiers: e.userTiers, userUsages: e.userUsages,
    locked: e.locked ?? null, lockedReason: e.locked ? LOCK_REASON[e.locked] ?? 'This entry is not edited.' : null,
  }));

  route('GET', '/api/market', async () => {
    const m = await ws.marketDocs();
    const found = await ws.settings(); const s = found?.unsure ? null : found;
    const { names: typeNames, duplicates: typesDuplicates, fileOf, unread: unreadTypes } = await ws.allTypesNames();
    const have = new Set(m.docs.flatMap((d) => (d.ok ? d.items.map((i) => i.className.toLowerCase()) : [])));
    const exchange = m.bufs.map((b) => isExchangeCategory(b));
    const items = m.docs.flatMap((d, i) => (d.ok ? d.items.map((it) => {
      const own = it.variants.filter((v) => have.has(v.toLowerCase()));
      return {
        className: it.className, file: m.paths[i]!, minPrice: it.min?.value ?? null, maxPrice: it.max?.value ?? null, itemSellPercent: it.sellPercent?.value ?? null,
        locked: it.locked ?? null, typesMatch: typeNames.has(it.className.toLowerCase()), typesFile: fileOf.get(it.className.toLowerCase()) ?? null, exchange: exchange[i]!,
        variants: { following: it.variants.length - own.length, own: own.length },
      };
    }) : []));
    const warnings = [
      ...items.filter((i) => !i.typesMatch).map((i) => `"${i.className}" has no entry in ${unreadTypes.length ? 'a types file that Studio can read' : 'any types file'} (warning only).`),
      ...m.docs.flatMap((d, i) => (d.ok ? [] : [`${m.paths[i]} is read-only: ${d.issues.map((x) => x.message).join(' ')}`])),
    ];
    return { body: { globalSellPercent: s?.doc.sellPercent?.value ?? null, settingsOk: s?.doc.ok ?? null, ...(found?.unsure ? { settingsUnsure: found.unsure } : {}), ...(s ? { settingsPath: s.path } : {}), items, warnings, typesDuplicates, categoryFiles: m.paths, unread: { market: m.paths.filter((_, i) => !m.docs[i]!.ok), types: unreadTypes } } };
  });

  // Trader files are read here; changing what a trader sells goes through a 'trader-offer' proposal like every other change (step 8b).
  const traderEntry = (e: TraderEntry) => ({ raw: e.raw, name: e.name, mode: e.mode, locked: !!e.locked, reason: e.reason ?? null });
  route('GET', '/api/traders', async () => ({
    body: {
      traders: (await ws.traderDocs()).map(({ path, doc }) => ({
        path, file: path.split('/').pop()!.replace(/\.json$/i, ''), ok: doc.ok, issues: doc.issues.map((i) => i.message),
        displayName: doc.displayName, categories: doc.categories.map(traderEntry), items: doc.items.map(traderEntry), today: doc.today,
      })),
    },
  }));

  route('GET', '/api/zones', async () => {
    const out = [];
    for (const p of (await ws.list()).filter((f) => classify(f) === 'trader-zone')) {
      const { buf, doc } = await ws.zone(p);
      out.push({ path: p, name: zoneDisplayName(buf), seen: zoneLook(buf, doc), ok: doc.ok, issues: doc.issues.map((i) => i.message), position: doc.position?.map((x) => x.value) ?? null, radius: doc.radius?.value ?? null, buyPercent: doc.buyPercent?.value ?? null, sellPercent: doc.sellPercent?.value ?? null });
    }
    return { body: { zones: out } };
  });
  // T5: where a new zone file and a new traders.map would go (or why they cannot be made), for the Add zone and Place trader forms. Read only.
  route('GET', '/api/traders/new-places', async () => ({ body: await newPlaces(ws) }));
  route('GET', '/api/traders-map', async ({ q }) => {
    const path = ws.path(q.get('file'), 'traders-map');
    const { buf, doc } = await ws.tradersMap(path);
    // T5: each line's clothes list (its fourth field), so "Place trader" can copy it; the lines are the same ones, in the same order, the parser read
    const spans = doc.ok ? tokenizeLines(buf).lines : []; const marks = doc.ok ? lineMarks(buf) : [];
    const clothesOf = (i: number) => { const sp = spans[i]; if (!sp) return []; const f = new TextDecoder().decode(buf.subarray(sp.start, sp.end)).split('|'); return (f[3] ?? '').split(',').map((c) => c.trim()).filter(Boolean); };
    return { body: { path, ok: doc.ok, issues: doc.issues.map((i) => i.message), entries: doc.entries.map((e) => ({ index: e.index, name: e.name, position: e.position, locked: e.locked ?? null, mark: marks[e.index], clothes: e.locked ? [] : clothesOf(e.index) })) } };
  });

  // What a set of offer changes would do, said plainly per change, without making a proposal (the screen shows it under each row).
  route('POST', '/api/traders/offers/check', async ({ body }) => {
    if (!body || typeof body !== 'object') throw bad('A request is needed.');
    const { path, plan } = await planOffer(ws, body as Record<string, unknown>);
    const name = path.split('/').pop()!;
    return { body: { file: path, ok: plan.ok, issues: plan.issues, lines: plan.planned.map((c) => offerLine(name, c)) } };
  });

  /** One open proposal per trader file (step 8b). Said plainly, before anything is stored. */
  async function assertTraderFileFree(built: Built, own: string | undefined, rd: Reads) {
    const others = await statusesOfAll(rd);
    for (const f of built.files) {
      if (classify(f.path) !== 'trader') continue;
      const open = others.find((o) => o.p.id !== own && (o.status === 'pending' || o.status === 'approved') && (o.p.payload as Built).files.some((g) => g.path === f.path));
      if (open) throw conflict('trader-file-open', `${open.p.id} is already open on ${f.path.split('/').pop()}. Approve and apply it, or reject it, before changing this trader file again.`);
    }
  }

  // ---- proposals
  /**
   * The open proposals a new one takes the place of (F-356). Each is named with the revision the screen showed, and must still wait just like that: an older screen
   * must never take back what the owner approved, or bring back what he rejected, after it was read. Otherwise the new one is not made either.
   */
  async function toReplace(replaces: unknown, rd: Reads): Promise<string[]> {
    if (replaces === undefined) return [];
    const all = Array.isArray(replaces) ? (replaces as ({ id?: unknown; revision?: unknown } | null)[]) : [null];
    if (all.some((r) => typeof r?.id !== 'string' || typeof r.revision !== 'string' || !r.revision) || new Set(all.map((r) => r!.id)).size !== all.length) throw bad('Each proposal to take the place of needs its number and the revision it was shown with, once.');
    const since: Record<string, string> = { approved: 'has been approved in the meantime', applied: 'has been saved in the meantime', rejected: 'has been rejected in the meantime', stale: 'is out of date now', unconfirmed: 'may have been saved' };
    for (const r of all) {
      const p = need(r!.id as string); const was = await currentStatus(p, rd); sureOf(p, rd); const why = since[was] ?? (r!.revision === (await viewOne(p.id, rd)).revision ? null : 'has been changed in the meantime');
      if (why) throw conflict('replaced-changed', `${p.id} ${why}, so the new proposal that was to take its place was not made. Look at what is there now, then send again.`);
    }
    return all.map((r) => r!.id as string);
  }
  /**
   * "Make it again" of a proposal that only says a line or a file (an older Studio made it), when that file has changed since: another trader can have the line now, and another zone the file name. Nothing says which
   * one he saw, so nothing is made (F-461, F-462). Such a request is known by the proposal that it is taken from, and that proposal is kept for good: a window that still shows it can send it long after he discarded or saved it
   * somewhere else, so it counts whatever became of it (F-550).
   */
  async function refuseUnclear(request: Record<string, unknown> & { kind: string }, rd: Reads): Promise<void> {
    if (!saysNotWhich(request)) return; const text = JSON.stringify(request); const zone = request.kind === 'zone-delete' || request.kind === 'zone';
    const isOpen = (p: { status: string }) => p.status === 'pending' || p.status === 'approved'; const same = store.list().filter((p) => p.kind === request.kind && JSON.stringify(p.request) === text);
    for (const p of [...same.filter(isOpen), ...same.filter((x) => !isOpen(x))]) { // an open one is named first: that is the one he sees
      const open = isOpen(p); const f = (p.payload as Built).files[0]!;
      // "delete the zone and keep its traders" is about the zone alone; with its traders it is also about who stood there
      const fits = request.kind === 'zone-delete' && (request.removeTraders !== true || request.was !== undefined) ? (await rd.sha(f.path).catch((e: unknown) => { unseen(p, rd, e); return null; })) === f.baseSha256 : (await currentStatus({ ...p, status: 'pending' }, rd)) !== 'stale';
      sureOf(p, rd); if (fits) continue;
      throw conflict('unclear-which', `${p.id} was made by an older Studio, which did not write down which ${zone ? 'zone' : 'trader'} you saw, and the files have changed since. So Studio cannot tell whether this is still the same one, and no new proposal was made. ${open ? `Discard ${p.id}, open` : 'Open'} Traders and make the change there.`);
    }
  }
  route('POST', '/api/proposals', async ({ body }) => {
    if (!body || typeof body !== 'object') throw bad('A proposal request is needed.');
    const { replaces, ...request } = body as Record<string, unknown> & { kind: string }; // not part of the proposal: "Make it again" would name them once more
    return exclusive(async () => {
      const rd = reads();
      const old = await toReplace(replaces, rd);
      await refuseUnclear(request, rd);
      const { request: found = request, ...built } = await make(request, rd.from); // where a placed trader was looked up, its line as it is now
      await assertTraderFileFree(built, undefined, rd);
      const id = store.nextId();
      named(built, id);
      store.insert({ id, kind: request.kind, status: 'pending', request: found, payload: built, requiresConfirmation: built.requiresConfirmation }, now(), old);
      return { status: 201, body: await viewOne(id, rd) };
    });
  });
  // What a change would do, before the owner makes it: nothing is stored
  route('POST', '/api/proposals/check', async ({ body }) => {
    if (!body || typeof body !== 'object') throw bad('A proposal request is needed.');
    return { body: await exclusive(async () => { const { preview, summary } = await make(body, reads().from); return { preview, summary }; }) };
  });
  route('GET', '/api/proposals', async () => ({ body: { proposals: await viewAll(reads()) } }));
  route('GET', '/api/proposals/:id', async ({ params }) => {
    return { body: await viewOne(need(params[0]!).id, reads()) };
  });
  route('PATCH', '/api/proposals/:id', async ({ params, body }) => exclusive(async () => {
    const p = need(params[0]!);
    const rd = reads();
    const was = await currentStatus(p, rd);
    if (was !== 'pending') throw conflict('not-pending', `${p.id} is ${was} and can no longer be changed.`);
    sureOf(p, rd);
    if (!body || typeof body !== 'object') throw bad('The changes are needed.');
    const { kind: _k, file: _f, revision, ...changes } = body as Record<string, unknown>;
    if (typeof revision !== 'string' || !revision) throw bad('Look at the proposal first: the request must carry the revision it was shown with.');
    if (revision !== (await viewOne(p.id, rd)).revision) throw conflict('proposal-changed', `${p.id} was changed after you looked at it, so this change was not made. Look at it as it is now, then change it.`);
    const req = { ...(p.request as Record<string, unknown>), ...changes };
    if ('nominal' in changes && !('min' in changes)) delete req.min; // a new nominal gets a freshly computed min
    const { request: found = req, ...built } = await make(req, rd.from);
    await assertTraderFileFree(built, p.id, rd);
    named(built, p.id);
    store.update(p.id, { request: found, payload: built, requiresConfirmation: built.requiresConfirmation, confirmed: false }, now());
    return { body: await viewOne(p.id, reads()) };
  }));
  route('POST', '/api/proposals/:id/approve', async ({ params, body }) => exclusive(async () => {
    const p = need(params[0]!);
    await refuseUnfinished();
    const rd = reads(true); // F-141 round 2: approve reads the Market files and compares hashes
    const st = await currentStatus(p, rd);
    if (st === 'stale') throw conflict('stale-proposal', `${p.id} was made from files or percentages that have changed since. Make the proposal again.`);
    if (st === 'unconfirmed') throw conflict('save-unconfirmed', UNCONFIRMED_TEXT(p.id));
    if (st !== 'pending') throw conflict('not-pending', `${p.id} is ${st} and cannot be approved.`);
    sureOf(p, rd);
    if (typeof body?.revision !== 'string' || !body.revision) throw bad('Look at the proposal first: the request must carry the revision it was shown with.');
    const { revision, conflictsWith: clash } = await viewOne(p.id, rd);
    if (body.revision !== revision) throw conflict('proposal-changed', `${p.id} was changed after you looked at it, so it was not approved. Nothing was written. Look at it as it is now, then approve it.`);
    if (clash.length) throw conflict('conflict', `${p.id} changes the same value as ${clash.join(', ')}. Reject one of them before approving.`);
    if (p.requiresConfirmation && !(body && body.confirm === true)) {
      throw conflict('confirmation-needed', `${p.id} needs your confirmation: ${(p.payload as Built).preview.notes.join(' ')}`);
    }
    store.update(p.id, { status: 'approved', confirmed: p.requiresConfirmation }, now());
    return { body: await viewOne(p.id, rd) };
  }));
  route('POST', '/api/proposals/:id/reject', async ({ params }) => exclusive(async () => {
    const p = need(params[0]!);
    if (p.status !== 'pending' && p.status !== 'approved' && p.status !== 'applying') throw conflict('not-pending', `${p.id} is ${p.status} and cannot be rejected.`);
    store.update(p.id, { status: 'rejected' }, now());
    return { body: await viewOne(p.id, reads()) };
  }));

  // ---- batches, history, rollback
  // FR5 (X-20, X-30, X-43, X-44), FR6 (X-62, X-59): there is no repair at start-up. A batch that was committed but could not be recorded in the database (see the apply route) leaves its proposal locked ('applying', stored BEFORE the save started); the
  // proposal then shows as stale and the owner reads the History. Studio never marks a proposal applied from files it has to guess are a committed batch.
  /** Everything an apply could touch: the commit, Studio's tags, anything uncommitted, the ledger folder and the batch's files. */
  async function repoState(paths: string[]): Promise<string> {
    const read = (args: string[]) => gitText(opts.repoRoot, args).catch(() => 'unreadable');
    let ledger: string[] = [];
    try { ledger = readdirSync(join(opts.repoRoot, LEDGER_DIR)).sort(); } catch { /* no batch yet */ }
    return JSON.stringify([
      await read(['rev-parse', 'HEAD']), await read(['tag', '--list', 'studio/*']),
      await read(['status', '--porcelain', '--untracked-files=all', '--', ...roots, LEDGER_DIR]),
      ledger, await Promise.all(paths.map((p) => ws.sha(p).catch(() => 'unreadable'))),
    ]);
  }
  /** F-131: a Git or system failure is said plainly, but only when it is seen that nothing was written (GR-093). */
  async function applyFailure(e: unknown, paths: string[], was: string): Promise<unknown> {
    if (e instanceof BatchError && e.fixId) return e; // something is left, and "Fix this for me" is offered for it (noted)
    const technical = e instanceof BatchError ? e.code === 'git-failed' || e.code === 'read-back-failed' : !(e instanceof RangeError);
    if (!technical) return e; // the other reasons are already plain and say what to do
    console.error('Studio: applying a batch failed.', e);
    if (!(e instanceof BatchError && e.untouched) && (await repoState(paths)) !== was) return e;
    const held = heldFile(e);
    if (held) return new ApiError(409, 'file-in-use', `${held} could not be written, because another program has it open or Windows does not allow it. Nothing was written or changed. Close the program that uses it (an editor, antivirus, backup or sync tool), then try again.`);
    return new ApiError(500, 'apply-failed', 'The changes could not be saved to Git. Nothing was written or changed.');
  }
  /** The file another program kept Studio from writing, by its name in the working copy; undefined when that is not what went wrong. */
  function heldFile(e: unknown): string | undefined {
    for (let x = e as (NodeJS.ErrnoException & { dest?: string; cause?: unknown }) | undefined, i = 0; x && i < 5; x = x.cause as typeof x, i++) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(String(x.code)) || !(x.dest ?? x.path)) continue;
      const full = x.dest ?? x.path!;
      const rel = relative(opts.repoRoot, join(dirname(full), basename(full).replace(/^\.(.+)\.studio-tmp$/, '$1'))).split('\\').join('/');
      return rel.startsWith('..') || isAbsolute(rel) ? undefined : rel;
    }
    // Git says it in words when it puts a file back
    return e instanceof BatchError && e.code === 'git-failed' ? /unable to (?:unlink old|create file) '?([^'\n]+?)'?: (?:Permission denied|Invalid argument|Device or resource busy)/.exec(e.message)?.[1] : undefined;
  }
  route('POST', '/api/batches', async ({ body }) => exclusive(async () => {
    const ids = body?.proposalIds;
    if (!Array.isArray(ids) || !ids.length || !ids.every((x) => typeof x === 'string')) throw bad('Give the ids of the approved proposals to apply.');
    if (new Set(ids).size !== ids.length) throw bad('A proposal is listed twice.');
    const ps = ids.map(need);
    await refuseUnfinished();
    const rd = reads(true); // F-172: each file is read once for the checks below; applyBatch reads and checks the files again itself. F-141 round 2: the Market is read and hashed
    for (const p of ps) {
      const st = await currentStatus(p, rd);
      if (st === 'stale') throw conflict('stale-proposal', `${p.id} was made from files or percentages that have changed since. Make the proposal again.`);
      if (st === 'unconfirmed') throw conflict('save-unconfirmed', UNCONFIRMED_TEXT(p.id));
      if (st !== 'approved') throw conflict('not-approved', `${p.id} is ${st}; only approved proposals can be applied.`);
      sureOf(p, rd);
    }
    const everything = await statusesOfAll(rd);
    for (const p of ps) {
      const clash = (await view(p, everything, rd)).conflictsWith;
      if (clash.length) throw conflict('conflict', `${p.id} changes the same value as ${clash.join(', ')}. Reject one of them before applying.`);
    }
    const seen = new Map<string, string>();
    for (const p of ps) for (const k of new Set(keys(p.payload as Built))) {
      if (seen.has(k)) throw conflict('conflict', `${seen.get(k)} and ${p.id} both change ${k.split('\0').slice(1).join(' / ')}. Apply only one of them.`);
      seen.set(k, p.id);
    }
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const f = deleteClash(ps[i]!.payload as Built, ps[j]!.payload as Built);
      if (f) throw conflict('conflict', `${ps[i]!.id} and ${ps[j]!.id} both change ${f}, and one of them deletes it. Apply only one of them.`);
    }
    const byPath = new Map<string, ProposedFileChange>();
    // T6: the traders.map lines each proposal takes out, and the other edits of that file (a moved trader, lines added at the end)
    const lineCuts = new Map<string, { lines: Set<number>; others: ByteEdit[] }>();
    for (const p of ps) for (const f of (p.payload as Built).files) {
      if (f.removesLines && !f.remove) { const c = lineCuts.get(f.path) ?? { lines: new Set(), others: [] }; for (const i of f.removesLines) c.lines.add(i); lineCuts.set(f.path, c); }
      const cur = byPath.get(f.path);
      // T5 (review R-3): on Windows two new files whose names differ only in capitals are the same file
      if (f.create && [...byPath.keys()].some((k) => k !== f.path && k.toLowerCase() === f.path.toLowerCase())) throw conflict('conflict', `${p.id} makes ${f.path}, and another proposal in this batch makes a file of the same name in different capitals (one file on Windows). Apply only one of them.`);
      if (cur && (cur.remove || f.remove)) throw conflict('conflict', `${p.id} and another proposal both change ${f.path}, and one of them deletes it. Apply only one of them.`);
      if (cur && (cur.create || f.create)) throw conflict('conflict', `${p.id} and another proposal both make or change the new file ${f.path}. Apply only one of them.`);
      if (cur) { cur.edits.push(...fromStored(f.edits)); cur.entries.push(...f.entries.map((e) => ({ ...e, proposal: p.id }))); if (f.economy) cur.economy = [...(cur.economy ?? []), ...f.economy]; if (f.sorting) cur.sorting = [...(cur.sorting ?? []), ...f.sorting]; }
      else byPath.set(f.path, { path: f.path, baseSha256: f.baseSha256, edits: fromStored(f.edits), entries: f.entries.map((e) => ({ ...e, proposal: p.id })), ...(f.create ? { create: true } : {}), ...(f.remove ? { remove: true } : {}), ...(f.economy ? { economy: [...f.economy] } : {}), ...(f.sorting ? { sorting: [...f.sorting] } : {}) });
    }
    for (const p of ps) for (const f of (p.payload as Built).files) if (lineCuts.has(f.path) && !f.removesLines) lineCuts.get(f.path)!.others.push(...fromStored(f.edits));
    // T6: every line the proposals take out goes at once, planned again on the file as it is (its hash is each proposal's base, checked above). When no
    // trader line is left, the file is deleted, as one proposal taking them all out would do. Another change on a line that goes cannot go with it.
    for (const [path, cut] of lineCuts) {
      const ch = byPath.get(path)!;
      const buf = await ws.read(path);
      if (sha256Hex(buf) !== ch.baseSha256) throw conflict('stale-proposal', `${path} has changed since these proposals were made. Make them again.`);
      const plan = removeMapLines(path, buf, parseTradersMap(buf), [...cut.lines]);
      const cuts = fromStored(plan.file.edits);
      if (cut.others.length && (plan.deletesFile || cut.others.some((o) => cuts.some((c) => o.start < c.end && c.start < o.end)))) {
        throw conflict('conflict', `Proposals in this batch change a line of ${path} that another of them takes out${plan.deletesFile ? ' (with it, no trader line is left, so the file would be deleted)' : ''}. Apply only one of them.`);
      }
      if (plan.deletesFile) { ch.remove = true; ch.edits = []; } else ch.edits = [...cut.others, ...cuts];
    }
    const changes = [...byPath.values()];
    const summary = typeof body.summary === 'string' && body.summary ? body.summary : batchSummary(ps.map((p) => (p.payload as Built).summary), changes.filter((c) => c.edits.length || c.create || c.remove).length);
    const paths = changes.map((c) => c.path);
    const was = await repoState(paths);
    let r: Awaited<ReturnType<typeof applyBatch>>;
    const pids = ps.map((p) => p.id);
    // FR6 (X-59): the proposals are marked 'applying' on disk BEFORE anything is saved. If Studio stops, the database fails or the outcome is unclear they stay that way and can never be applied again
    store.reserve(pids, now());
    try { r = await noted((keepNote, complete) => applyBatch({ repoRoot: opts.repoRoot, managedRoots: roots, changes, summary, now: opts.now, keepNote, complete })); }
    catch (e) {
      const out = await applyFailure(e, paths, was);
      // back to 'approved' only when the repository is seen to be exactly as it was before the run (nothing committed, nothing written, nothing left)
      if ((e instanceof BatchError && e.untouched) || (await repoState(paths)) === was) { try { store.release(pids, now()); } catch { /* stays 'applying': safe */ } }
      throw await wayOut(out);
    }
    try { store.markApplied(ps.map((p) => p.id), r.batch, now()); } // F-183: one transaction, not one disk commit per proposal
    catch (e) {
      // FR1 (X-8): the files are changed and committed, so this is not "nothing was changed". Say exactly that, with the batch id and what to do (nothing is repaired at the next start: Studio never marks a proposal applied from files it has to guess are a committed batch)
      console.error(`Studio: batch ${r.batch} was committed but could not be recorded.`, e);
      throw new ApiError(500, 'committed-not-recorded', `Batch ${r.batch} was saved: its files were changed and committed to Git (snapshots "${r.tags.before}" and "${r.tags.after}"), but it was not recorded as applied: Studio could not update its own database, so the proposals still show as not applied. Do not apply them again. What to do: look at the History, where ${r.batch} is listed. The files and the history are correct. These proposals now show as "Save not confirmed" because Studio did not record the save: that is expected, so make no new proposal for them; you can discard them.`);
    }
    return { status: 201, body: r };
  }));

  /**
   * F-183: every Studio snapshot tag with its commit, from ONE `git for-each-ref` (it was one `git rev-parse` per tag). F-232: the ORDER is the one of `git tag --list`
   * (which follows a configured tag.sort), as before. A tag that is not a plain commit tag or a tag object pointing straight at a commit, or that the list names but
   * the lookup does not return, is asked the old way, so it gives the same answer or failure as before.
   */
  async function snapshotCommits(): Promise<{ tag: string; commit: string }[]> {
    const names = (await gitText(opts.repoRoot, ['tag', '--list', 'studio/*'])).split('\n').filter(Boolean);
    const out = await gitText(opts.repoRoot, ['for-each-ref', '--format=%(refname)%09%(objecttype)%09%(objectname)%09%(*objecttype)%09%(*objectname)', 'refs/tags/studio/']);
    const known = new Map<string, string>();
    for (const line of out.split('\n').filter(Boolean)) {
      const [ref, type, oid, peeledType, peeled] = line.split('\t') as [string, string, string, string, string];
      if (type === 'commit') known.set(ref.slice('refs/tags/'.length), oid);
      else if (type === 'tag' && peeledType === 'commit') known.set(ref.slice('refs/tags/'.length), peeled);
    }
    return Promise.all(names.map(async (tag) => ({ tag, commit: known.get(tag) ?? (await gitText(opts.repoRoot, ['rev-parse', `${tag}^{commit}`])).trim() })));
  }
  route('GET', '/api/history', async () => {
    const l = readLedger(opts.repoRoot);
    // a run that Studio was stopped in is not in the list as if it had been saved; its half-made record is also why nothing can be said about the others, not a lost snapshot
    // F-334: one that is saved belongs in the list
    for (const left of (await openFailures()).filter((r) => r.running && !r.saved && !r.putBack)) {
      l.batches = l.batches.filter((b) => b.batch !== left.id); l.rollbacks = l.rollbacks.filter((r) => r.id !== left.id);
      if (l.unavailable) l.unavailable = `The status of the changes is not known until "Fix this for me" is pressed for ${left.id}: ${left.plain === stoppedText(left.kind, left.id) ? 'Studio was stopped in the middle of it' : 'it could not be put back completely'}.`;
    }
    const snapshots = await snapshotCommits();
    return { body: { batches: l.batches, rollbacks: l.rollbacks, entries: computeStatuses(l).map((r) => ({ ...r.entry, status: r.status })), snapshots, ...(l.unavailable ? { unavailable: l.unavailable } : {}) } };
  });
  route('POST', '/api/rollbacks', async ({ body }) => exclusive(async () => {
    if (typeof body?.target !== 'string' || !body.target) throw bad('Give the snapshot to roll back to.');
    if (body.target.includes('\0') || body.target.length > 500) throw bad('That is not a snapshot name.');
    if (typeof body.token !== 'string' || !body.token) throw bad('Look at the restore first: the request must carry the token from its preview.');
    await refuseUnfinished();
    try { return { status: 201, body: await noted((keepNote, complete) => rollbackTo({ repoRoot: opts.repoRoot, managedRoots: roots, target: body.target, token: body.token, now: opts.now, keepNote, complete })) }; }
    catch (e) {
      const held = heldFile(e);
      const { recovery, plain, noFix, capitals } = e as BatchError;
      if (!held || recovery || plain || noFix) throw await wayOut(e); // with none of these the clean-up has seen that everything is back as it was (batch/recovery.ts)
      throw new ApiError(409, 'file-in-use', `${held} could not be put back, because another program has it open or Windows does not allow it. Nothing was restored${capitals ? '' : ' or changed'}. Close the program that uses it (an editor, antivirus, backup or sync tool), then restore again.${capitals ? ` ${capitals}` : ''}`);
    }
  }));

  route('POST', '/api/rollbacks/preview', async ({ body }) => {
    if (typeof body?.target !== 'string' || !body.target) throw bad('Give the snapshot to preview.');
    if (body.target.includes('\0') || body.target.length > 500) throw bad('That is not a snapshot name.');
    await refuseUnfinished();
    return { body: await atWork(() => previewRollback({ repoRoot: opts.repoRoot, managedRoots: roots, target: body.target, explain: wayOut })) };
  });
  // R1: "Fix this for me" after a failed apply or rollback. It works only from the record Studio made of the failed run (never from a guess), the preview changes
  // nothing, and the fix is a data write, so it runs one at a time like every other write. A fix needs the token its preview returned.
  const fixOpts = { repoRoot: opts.repoRoot, managedRoots: roots, since };
  const recordOf = async (uid: unknown, pressed = false) => {
    if (typeof uid !== 'string' || !/^[0-9a-f-]{36}$/.test(uid)) throw bad('Give the failure to fix (the fixId the error came with).');
    const rec = uid === going ? undefined : store.getFailure(uid);
    if (!rec) throw new BatchError('nothing-to-fix', 'There is nothing to fix here: Studio has no record of this failure (it may already have been fixed).');
    // F-328: the list was made when Git gave no answer, say. A save or restore that is finished is never taken back by this button
    const state = await judged(rec);
    if (state === 'staging') return asSaved(rec);
    // the lock file he was shown is gone, and another one is there under its name: not Studio's, so it stays
    if (pressed && nothingToDo(state) && (await lockReplaced(opts.repoRoot, rec).catch(() => true))) throw await wayOut(new BatchError('fix-stale', `Something changed since you looked at the fix for ${rec.kind} ${rec.id}, so Studio did nothing.`), ['fix-stale']);
    if (nothingToDo(state)) throw new BatchError('nothing-to-fix', `Studio has looked again, and nothing of ${rec.id} is left to put back, so it changed nothing. History shows what is saved.`);
    return rec;
  };
  // X-16: a note whose snapshot now belongs to something else is Studio's own stale note: it is dropped, and nothing else is touched
  const retiring = async <T,>(rec: { uid: string }, run: () => Promise<T>): Promise<T> => {
    try { return await run(); }
    catch (e) { if ((e as { retire?: boolean }).retire) { try { store.deleteFailure(rec.uid); } catch { /* the note stays; the message is the same */ } } throw e; }
  };
  route('GET', '/api/fixes/open', async () => ({ body: { failures: (await openFailures()).map((r) => ({ id: r.id, uid: r.uid, kind: r.kind, plain: r.plain, createdAt: r.createdAt, ...(r.saved ? { saved: true } : r.putBack ? { putBack: true } : {}) })) } }));
  route('POST', '/api/fixes/preview', async ({ body }) => { const rec = await recordOf(body?.uid); return { body: await retiring(rec, () => previewFix(fixOpts, rec)) }; });
  route('POST', '/api/fixes', async ({ body }) => exclusive(async () => {
    const rec = await recordOf(body?.uid, true);
    if (typeof body?.token !== 'string') throw bad('Open the fix preview first: the fix needs the token it gives.');
    fixing = rec.uid;
    let r: Awaited<ReturnType<typeof fixFromSnapshot>>;
    try { r = await atWork(() => retiring(rec, () => fixFromSnapshot(fixOpts, rec, body.token))); }
    catch (e) {
      if (e instanceof BatchError && e.recovery) try { e.recovery = { ...e.recovery, locks: store.getFailure(rec.uid)?.locks }; } catch { /* it keeps what was known when the button was pressed */ }
      throw e instanceof BatchError && !e.message.includes('.lock') ? await wayOut(e, ['restore-failed', 'staged-changes', 'git-failed']) : e; // F-345: also here the lock file that is in the way is named
    }
    finally { fixing = null; }
    // F-483: another run can have a box of its own, and its button takes its own lock files away: those are not called another program's
    const others = (await openFailures().catch(() => [])).filter((f) => f.running && f.uid !== rec.uid); const theirs = new Set<string>();
    for (const f of others) for (const l of await locksOf(opts.repoRoot, f, since).catch(() => [])) theirs.add(join(opts.repoRoot, l));
    const locked = (await lockPaths()).filter((l) => !theirs.has(l)); // one of another program, or newer than this start: left alone, so it is not said that Studio can work again
    // X-23: the files are back; if only Studio's own note cannot be cleared, say so (pressing the button again finishes it: nothing is left to change)
    const done = { ...r, ...(locked.length ? { locked } : {}), ...(others.length ? { more: true } : {}) };
    try { store.deleteFailure(rec.uid); } catch { return { body: { ...done, noteKept: true } }; }
    return { body: done };
  }));
  // X1: export. All three take their turn with the saves, so a list is never made from a half-finished one.
  const where = { repoRoot: opts.repoRoot, workDir: opts.workDir };
  /** F-347: what was just done stands, also when the list after it cannot be made. Then that is what is said, and not that nothing was changed. */
  const listAfter = async (done: string, all: boolean) => {
    try { return await atWork(() => exportState({ ...where, all })); }
    catch (e) {
      const why = await wayOut(e);
      if (!(why instanceof BatchError || why instanceof ApiError)) { console.error('Studio: the new list could not be made.', why); throw new ApiError(500, 'internal', `${done} But there is no new list yet: something went wrong inside Studio. Press "Check again".`); }
      why.message = `${done} But there is no new list yet: ${why.message.replace(' Nothing was changed.', '')}`; throw why;
    }
  };
  route('GET', '/api/export', async ({ q }) => exclusive(async () => {
    await refuseUnfinished();
    try { return { body: await atWork(() => exportState({ ...where, all: q.get('from') === 'start' })) }; } catch (e) { throw await wayOut(e); }
  }));
  route('POST', '/api/export', async ({ body }) => exclusive(async () => {
    if (typeof body?.token !== 'string' || !body.token) throw bad('Look at the list first: the request must carry the token it came with.');
    const all = body.all === true;
    await refuseUnfinished();
    let id: string;
    try { id = await atWork(() => makeExport({ ...where, all, token: body.token, notCopied: typeof body.notCopied === 'string' ? body.notCopied : undefined, deletes: Array.isArray(body.deletes) ? body.deletes : [] })); } catch (e) { throw await wayOut(e); }
    return { status: 201, body: await listAfter(`The folder ${id} was made.`, all) };
  }));
  route('POST', '/api/export/copied', async ({ body }) => exclusive(async () => {
    if (typeof body?.id !== 'string' || !/^E-\d{4,}$/.test(body.id)) throw bad('Give the export folder that was copied, such as E-0001.');
    await refuseUnfinished();
    await markCopied({ ...where, id: body.id });
    return { body: await listAfter(`${body.id} is marked as copied.`, false) };
  }));
  route('GET', '/api/mods', async () => exclusive(async () => ({ body: await modsHealth(where) }))); // V1: read only; takes its turn, so no half-written file is seen
  route('GET', '/api/snapshots/verify', async ({ q }) => {
    const id = q.get('batch') ?? '';
    if (!/^B-\d{4,}$/.test(id)) throw bad('Give a batch id such as B-0001.');
    const b = recordToCheckBy(opts.repoRoot, id); // F-198: the batch's record only, no Git ancestry question
    if (!b) throw notFound(`There is no batch ${id}.`);
    const files = Object.fromEntries(b.files.filter((f) => !f.created).map((f) => [f.path, f.sha256Before])); // T5: a file the batch made is not in its "before" snapshot
    const after = Object.fromEntries(b.files.filter((f) => !f.deleted).map((f) => [f.path, f.sha256After])); // T6: a file the batch deleted is not in its "after" snapshot
    const before = await verifySnapshotRestores({ repoRoot: opts.repoRoot, ref: b.tags.before, managedRoots: roots, expected: files, absent: b.files.filter((f) => f.created).map((f) => f.path) });
    const aft = await verifySnapshotRestores({ repoRoot: opts.repoRoot, ref: b.tags.after, managedRoots: roots, expected: after, absent: b.files.filter((f) => f.deleted).map((f) => f.path) });
    return { body: { batch: id, ok: before.ok && aft.ok, before, after: aft } };
  });

  // ---- what the parts of milestone 2 add (features.ts)
  try { for (const f of features) f.routes?.({ route, ws, files: opts, exclusive, now }); }
  catch (e) { store.close(); throw e; } // as F-076: a failed start leaves no database open

  // ---- HTTP plumbing
  const send = (res: ServerResponse, status: number, body: unknown) => {
    const data = JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(data) });
    res.end(data);
  };
  const fail = (res: ServerResponse, status: number, code: string, message: string, fixId?: string, plain?: string) => send(res, status, { error: { code, message, ...(fixId ? { fixId } : {}), ...(fixId && plain ? { plain } : {}) } }); // FR2 (X-10): the plain text (no terminal commands) travels with the fixId, so a screen that cannot load the failure list still shows no commands

  let port = 0;
  let answering = 0; // requests without an answer yet
  const server: Server = createServer((req, res) => { answering++; void handle(req, res).finally(() => { answering--; }); });
  async function handle(req: IncomingMessage, res: ServerResponse) {
    try {
      const host = (req.headers.host ?? '').toLowerCase();
      const okHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      if (!okHosts.includes(host)) return fail(res, 403, 'bad-host', 'Studio only answers requests addressed to this computer.');
      const origin = req.headers.origin;
      if (origin && !okHosts.some((h) => origin === `http://${h}`)) return fail(res, 403, 'bad-origin', 'Studio does not accept requests from other websites.');
      const url = new URL(req.url ?? '/', `http://${host}`);
      let body: any;
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        if (!String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) {
          req.resume(); return fail(res, 415, 'bad-content-type', 'Send JSON (content-type application/json).');
        }
        let size = 0; const chunks: Buffer[] = [];
        for await (const c of req) { size += c.length; if (size <= MAX_BODY) chunks.push(c as Buffer); }
        if (size > MAX_BODY) return fail(res, 413, 'too-large', 'That request is too large.');
        const t = Buffer.concat(chunks).toString('utf8');
        try { body = t ? JSON.parse(t) : {}; } catch { return fail(res, 400, 'bad-json', 'The request was not valid JSON.'); }
        // F-015 / F-191: the body of every write is one JSON object (null, a list, a number or a string is a plain 400, not a crash)
        if (body === null || typeof body !== 'object' || Array.isArray(body)) return fail(res, 400, 'bad-json', 'The request must be one JSON object.');
      }
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = r.re.exec(url.pathname);
        if (!m) continue;
        let params: string[];
        try { params = m.slice(1).map(decodeURIComponent); } catch { return fail(res, 400, 'bad-path', 'That address is not valid.'); } // F-178
        const out = await r.fn({ q: url.searchParams, body, params });
        return send(res, out.status ?? 200, out.body);
      }
      if (opts.staticDir && (req.method === 'GET' || req.method === 'HEAD') && !url.pathname.startsWith('/api/')) {
        const hit = await serveStatic(opts.staticDir, url.pathname);
        if (hit === 'bad') return fail(res, 400, 'bad-path', 'That address is not valid.');
        if (hit) { res.writeHead(200, { 'content-type': hit.type, 'content-length': hit.data.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); return res.end(req.method === 'HEAD' ? undefined : hit.data); }
      }
      return fail(res, 404, 'not-found', `There is no such address: ${url.pathname}`);
    } catch (e) {
      if (e instanceof ApiError) return fail(res, e.status, e.code, e.message);
      if (e instanceof BatchError) {
        // R1: a failed run that left a record can be fixed with the button: the record is kept here until the fix succeeds
        let fixId: string | undefined;
        let message = e.message;
        // FR7 (X-74): the button is promised only after the database has stored the record; when it could not, the message says there is no button
        if (e.fixId) { fixId = e.fixId; return fail(res, BATCH_STATUS[e.code] ?? 500, e.code, message, fixId, (e.plain ?? message) + FIX_TAIL); }
        if (e.recovery) { try { store.saveFailure(e.recovery); fixId = e.recovery.uid; } catch { try { fixId = store.getFailure(e.recovery.uid)?.uid; } catch { /* no button */ } } message += fixId ? FIX_TAIL : NO_FIX_TAIL; }
        return fail(res, BATCH_STATUS[e.code] ?? 500, e.code, message, fixId, fixId ? (e.recovery?.plain ?? '') + FIX_TAIL : undefined);
      }
      if (e instanceof RangeError) { const a = rangeErrorToApi(e); return fail(res, a.status, a.code, a.message); }
      return fail(res, 500, 'internal', 'Something went wrong inside Studio. Nothing was changed by this request unless it says otherwise.');
    }
  }

  await eachNote(closeLocks); // a run that Studio was stopped in: its Git has stopped too, so what is there now and was not there before it is what it left (F-349)
  try {
    await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(opts.port ?? 4180, opts.host ?? '127.0.0.1', resolve); });
  } catch (e) { store.close(); throw e; } // F-076: a failed start (port in use) must not leave the database open
  let closing: Promise<void> | undefined;
  const addr = server.address() as AddressInfo;
  port = addr.port;
  return {
    port, address: addr.address,
    // F-077: safe to call twice. A save or restore that is going on is finished first, and its answer is sent
    close: () => (closing ??= (async () => {
      stopping = true; for (const f of features) f.close?.(); // before the wait for a save, so that an AI run asks nothing more meanwhile
      const busy = waiting > 0;
      const closed = new Promise<void>((resolve) => { server.close(() => resolve()); });
      if (busy) { await chain; for (let i = 0; i < 40 && answering > 0; i++) await new Promise((r) => setTimeout(r, 25)); }
      server.closeAllConnections();
      await closed; store.close();
    })()),
  };
}
