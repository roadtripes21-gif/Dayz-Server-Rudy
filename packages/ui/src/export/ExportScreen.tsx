import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExportCheck, ExportState, StudioApi } from '../api';
import { Shell } from '../shell/Shell';
import { errorText } from '../shell/unsent';
import { onTold, useInFront } from '../shell/otherWindows';
import { formatWhen } from '../history/model';
import { LOOT_FOLDER } from '@studio/core/src/loot/files';
import { asFarAsKnown, CHANGE, checkSaid, checkSummary, emptyText, LEVEL, listTitle, LOOK_FIRST, lookFirst, lootPlaces, madeText, MAP_HELP, MORE_MAY, notListed, toDelete, toPutRight, WAITING, wantDeleted, whatChanged, whyEmpty, WOULD, type Trust } from './model';

const Pill = ({ tone, children }: { tone: string; children: React.ReactNode }) => <span className={`pill ${tone}`}>{children}</span>;
const files = (n: number) => `${n.toLocaleString('en-GB')} file${n === 1 ? '' : 's'}`;
const SHOWN = 200;
/** `quiet` = a check that nobody pressed a button for. */
type Step = 'check' | 'quiet' | 'make' | 'mark';
/** In the middle of a sentence. */
const when = (iso: string) => formatWhen(iso, new Date()).replace(/^Just/, 'just');

/** X1 (mock-ups 12 and 13): check the working copy, list what changed since the owner last copied, and make a folder of just those files. Studio never touches the server (D-026). */
export function ExportScreen({ api }: { api: StudioApi }) {
  const [state, setState] = useState<ExportState | null>(null);
  const [seen, setSeen] = useState(() => new Date()); // when `state` came in
  const [all, setAll] = useState(false);
  const [error, setError] = useState<string | null>(null); // why the last check failed
  const [failed, setFailed] = useState<string | null>(null); // why "make" or "I've copied them" failed: no check wipes it before he could read it
  const [busy, setBusy] = useState<Step | null>('check');
  const [showChecks, setShowChecks] = useState(false);
  const [ticked, setTicked] = useState<string | null>(null); // the folder the box was ticked for: a new folder starts unticked
  const [copied, setCopied] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null); // the folder "Did you copy it?" is asked about (Codex X-7)
  /** He said that he wants every file deleted that this one list names (`token`). `made`: and Studio made the folder on that word. Never kept for another list, nor when he comes back to this screen (Codex, 30 Dec). */
  const [agreed, setAgreed] = useState<{ token: string; made: boolean } | null>(null);
  const running = useRef(0);
  const doing = useRef<Step | null>(null);
  const again = useRef(false); // something may have changed after the running request was sent
  const listed = useRef(false); // `all`, for the check nobody pressed a button for
  const top = useRef<HTMLDivElement>(null); const end = useRef<HTMLDivElement>(null); const room = useRef(0); // the height from the made folder to the tick box

  /**
   * One request at a time counts: an answer that a later request has overtaken is dropped. `everything`: which list the answer is.
   * When something changed after it was sent, its answer can be from before that: another check follows at once, and until then nothing is called right (Codex X-1 of 24 Dec).
   */
  const run = useCallback(async (what: Step, everything: boolean, fn: () => Promise<ExportState>): Promise<boolean> => {
    const mine = ++running.current; const newest = () => running.current === mine;
    const checks = what === 'check' || what === 'quiet'; let ok = false;
    room.current = top.current && end.current ? end.current.getBoundingClientRect().top - top.current.getBoundingClientRect().top : 0;
    again.current = false; doing.current = what; setBusy(what);
    if (what !== 'quiet') { setError(null); setFailed(null); setAsking(null); }
    try {
      const next = await fn();
      if (!newest()) return false;
      setState(next); setAgreed((a) => (a?.token === next.token ? a : null)); setSeen(new Date()); setAll(everything); listed.current = everything; setError(null); ok = true;
    } catch (e) {
      if (!newest()) return false;
      if (checks) { setError(errorText(e)); setState(null); } else setFailed(errorText(e)); // an old answer is not left beside a failed check (re-check R-10)
    }
    doing.current = null; setBusy(null);
    // after a failed step too: the list as it is now, with the message kept
    if (again.current || (!ok && !checks)) void run('quiet', listed.current, () => api.getExport(listed.current));
    return ok;
  }, [api]);
  const check = useCallback((what: 'check' | 'quiet', everything: boolean) => run(what, everything, () => api.getExport(everything)), [api, run]);
  /** Something may have changed. Never interrupts a request that is running: that one looks again when its answer is in. */
  const look = useCallback(() => { if (doing.current) again.current = true; else void check('quiet', listed.current); }, [check]);
  useEffect(() => { void check('check', false); return () => { running.current++; doing.current = null; }; }, [check]);
  // this screen's own two requests already bring the new list; any other of this window (a save still running when he came here) has to be looked at
  useEffect(() => onTold((path, own) => { if (!(own && path.startsWith('/api/export'))) look(); }), [look]);
  const front = useInFront(look);

  const checking = busy === 'check' || busy === 'quiet';
  const locked = !!busy && busy !== 'quiet'; // a check nobody asked for locks nothing: his click on coming back must count
  async function make(notCopied?: string) {
    if (locked || !state || !sure) return;
    if (state.latest && state.latest.id !== notCopied) { setAsking(state.latest.id); return; } // once there is a newer folder, this one can no longer be marked
    setCopied(null);
    const deletes = gone.map((f) => f.name); let next: ExportState | null = null;
    // the yes he just gave is for this list, so it is for the folder made of it, as long as that is what came back
    if (await run('make', all, async () => (next = await api.makeExport(state.token, all, deletes, notCopied))) && deletes.length) { const n = next as ExportState | null; if (n?.latest?.current && JSON.stringify(n.latest.deletes) === JSON.stringify(deletes)) setAgreed({ token: n.token, made: true }); }
  }
  async function markCopied(id: string) {
    if (locked) return;
    if (await run('mark', false, () => api.markCopied(id))) { setCopied(id); setTicked(null); }
  }

  const made = state?.latest ?? null;
  const usable = made?.state === 'complete' ? made : null;
  const mapWrong = !!state?.checks.some((c) => c.id === 'one-map'); // then only what is wrong is on the screen, and what to do
  const gone = toDelete(state?.files ?? []); const sure = !gone.length || (!!state && agreed?.token === state.token);
  // What the last answer said: only then is "identical to your working copy" true (review R-1), and only then are there steps (F-335): a folder older than the list has none.
  const upToDate = !!usable?.current && !state?.blocked;
  // The one gate for everything that tells him what is right or what to do on the server (F-335, F-338, F-350). Every notice that something may have changed starts a request, or a new one
  // when the running one is answered, so while one runs, of whatever kind, the answer on the screen can be older than the files. He may go on; nothing old is called right. A new sentence on
  // this screen that rests on `state` goes through `trust` as well: export-assurances.test.tsx reads the whole screen in every state and does not let another one through.
  const settled = busy === null;
  const trust: Trust = !settled ? 'checking' : front ? 'now' : 'away';
  const summary = state ? checkSummary(state.checks) : null;
  const look1st = toPutRight(state?.checks ?? []); const places = lootPlaces(state?.files ?? []); const more = notListed(state?.checks ?? []); const why = whyEmpty(state?.checks ?? []); const unsaid = state?.files.length ? more : !!why;
  const onServer = (f: ExportState['files'][number]) => (!settled ? WAITING : look1st(f) ? LOOK_FIRST : f.change === 'delete' && !(upToDate && sure) ? WOULD : CHANGE[f.change]);
  const open = !usable || showChecks || !!state?.blocked;
  const toCopy = state?.files.filter((f) => f.change !== 'delete').length ?? 0;
  return (
    <Shell api={api} title="Export and Validate" current="export">
      <div className="body">
        <section className="pmain exp">
          <div className="eco-intro">Checks your working copy, then puts the changed files in one folder for you to copy to the server by hand. Studio never touches the server.</div>
          {[...new Set([mapWrong ? null : failed, error])].map((e) => (e ? <div key={e} role="alert" className="alert flat">{e}</div> : null))}
          {copied ? <div className="banner" role="status" data-testid="copied-banner"><span>{copied} is marked as copied. The next list starts from there.</span></div> : null}
          {!state && !error ? <div className="card empty" role="status">Checking the working copy…</div> : null}
          {!state && error ? <div className="actions-row"><button type="button" className="btn" disabled={!!busy} onClick={() => void check('check', all)}>Check again</button></div> : null}
          {state && summary ? (
            <>
              <section className="card exp-card" aria-label="Check">
                <div className="exp-head"><h2 className="h2"><span className="exp-n">1</span>Check</h2>
                  <div className="exp-acts">
                    <Pill tone={settled ? summary.tone : WAITING.tone}>{asFarAsKnown(summary.text, trust, seen, WAITING.label)}</Pill>
                    {usable && !state.blocked ? <button type="button" className="btn small" onClick={() => setShowChecks((v) => !v)}>{showChecks ? 'Hide checks' : 'Show checks'}</button> : null}
                    <button type="button" className="btn small" disabled={!!busy} onClick={() => void check('check', all)}>{checking ? 'Checking…' : 'Check again'}</button>
                  </div>
                </div>
                {open ? <div>{state.checks.map((c) => <CheckRow key={c.id} c={c} toCopy={toCopy} trust={trust} seen={seen} more={more} />)}</div> : null}
              </section>

              {!mapWrong ? <section className="card exp-card" aria-label="Changed files">
                <div className="exp-head">
                  <h2 className="h2"><span className="exp-n">2</span>{asFarAsKnown(listTitle(state.files, state.since.kind, all, look1st, unsaid, upToDate && sure), trust, seen, 'Checking which files changed…')}</h2>
                  <div className="exp-acts">
                    <span className="sub">{state.since.kind === 'copied' ? `last copied ${when(state.since.at)}${state.since.after ? ` (after ${state.since.after})` : ''}` : all ? '' : state.since.kind === 'none' ? (trust === 'now' && !unsaid ? 'nothing changed yet' : '') : trust === 'checking' ? '' : 'nothing marked as copied yet'}</span>
                    {state.since.kind === 'copied' || all ? <button type="button" className="link" disabled={locked} onClick={() => void check('check', !all)}>{all ? 'List only what changed since you last copied' : 'List everything since the start'}</button> : null}
                  </div>
                </div>
                {state.files.length ? (
                  <div className="exp-files">
                    <table aria-label="Changed files">
                      <thead><tr><th>File</th><th>On the server</th><th>What changed</th></tr></thead>
                      <tbody>{state.files.map((f) => (
                        <tr key={f.path}><td className="mono">{f.name}</td><td><Pill tone={onServer(f).tone}>{onServer(f).label}</Pill></td><td className="sub">{look1st(f) ? lookFirst(f, state?.checks ?? []) : whatChanged(f, trust)}</td></tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : <div className="sub" data-testid="no-files">{emptyText(state.since.kind, trust, why)}</div>}
                {(state.since.kind === 'first' || state.since.kind === 'none') ? <div className="sub exp-hand">Changes you saved in Git by hand before Studio's first change are not on this list.</div> : null}
              </section> : null}

              {!mapWrong && (state.files.length || made) ? (
                <section className="card exp-card" aria-label="Copy">
                  <div className="exp-head">
                    <h2 className="h2"><span className="exp-n">3</span>{!upToDate ? (toCopy || !state.files.length ? 'Make the folder to copy' : 'Make the export folder') : !settled ? 'The export folder' : !sure ? 'The export folder' : usable?.files ? 'Copy them across' : 'Delete on the server'}</h2>
                    {!upToDate ? (
                      <button type="button" className={`btn${usable ? '' : ' pri'}`} disabled={locked || state.blocked || !state.files.length || !sure} onClick={() => void make()}>{busy === 'make' ? 'Making the folder…' : usable ? 'Make a new folder' : 'Make the export folder'}</button>
                    ) : null}
                  </div>
                  {made && asking === made.id ? (
                    <div className="card tight warnbox" role="group" aria-label={`Did you copy ${made.id} to your server?`} data-testid="did-you-copy">
                      <b>Did you copy {made.id} to your server?</b>
                      <div className="exp-note">It was made {when(made.at)}, with {files(made.files)} to copy{made.deletes.length ? ` and ${made.deletes.length} to delete` : ''}. Choose Yes only if you did all of it while the server was stopped, with the files exactly as Studio made them. If you are not sure, or you changed a file in that folder, choose No: its files then stay on the list, so copying the new folder puts your server right either way.</div>
                      <div className="actions-row">
                        <button type="button" className="btn" disabled={locked} onClick={() => void markCopied(made.id)}>Yes, all of it</button>
                        <button type="button" className="btn pri" disabled={locked || state.blocked || !state.files.length || !sure} onClick={() => void make(made.id)}>No, or only part of it</button>
                        <button type="button" className="link" onClick={() => setAsking(null)}>Go back</button>
                      </div>
                    </div>
                  ) : null}
                  {gone.length && !state.blocked && !(upToDate && agreed?.made && sure) ? (
                    <div className="card tight warnbox" role="group" aria-label="Files that would be deleted" data-testid="would-delete">
                      <b>{settled && gone.length === 1 ? 'This file would be deleted from your server.' : 'These files would be deleted from your server.'}</b>
                      <ul className="exp-gone">{gone.map((f) => <li key={f.name}><span className="mono">{f.name}</span>{f.becomes ? <span className="sub"> only the capitals of its name change: it is copied back as <span className="mono">{f.becomes}</span></span> : null}</li>)}</ul>
                      <div className="exp-note">If even one of these files should stay, leave the box empty. Do not copy or delete anything. Ask Claude, or someone who can help with your saved files, to put the list right.</div>
                      <label className="confirm"><input type="checkbox" checked={sure} disabled={locked} onChange={(e) => setAgreed(e.target.checked ? { token: state.token, made: false } : null)} /> {wantDeleted(gone.length, settled)}</label>
                    </div>
                  ) : null}
                  {state.blocked ? <div className="itemnote badtext exp-note">Put the "Fix" lines above right first.</div> : null}
                  {made?.state === 'gone' ? <div className="itemnote warntext exp-note">The last folder, {made.id}, is no longer on the disk.</div> : null}
                  {made?.state === 'changed' ? <div className="itemnote warntext exp-note">{`The last folder, ${made.id}, no longer holds what Studio put in it: ${made.problems.slice(0, 5).join('; ')}${made.problems.length > 5 ? `; and ${settled ? `${made.problems.length - 5} ` : ''}more` : ''}. Do not copy from it.`}</div> : null}
                  {made?.state === 'unknown' ? <div className="itemnote warntext exp-note">{`Studio could not look in the last folder, ${made.id} (${made.problems.join('; ')}). Close any program that is using it and press "Check again".`}</div> : null}
                  {made && !usable && asking !== made.id ? (
                    <>
                      <div className="sub exp-note">{`${state.files.length ? 'If you have not copied its files, make the folder again. If' : 'If'} you had already copied or moved them all to the server, tick the box and press "I've copied them": anything changed since then stays on the list.`}</div>
                      <Copied id={made.id} ticked={ticked === made.id} busy={locked} onTick={(on) => setTicked(on ? made.id : null)} onDone={() => void markCopied(made.id)}>{already(made)}</Copied>
                    </>
                  ) : null}
                  {usable && asking !== usable.id ? (
                    <>
                      {!settled ? (
                        // as high as what it stands for: he comes back by clicking on the tick box or the button below, and it must not move from under his mouse
                        <div ref={top} className="card tight" role="status" data-testid="checking-again" style={{ minHeight: Math.max(0, room.current - 16), marginBottom: 16 }}>{busy === 'mark' ? `Writing down that ${usable.id} was copied…` : busy === 'make' ? 'Making the folder…' : 'Checking again whether this folder is still right…'}</div>
                      ) : (
                        <>
                          <div ref={top} className={`card tight${upToDate ? ' good' : ''}`} data-testid="made">{upToDate ? madeText(usable.files, front, seen, sure)
                            : usable.files ? `${asFarAsKnown(`${usable.id}, made ${when(usable.at)}: ${files(usable.files)}, as Studio made ${usable.files === 1 ? 'it' : 'them'}`, trust, seen)}.`
                            : `${usable.id}, made ${when(usable.at)}: no files to copy.`}<div className="mono exp-path">{usable.folder}</div></div>
                          {!upToDate ? <div className="card tight warnbox" data-testid="not-current" style={{ marginBottom: 16 }}>{state.blocked ? 'Something in your working copy has to be put right first (the "Fix" lines above), so it may no longer match this folder.' : 'The list above is not what this folder holds: something was saved or restored after it was made, or you are looking at another list.'} If you have not copied it yet, make a new folder{state.blocked ? ' once that is done' : ''}. If you have, press "I've copied them": what the folder does not hold stays on the list.</div> : null}
                          {/* never while something has to be put right: a "Fix" line can be about a file these steps tell him to delete (Codex X-2 of 24 Dec). Never of a folder older than the list: the file it says to delete can have been put back (F-335) */}
                          {upToDate && sure ? (
                            <>
                              <div className="card tight warnbox exp-stop"><b>Stop the server first.</b> A running server can overwrite these files, or read them half copied. Studio cannot see or stop your server.</div>
                              <ol className="exp-steps">
                                <li>Stop the server.</li>
                                {usable.deletes.length ? <li>Delete on the server: {usable.deletes.map((d, i) => <span key={d}>{i ? ', ' : ''}<span className="mono">{d}</span></span>)}</li> : null}
                                {/* after the deletes: on Windows a new name that differs only in capitals is the same file */}
                                {usable.files ? <li>Copy each file to the same place you took it from.{places.length ? <> Only the files in a folder <span className="mono">{LOOT_FOLDER}</span> are different: they go into {places.map((p, i) => <span key={p}>{i ? ' and ' : ''}<span className="mono">{p}</span></span>)}, as the list above shows. Make any folder your server does not have.</> : null}</li> : null}
                                <li>Start the server.</li>
                              </ol>
                            </>
                          ) : null}
                        </>
                      )}
                      <Copied at={end} id={usable.id} ticked={ticked === usable.id} busy={locked} onTick={(on) => setTicked(on ? usable.id : null)} onDone={() => void markCopied(usable.id)}>
                        {!upToDate || !sure ? already(usable) : `The server was stopped, and I ${usable.files && usable.deletes.length ? 'copied and deleted' : usable.files ? 'copied' : 'deleted'} everything listed`}
                      </Copied>
                    </>
                  ) : null}
                </section>
              ) : null}
            </>
          ) : null}
        </section>
      </div>
    </Shell>
  );
}

/** For the tick box when no steps are shown: what that folder held. */
const already = (f: { id: string; files: number; deletes: string[] }) => `I had already ${[f.files ? `copied everything ${f.id} held (${files(f.files)}, as Studio made ${f.files === 1 ? 'it' : 'them'})` : '', f.deletes.length ? `deleted ${f.deletes.join(', ')} on the server` : ''].filter(Boolean).join(' and ')}, while the server was stopped`;

/** The tick and the button that start the next list. They always speak of one folder: what that folder held, and nothing later, counts as copied. */
function Copied({ at, id, ticked, busy, onTick, onDone, children }: { at?: React.Ref<HTMLDivElement>; id: string; ticked: boolean; busy: boolean; onTick: (on: boolean) => void; onDone: () => void; children: React.ReactNode }) {
  return (
    <div ref={at} className="exp-head" data-testid={`mark-${id}`}>
      <label className="confirm"><input type="checkbox" checked={ticked} disabled={busy} onChange={(e) => onTick(e.target.checked)} /> {children}</label>
      <button type="button" className="btn pri" disabled={busy || !ticked} onClick={onDone}>I've copied them</button>
    </div>
  );
}

function CheckRow({ c, toCopy, trust, seen, more }: { c: ExportCheck; toCopy: number; trust: Trust; seen: Date; more: boolean }) {
  const [chosen, setOpen] = useState<boolean | null>(null);
  const open = chosen ?? c.level === 'fix'; // what has to be fixed is listed straight away, also when a later check finds it
  const [bold, rest] = checkSaid(c, toCopy, trust, seen, more); const level = trust === 'checking' && c.level === 'ok' ? WAITING : LEVEL[c.level];
  return (
    <div className="exp-check" data-testid={`check-${c.id}`}>
      <Pill tone={level.tone}>{level.label}</Pill>
      <div><b>{bold}</b> {rest} {c.items.length && c.id !== 'one-map' ? <button type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'}</button> : null}
        {c.id === 'one-map' ? <MapHelp c={c} /> : open && c.items.length ? (
          <ul className="exp-items">
            {c.items.slice(0, SHOWN).map((i, k) => <li key={k}><span className="mono">{i.path}</span>: {i.detail}</li>)}
            {c.items.length > SHOWN ? <li>{trust === 'checking' ? 'and more' : `and ${(c.items.length - SHOWN).toLocaleString('en-GB')} more`}</li> : null}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

/** While the map is not right: what Studio sees, and the one way on. Nothing else on Export says what to do then. */
function MapHelp({ c }: { c: ExportCheck }) {
  return (
    <div className="exp-map" data-testid="map-help">
      <ul>{c.items.map((i) => <li key={`${i.path} ${i.detail}`}><span className="mono">{i.path}</span>: {i.detail}</li>)}</ul>
      <div>{MORE_MAY}</div>
      <div><b>What to do</b><ol className="exp-steps">{MAP_HELP.map((t) => <li key={t}>{t}</li>)}</ol></div>
    </div>
  );
}
