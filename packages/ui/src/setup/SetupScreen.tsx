// Block 4 D1 (owner-approved mock-up 9, 21 Dec 2026): the one-time first-start page. Studio makes its data folder and starts its history; the owner copies the
// server files in by hand; "I've copied them" makes Studio list what it found and save it as the starting point. Studio never reads the live server.
import { useEffect, useRef, useState } from 'react';
import type { FoundFiles, SetupApi, SetupState, StudioApi } from '../api';
import { Shell } from '../shell/Shell';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const s = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** The folder as the owner types it on Windows: backslashes. */
const join = (base: string, ...parts: string[]) => [base.replace(/[\\/]+$/, ''), ...parts].join(base.includes('/') && !base.includes('\\') ? '/' : '\\');

export function SetupScreen({ setup, api, onReady }: { setup: SetupApi; api: StudioApi; onReady: () => void }) {
  const [state, setState] = useState<SetupState | null>(null);
  const [path, setPath] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<FoundFiles | null>(null);
  const [saved, setSaved] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setup.getSetup().then((st) => {
      setState(st); setPath(st.state === 'needs-folder' ? st.suggested : st.dataFolder);
      if (st.state === 'ready') setSaved(true); // set up in the moment before this page asked: Studio is taking over (Codex X-12)
    }, (e) => setError(errText(e)));
  }, [setup]);
  useEffect(() => { if (editing) box.current?.focus(); }, [editing]);
  // once saved, the main service takes over on the same port: wait for it, then open Studio
  useEffect(() => {
    if (!saved) return;
    let live = true;
    const t = window.setInterval(() => { void setup.mainIsUp().then((up) => { if (up && live) { window.clearInterval(t); onReady(); } }); }, 500);
    return () => { live = false; window.clearInterval(t); };
  }, [saved, setup, onReady]);

  // After an error, look once more, so the page shows what the folder is now: already set up (open Studio), to be made again, or made.
  async function lookAgain(message: string) {
    // while Studio hands over to the main app nothing answers for a moment: keep asking, the buttons stay off meanwhile
    let answer: SetupState | null = null;
    for (let i = 0; i < 40 && !answer; i++) {
      try { answer = await setup.getSetup(); } catch { await new Promise((r) => window.setTimeout(r, 500)); }
    }
    setError(message);
    if (answer) {
      const st = answer;
      if (st.state === 'ready') { setState(st); setError(null); setFound(null); setSaved(true); }
      // the folder on the page is kept: when Studio cannot read its own setting, the answer names the default folder instead
      else if (st.state === 'needs-folder') { if (state?.state === 'needs-files') { setState(st); if (st.problem) setError(null); } }
      else { setState(st); setPath(st.dataFolder); }
    }
  }
  async function make() {
    if (busy) return;
    setBusy(true); setError(null);
    try { const st = await setup.makeFolder(path); setState(st); setEditing(false); if (st.state !== 'needs-folder') setPath(st.dataFolder); if (st.state === 'ready') setSaved(true); }
    catch (e) { await lookAgain(errText(e)); }
    finally { setBusy(false); }
  }
  async function finish() {
    if (busy) return;
    setBusy(true); setError(null);
    try { const r = await setup.finish(); setFound(r.found); if (r.saved) setSaved(true); }
    catch (e) { await lookAgain(errText(e)); }
    finally { setBusy(false); }
  }

  const made = state?.state === 'needs-files' || state?.state === 'ready';
  const folder = made ? (state as { dataFolder: string }).dataFolder : path;
  return (
    <Shell api={api} title="Set up your Studio data folder" current="setup">
      <div className="body setup-body">
        {!state ? (error ? <div role="alert" className="alert flat">{error}</div> : <div className="card empty">Reading the setup…</div>) : (
        <div className="card setup-card" data-testid="setup">
          <div className="lab">First start only</div>
          <h2 className="setup-q">Where should Studio keep its working copy and history?</h2>
          <p>Studio edits copies of your server's config files in this folder, and keeps every approved change in Git there so you can roll back. It never touches your live server: you copy changed files across yourself.</p>
          {state?.state === 'needs-folder' && state.problem ? <div role="note" className="note warn">{state.problem}</div> : null}
          <label className="setup-field">
            <span className="lab">Data folder</span>
            <input ref={box} className="mono" aria-label="Data folder" value={path} readOnly={!editing || made} onChange={(e) => setPath(e.target.value)} spellCheck={false} />
          </label>
          {made ? <p data-testid="setup-made">Studio made <span className="mono">{folder}</span> and started its history there. Git is set never to change line endings in your server files.</p>
            : <p>Studio will make this folder, start its history, and set Git so Windows never changes line endings in your server files.</p>}
          <p className="setup-then"><b>{!made && (error || (state?.state === 'needs-folder' && state.problem)) ? 'Only for a new folder, and never in one that you worked in before: then copy your server files in, by hand:' : 'Then copy your server files in, by hand:'}</b></p>
          <ol className="setup-steps">
            <li>Your mission folder (for example <span className="mono">mpmissions\empty.deerisle</span>) into <span className="mono">{join(folder, 'server-copy', 'mpmissions')}\</span></li>
            <li>Each mod's config folders you want Studio to manage (for example <span className="mono">DayZ-Expansion-Bundle</span> with Market, traders, traderzones and settings) into <span className="mono">{join(folder, 'server-copy', 'mods')}\</span></li>
            <li>Press <b>I've copied them</b>: Studio checks what it found, lists it, and saves it as the starting point in History.</li>
          </ol>
          {error ? <div role="alert" className="alert flat">{error}</div> : null}
          {found ? <Found found={found} saved={saved} /> : null}
          {saved ? <div role="status" className="note" data-testid="setup-ready">Saved as the starting point. Opening Studio…</div> : (
            <div className="setup-acts">
              {made ? null : <button type="button" className="chp" disabled={busy} onClick={() => setEditing(true)}>Use another folder</button>}
              <button type="button" className={`btn${made ? '' : ' pri'}`} disabled={busy || made} onClick={() => void make()}>Make the folder</button>
              <button type="button" className={`btn${made ? ' pri' : ''}`} disabled={busy || !made} onClick={() => void finish()}>I've copied them</button>
            </div>
          )}
        </div>
        )}
      </div>
    </Shell>
  );
}

function Found({ found, saved }: { found: FoundFiles; saved: boolean }) {
  return (
    <div className="setup-found" data-testid="setup-found">
      <div className="lab">What Studio found in server-copy</div>
      <ul>
        {found.missions.map((m) => <li key={`m-${m.name}`}>Mission <span className="mono">{m.name}</span>: {s(m.files, 'file')}{m.hasTypes ? ', with db\\types.xml' : ''}</li>)}
        {found.mods.map((m) => <li key={`d-${m.name}`}>Mod <span className="mono">{m.name}</span>: {s(m.files, 'file')}</li>)}
        <li>{s(found.files, 'file')} in all{found.skipped ? `; ${s(found.skipped, 'mod binary or runtime file', 'mod binaries or runtime files')} left out (they are never part of the working copy)` : ''}.</li>
      </ul>
      {found.problems.map((p) => <div key={p} role="note" className="note warn">{p}{saved ? '' : ' Nothing was saved yet; copy the files in, then press I\'ve copied them again.'}</div>)}
      {found.warnings.map((w) => <div key={w} className="itemnote warntext">{w}</div>)}
    </div>
  );
}
