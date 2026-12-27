// AI settings (milestone 2, goal 6; approved picture 4-ai-settings of 25 December 2026, in the project's own files: it is not in this public repository).
// The owner's key, the monthly limit, what was spent, the runs that are ready with their cost and exactly what is sent. Nothing here changes a server file.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { StudioApi } from '../api';
import { Shell } from '../shell/Shell';
import { errorText, useLeaveProtection } from '../shell/unsent';
import { ModalDialog } from '../shell/ModalDialog';
import { aiApi, type AiAnswerRow, type AiReady, type AiSent, type AiState } from './api';
import { amount, BILLING_PAGE, day, flaggedText, itemsText, KEYS_PAGE, likelyText, pounds, readLimit } from './model';
import './ai.css';

/** Asks the service to change something. False when it did not: what was typed then stays, and the message is shown beside `where`. */
type Act = (where: Where, fn: () => Promise<AiState>) => Promise<boolean>;
type Where = 'key' | 'limit' | 'jobs' | 'ready';
interface CardProps { s: AiState; busy: boolean; act: Act; error: string | null }
const Problem = ({ text }: { text: string | null }) => (text ? <div role="alert" className="alert inline">{text}</div> : null);
const outside = { target: '_blank', rel: 'noreferrer noopener' };

export function AiScreen({ api }: { api: StudioApi }) {
  const [s, setS] = useState<AiState | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [error, setError] = useState<{ where: Where; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState<string | null>(null); // null: the box is not open
  const [limit, setLimit] = useState<string | null>(null);
  const [looking, setLooking] = useState<{ id: string; n: number } | null>(null); const [flagged, setFlagged] = useState(false);
  const live = useRef(true); const last = useRef(0); const acting = useRef(false);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  /** An answer that was overtaken by a later question is dropped: it can say how things were before a change. */
  const load = useCallback(async () => {
    const mine = ++last.current;
    try { const x = await aiApi.state(); if (live.current && mine === last.current) { setS(x); setFailed(null); } }
    catch (e) { if (live.current && mine === last.current) setFailed(errorText(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const running = !!s?.running;
  useEffect(() => { // a run that is going on: how far it is
    if (!running) return;
    const t = window.setInterval(() => { if (!acting.current) void load(); }, 1500);
    return () => window.clearInterval(t);
  }, [running, load]);

  const act: Act = async (where, fn) => {
    if (acting.current) return false;
    acting.current = true; setBusy(true); setError(null);
    const mine = ++last.current;
    try { const x = await fn(); if (live.current && mine === last.current) { setS(x); setFailed(null); } return true; }
    catch (e) { if (live.current) { setError({ where, text: errorText(e) }); } return false; }
    finally { acting.current = false; if (live.current) setBusy(false); if (mine !== last.current || where === 'ready') void load(); }
  };
  /** Stop never waits for something else on this screen: it also works while a key is being checked. */
  const stop = async () => {
    const mine = ++last.current; setError((e) => (e?.where === 'ready' ? null : e));
    try { const x = await aiApi.stop(); if (live.current && mine === last.current) setS(x); }
    catch (e) { if (live.current) setError({ where: 'ready', text: errorText(e) }); }
  };
  /** A box that is closed takes its message with it. */
  const closing = (where: Where, set: (v: string | null) => void) => (v: string | null) => { set(v); if (v === null) setError((e) => (e?.where === where ? null : e)); };
  const errorAt = (w: Where) => (error?.where === w ? error.text : null);

  const typed = (key?.trim() ? 1 : 0) + (limit !== null && s && readLimit(limit) !== s.limit ? 1 : 0);
  const leaveDialog = useLeaveProtection({ unsent: typed, busy: false, what: 'What you typed is not saved yet. Leave and lose it?' });
  // the amount in the menu is read when the Shell gets another api: the same one again, wrapped anew whenever an amount changed
  const shellApi = useMemo(() => ({ ...api }), [api, s?.spent, s?.limit]); // eslint-disable-line react-hooks/exhaustive-deps

  const looked = s?.ready.find((r) => r.id === looking?.id) ?? s?.ready[0] ?? null;
  return (
    <Shell api={shellApi} title="AI settings" current="AI settings">
      <div className="body">
        <section className="pmain ai-main">
          <div className="eco-intro">The AI only looks at items that matching and your own rules could not settle. Everything it says is a suggestion with a "Why?". Studio works the same without it.</div>
          {failed ? <div role="alert" className="alert flat">{failed} <button type="button" className="link" onClick={() => void load()}>Try again</button></div> : null}
          {!s && !failed ? <div className="card empty" role="status">Reading the AI settings…</div> : null}
          {s && !s.canKeep ? <div role="alert" className="alert flat">This Studio was started without a folder for its AI settings, so nothing can be kept and the AI is off. Start it with "npm start".</div> : null}
          {s ? (
            <div className="ai-cols">
              <div className="ai-col">
                <KeyCard s={s} busy={busy} act={act} error={errorAt('key')} typed={key} setTyped={closing('key', setKey)} />
                <MonthCard s={s} busy={busy} act={act} error={errorAt('limit')} typed={limit} setTyped={closing('limit', setLimit)} />
                <JobsCard s={s} busy={busy} act={act} error={errorAt('jobs')} />
              </div>
              <div className="ai-col">
                <ReadyCard s={s} busy={busy} act={act} error={errorAt('ready')} stop={() => void stop()} see={(id) => { setLooking({ id, n: 0 }); setFlagged(false); }} />
                <DoneCard s={s} onShow={() => setFlagged(true)} />
              </div>
            </div>
          ) : null}
        </section>
        {flagged && s ? <Flagged key={JSON.stringify(s.answers)} onClose={() => setFlagged(false)} /> : <aside className="adv ai-adv" aria-label="Exactly what is sent">
          <div className="adv-title">Exactly what is sent</div>
          {looked ? <Sent key={`${looked.id} ${looked.seen}`} r={looked} n={looking?.id === looked.id ? looking.n : 0} go={(n) => setLooking({ id: looked.id, n })} /> : <div className="sub">When a run is ready, you see here exactly what it sends, before you start it.</div>}
          <div className="card"><div className="lab">Never sent</div><div className="what">Your key as text, folder names, server name or address, passwords, trader positions, or anything about you.</div></div>
          <div className="card"><div className="lab">What comes back</div><div className="what">A suggestion, how sure it is, and its sources. It waits on Sorting or Suggestions until you approve it.</div></div>
          <div className="card"><div className="lab">When the limit is reached</div><div className="what">Studio stops and tells you. Only you can raise the limit.</div></div>
        </aside>}
      </div>
      {leaveDialog}
    </Shell>
  );
}

const KEY_STATE = { works: ['ok', 'Works'], refused: ['bad', 'Refused by Anthropic'], unchecked: ['warn', 'Not checked yet'] } as const;
function KeyCard({ s, busy, act, error, typed, setTyped }: CardProps & { typed: string | null; setTyped: (v: string | null) => void }) {
  const [removing, setRemoving] = useState(false);
  const open = !s.key || typed !== null; const text = typed ?? '';
  const save = async () => { if (text.trim() && await act('key', () => aiApi.saveKey(text))) setTyped(null); };
  return (
    <div className="card" data-testid="ai-key">
      <div className="ai-head"><h2>Your Anthropic key</h2>{s.key ? <span className={`pill ${KEY_STATE[s.key.state][0]}`}>{KEY_STATE[s.key.state][1]}</span> : <span className="pill mute">No key, the AI is off</span>}</div>
      {open ? (
        <form className="ai-line" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          {/* no password box: for one, the browser offers to keep what is typed, and with that the key would leave this PC. ai.css shows dots */}
          <input type="text" className="ai-input mono ai-secret" aria-label="Anthropic key" placeholder="Paste your key here" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} value={text} disabled={busy || !s.canKeep} onChange={(e) => setTyped(e.target.value)} />
          <button type="submit" className="btn pri small" disabled={busy || !text.trim() || !s.canKeep}>{busy ? 'Checking…' : 'Save'}</button>
          {s.key ? <button type="button" className="btn small" disabled={busy} onClick={() => setTyped(null)}>Cancel</button> : null}
        </form>
      ) : (
        <div className="ai-line">
          <span className="ai-input mono ai-masked" aria-label={`The key that ends in ${s.key!.end}`}>sk-ant-••••••••••••••••{s.key!.end}</span>
          {s.key!.state !== 'works' ? <button type="button" className="btn small" disabled={busy} onClick={() => void act('key', aiApi.checkKey)}>Check</button> : null}
          <button type="button" className="btn small" disabled={busy} onClick={() => setTyped('')}>Change</button>
          <button type="button" className="btn small ai-remove" disabled={busy} onClick={() => setRemoving(true)}>Remove</button>
        </div>
      )}
      <Problem text={error} />
      <div className="ai-small">Kept on this PC only. It never appears in a log, an export, the Git history or anything sent to the AI. With no key, the AI is off.</div>
      {open ? <div className="ai-small">Saving a key checks it: Studio asks Anthropic for its list of models. That is free and uses no AI. <a className="link" href={KEYS_PAGE} {...outside}>Make a key on the Anthropic page</a></div> : null}
      {removing ? (
        <ModalDialog title="Remove your Anthropic key?" confirmLabel="Remove the key" onCancel={() => setRemoving(false)} onConfirm={() => { setRemoving(false); void act('key', aiApi.removeKey); }}>
          The AI is then off, and everything else works as before. Studio cannot show the key again: to use the AI later you paste it again, or make a new one. The key itself stays valid until you delete it on the Anthropic page.{s.running ? ' The run that is going on stops after the request it is waiting for.' : ''}
        </ModalDialog>
      ) : null}
    </div>
  );
}

function MonthCard({ s, busy, act, error, typed, setTyped }: CardProps & { typed: string | null; setTyped: (v: string | null) => void }) {
  const pence = typed === null ? null : readLimit(typed);
  const save = async () => { if (pence !== null && await act('limit', () => aiApi.setLimit(pence))) setTyped(null); };
  return (
    <div className="card" data-testid="ai-month">
      <div className="ai-head"><h2>This month: {pounds(s.spent)} of {pounds(s.limit)}</h2>{typed === null ? <button type="button" className="link" disabled={busy || !s.canKeep} onClick={() => setTyped((s.limit / 100).toFixed(2))}>Change the limit</button> : null}</div>
      {typed !== null ? (
        <form className="ai-line" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <label htmlFor="ai-limit">The most for one month: £</label>
          <input id="ai-limit" className="num" inputMode="decimal" autoComplete="off" value={typed} disabled={busy} aria-invalid={pence === null} onChange={(e) => setTyped(e.target.value)} />
          <button type="submit" className="btn pri small" disabled={busy || pence === null}>Save</button>
          <button type="button" className="btn small" disabled={busy} onClick={() => setTyped(null)}>Cancel</button>
          {pence === null ? <span className="ai-small warntext">An amount from £1 to £1,000.</span> : null}
        </form>
      ) : null}
      <Problem text={error} />
      <div className="ai-bar" role="img" aria-label={`${pounds(s.spent)} of ${pounds(s.limit)} spent`}><div style={{ width: `${Math.min(100, (s.spent / s.limit) * 100)}%` }} /></div>
      <div className="ai-line ai-apart"><span><b>{pounds(s.left)} left</b> until {s.month.until}</span><span className="ai-small">$1 is counted as £1, so Studio stops a little early</span></div>
      <div className="ai-small ai-ruled">Every run shows its cost first and waits for your click.</div>
      <div className="ai-small">A second safety net: put credit on the Anthropic account in small amounts, and leave automatic top-up off. <a className="link" href={BILLING_PAGE} {...outside}>Open the Anthropic page</a></div>
    </div>
  );
}

function JobsCard({ s, busy, act, error }: CardProps) {
  const [asking, setAsking] = useState<string | null>(null); const turn = (id: string, on: boolean) => { if (on && id === 'web') setAsking(id); else void act('jobs', () => aiApi.setJob(id, on)); };
  return (
    <div className="card" data-testid="ai-jobs">
      <h2>Which Claude does what</h2>
      <table className="ai-table" aria-label="Which Claude does what">
        <thead><tr><th>Job</th><th>Claude</th><th>Likely cost</th><th className="ai-right">Use it</th></tr></thead>
        <tbody>{s.jobs.map((j) => (
          <tr key={j.id}>
            <td><b>{j.title}</b><div className="ai-small">{j.about}</div></td><td>{j.claude}</td><td>{likelyText(j)}</td>
            <td className="ai-right"><button type="button" role="switch" aria-checked={j.on} aria-label={`Use it: ${j.title}`} className={`ai-switch${j.on ? ' on' : ''}`} disabled={busy || !s.canKeep} onClick={() => turn(j.id, !j.on)} /></td>
          </tr>))}
        </tbody>
      </table>
      <Problem text={error} />
      <div className="ai-small">Worked out with Anthropic's prices of {new Date(s.pricesOf).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}.</div>
      {asking ? (
        <ModalDialog title="Let Claude search the web?" confirmLabel="Switch it on" onCancel={() => setAsking(null)} onConfirm={() => { const id = asking; setAsking(null); void act('jobs', () => aiApi.setJob(id, true, true)); }}>
          Anthropic sets no limit to how much one search can bring in. Studio puts three times the usual amount aside for each. If one brings in still more, that one request can take you past your limit for this month. Studio then stops the run. Everything else keeps to your limit, and each run still waits for your click.
        </ModalDialog>
      ) : null}
    </div>
  );
}

function ReadyCard({ s, busy, act, error, see, stop }: CardProps & { see: (id: string) => void; stop: () => void }) {
  const r = s.running;
  return (
    <div className="card" data-testid="ai-ready">
      <h2>Ready to run</h2>
      {r ? (
        <div className="ai-run" role="status" data-testid="ai-running">
          <div className="ai-head"><div><b className="ai-title">{r.job}: {r.done} of {r.items} so far</b><div className="ai-small">{r.stopping ? 'Stopping. It waits for the answer to the last request, because that one is paid for.' : `${r.claude}. You can go on working, also on other screens.`}</div></div><b className="ai-cost">{pounds(r.cost)}</b></div>
          <div className="ai-acts"><button type="button" className="btn small" disabled={r.stopping} onClick={stop}>{r.stopping ? 'Stopping…' : 'Stop'}</button></div>
        </div>
      ) : null}
      <Problem text={error} />
      {s.missing ? <div role="alert" className="alert inline">A part of Studio could not say what it has for the AI, so this list may not be complete.</div> : null}
      {!s.ready.length && !r && !s.missing ? <div className="ai-small">Nothing is waiting for the AI. When there are items that matching and your rules could not settle, they show up here with what they would cost.</div> : null}
      {s.ready.map((x) => <ReadyRun key={x.id} r={x} s={s} busy={busy} act={act} see={() => see(x.id)} />)}
    </div>
  );
}

function ReadyRun({ r, s, busy, act, see }: { r: AiReady; s: AiState; busy: boolean; act: Act; see: () => void }) {
  const start = (part: { count: number; cost: number }) => void act('ready', () => aiApi.start(r, part));
  const later = (wait: boolean) => void act('ready', () => aiApi.wait(r.id, wait));
  const cannot = !s.key || s.key.state === 'refused' || !!s.running;
  const things = (n: number) => `${n} ${n === 1 ? r.unit.one : r.unit.many}`;
  if (r.waiting) return (
    <div className="ai-run ai-later" data-testid={`ai-run-${r.id}`}><span><b>{r.title}</b> <span className="ai-small">waits for {s.month.next}.</span></span><button type="button" className="link" disabled={busy} onClick={() => later(false)}>Bring it back</button></div>
  );
  const b = r.blocked; const short = b?.why === 'limit' || b?.why === 'room';
  return (
    <div className={`ai-run${b ? ' stop' : ''}`} data-testid={`ai-run-${r.id}`}>
      <div className="ai-head">
        <div>
          <b className="ai-title">{r.title}</b>
          {!b ? <div className="ai-small">{r.claude}. {!s.key ? 'Add your key first.' : s.key.state === 'refused' ? 'Anthropic refused your key: change it first.' : s.running ? 'One run at a time.' : `After it, about ${pounds(s.left - r.cost)} is left.`}</div>
            : <div className="ai-small warntext">Will not start: {b.why === 'limit' ? (s.left ? `it is ${amount(b.over)} more than the ${pounds(s.left)} you have left.` : `your ${pounds(s.limit)} for this month is spent.`)
              : b.why === 'room' ? `one request can cost more than is likely, so ${pounds(b.needed)} has to be left, and you have ${pounds(s.left)}.`
              : b.why === 'off' ? `"${b.what}" is switched off.` : `what would be sent holds ${b.what}, and that is never sent. Tell Claude.`}</div>}
        </div>
        <b className="ai-cost">{pounds(r.cost)}</b>
      </div>
      <div className="ai-acts">
        <button type="button" className="btn small" onClick={see}>See what is sent</button>
        {short ? <button type="button" className="btn small" disabled={busy} onClick={() => later(true)}>Wait for {s.month.next}</button> : null}
        {short && r.fits ? <button type="button" className="btn small" disabled={busy || cannot} onClick={() => start(r.fits!)}>Do {things(r.fits.count)}, {pounds(r.fits.cost)}</button> : null}
        {!b ? <button type="button" className="btn pri small" disabled={busy || cannot} onClick={() => start(r)}>Start</button> : null}
      </div>
    </div>
  );
}

function DoneCard({ s, onShow }: { s: AiState; onShow: () => void }) {
  const flags = flaggedText(s.answers);
  return (
    <div className="card" data-testid="ai-done">
      <h2>What it did this month</h2>
      {s.runs.length ? (
        <div className="ai-scroll">
          <table className="ai-table" aria-label="What it did this month">
            <thead><tr><th>When</th><th>Job</th><th>Items</th><th>Claude</th><th>Expected</th><th>Cost</th></tr></thead>
            <tbody>{s.runs.map((r) => (
              <tr key={r.id}><td className="ai-dim">{day(r.startedAt)}</td><td>{r.job}{r.message ? <div className="ai-small warntext">{r.message}</div> : null}</td><td>{itemsText(r)}</td><td className="ai-dim">{r.claude}</td><td>{pounds(r.expected)}</td><td><b>{pounds(r.cost)}</b></td></tr>))}
            </tbody>
          </table>
        </div>
      ) : <div className="ai-small">Nothing yet, so nothing was spent.</div>}
      {flags ? <div className="ai-line ai-flags"><span className="ai-small">{flags}</span><button type="button" className="link" onClick={onShow}>Show them</button></div> : null}
    </div>
  );
}

const STATE = { unsure: ['warn', 'Unsure'], refused: ['bad', 'Refused'], missing: ['mute', 'No answer'] } as const;
/** So many at first: a long list takes a while to draw. */
const FEW = 50;
function Flagged({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<AiAnswerRow[] | null>(null); const [error, setError] = useState<string | null>(null); const [again, setAgain] = useState(0); const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true; setError(null);
    aiApi.answers().then((r) => { if (live) setRows(r); }).catch((e) => { if (live) setError(errorText(e)); });
    return () => { live = false; };
  }, [again]);
  return (
    <aside className="adv ai-adv" aria-label="Unsure and refused answers">
      <div className="ai-head"><div className="adv-title">Unsure and refused answers</div><button type="button" className="link" onClick={onClose}>Close</button></div>
      <div className="sub">Everything that was flagged this month, also what you decided about since. Sorting says under "Why?" what it did with the unsure ones. Refused ones are not used anywhere.</div>
      {error ? <div role="alert" className="alert inline">{error} <button type="button" className="link" onClick={() => setAgain(again + 1)}>Try again</button></div> : null}
      {rows?.slice(0, all ? undefined : FEW).map((r) => (
        <div key={r.id} className="card" data-testid="ai-answer">
          <div className="ai-head"><b className="mono ai-name">{r.label}</b><span className={`pill ${STATE[r.state][0]}`}>{STATE[r.state][1]}</span></div>
          {r.but ? <div className="ai-small">{r.but}</div> : null}
          {r.state === 'unsure' ? <div className="ai-small">{[r.category, ...r.tiers].filter(Boolean).join(', ')}. {r.why}</div> : null}
          <div className="ai-small">{r.claude}, {day(r.at)}</div>
          <details className="ai-more"><summary>What was sent, and what came back</summary><div className="mono ai-code">{r.sent}{'\n\n'}{r.got ?? 'nothing about this one'}</div></details>
        </div>))}
      {rows && !all && rows.length > FEW ? <button type="button" className="btn small" onClick={() => setAll(true)}>Show all {rows.length}</button> : null}
    </aside>
  );
}

function Sent({ r, n, go }: { r: AiReady; n: number; go: (n: number) => void }) {
  const [x, setX] = useState<AiSent | null>(null); const [error, setError] = useState<string | null>(null); const [again, setAgain] = useState(0);
  useEffect(() => {
    let live = true; setError(null);
    aiApi.sent(r.id, n).then((v) => { if (live) setX(v); }).catch((e) => { if (live) { setX(null); setError(errorText(e)); } });
    return () => { live = false; };
  }, [r.id, n, again]);
  return (
    <>
      <div className="sub">For the run of {r.count} {r.count === 1 ? r.unit.one : r.unit.many}. {n === 0 ? 'This is the first one.' : `This is number ${n + 1}.`}</div>
      {error ? <div role="alert" className="alert inline">{error} <button type="button" className="link" onClick={() => setAgain(again + 1)}>Try again</button></div> : null}
      {x ? (
        <div className="card dark">
          <div className="mono ai-code" data-testid="ai-sent">{x.text}</div>
          <div className="ai-line">
            {x.n > 0 ? <button type="button" className="link" onClick={() => go(x.n - 1)}>Previous one</button> : null}
            {x.n + 1 < x.of ? <button type="button" className="link" onClick={() => go(x.n + 1)}>Next one</button> : null}
          </div>
          <details className="ai-more"><summary>What Claude is asked to do with them</summary><div className="mono ai-code" data-testid="ai-instructions">{x.instructions}</div></details>
        </div>
      ) : null}
    </>
  );
}
