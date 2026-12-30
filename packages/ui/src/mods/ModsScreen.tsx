import { ASK, HELPER, SAFE } from '@studio/core/src/words';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ModHealth, ModsHealth, StudioApi } from '../api';
import { Shell } from '../shell/Shell';
import { errorText } from '../shell/unsent';
import { CHECKED_ON, KNOWN_ISSUES } from './known-issues';
import { healthText, holdsText, inOrder, STATE } from './model';

const TILES: [ModHealth['state'] | 'found', string][] = [['found', 'Mod folders'], ['broken', 'With a broken file'], ['no-files', 'With no files'], ['look', 'Worth a look']];

/** V1 (S-02 as the mod health view, D-025): broken files, mods with no files, known 1.30 problems. Read only: nothing here changes a file. */
export function ModsScreen({ api }: { api: StudioApi }) {
  const [health, setHealth] = useState<ModsHealth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const live = useRef(true);
  const check = useCallback(async () => {
    setBusy(true); setError(null);
    try { const h = await api.getModsHealth(); if (live.current) setHealth(h); } catch (e) { if (live.current) { setError(errorText(e)); setHealth(null); } } finally { if (live.current) setBusy(false); }
  }, [api]);
  useEffect(() => { live.current = true; void check(); return () => { live.current = false; }; }, [check]);

  const count = (k: (typeof TILES)[number][0]) => (k === 'found' ? health!.mods.length : health!.mods.filter((m) => m.state === k).length);
  return (
    <Shell api={api} title="Mods" current="mods">
      <div className="body">
        <section className="pmain mods">
          <div className="exp-head">
            <div className="eco-intro">Checks the settings and item files of each mod in your working copy. It does not look inside the mods themselves, and nothing here changes a file.</div>
            <button type="button" className="btn small" disabled={busy} onClick={() => void check()}>{busy ? 'Checking…' : 'Check again'}</button>
          </div>
          {error ? <div role="alert" className="alert flat">{error}</div> : null}
          {!health && !error ? <div className="card empty" role="status">Checking the mod folders…</div> : null}
          {health && !health.mods.length ? (
            <div className="card empty" data-testid="no-mods">{health.folder === 'missing' ? 'There is no mods folder in your working copy.' : 'The mods folder is empty.'} If you never put any mods there, ask {HELPER}, to put each mod's settings folder into server-copy\mods and save it in Git. If there were some before: {SAFE}</div>
          ) : null}
          {health?.mods.length ? (
            <>
              <div className="tiles mods-tiles">{TILES.map(([k, label]) => <div key={k} className="card tile" data-testid={`tile-${k}`}><span className="lab">{label}</span><span className="tile-n">{count(k)}</span></div>)}</div>
              <div className="card grow mods-list">
                <table aria-label="Mods">
                  <thead><tr><th>Mod</th><th>Health</th><th>What it holds</th></tr></thead>
                  <tbody>{inOrder(health.mods).map((m) => <Row key={m.name} m={m} name={m.name} testid={`mod-${m.name}`} of={`of ${m.name}`} />)}</tbody>
                </table>
              </div>
            </>
          ) : null}
          {health?.rest.problems.length ? (
            <div className="card mods-rest"><table aria-label="Outside the mod folders"><tbody><Row m={health.rest} name="Outside the mod folders" testid="rest" of="outside the mod folders" /></tbody></table></div>
          ) : null}
        </section>
        <aside className="adv mods-known" aria-label="Known problems with DayZ 1.30">
          <h2 className="h2">Known problems with DayZ 1.30</h2>
          <div className="sub">Studio does not check for these. Most are in the mods' own scripts or on the server. Read them if something goes wrong. List last checked {CHECKED_ON}.</div>
          {KNOWN_ISSUES.map((k) => (
            <div key={k.id} className="card tight" data-testid={`known-${k.id}`}>
              <b>{k.title}</b>
              <div>{k.effect}</div>
              <div><b>What to do:</b> {k.todo}</div>
              <div className="sub">{k.status} {k.sources.map((x, i) => <span key={x.url}>{i ? ', ' : ''}<a className="link" href={x.url} target="_blank" rel="noreferrer noopener">{x.name}</a></span>)}</div>
            </div>
          ))}
        </aside>
      </div>
    </Shell>
  );
}

function Row({ m, name, testid, of }: { m: ModHealth; name: string; testid: string; of: string }) {
  const [open, setOpen] = useState(false);
  return (
    <tr data-testid={testid}>
      <td className="mods-name">{name}</td>
      <td>
        <div className="mods-health"><span className={`pill ${STATE[m.state].tone}`}>{STATE[m.state].label}</span><span>{healthText(m)}</span>
          {m.problems.length ? <button type="button" className="link" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} the files ${of}`} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'}</button> : null}</div>
        {open ? (
          <>
            <ul className="exp-items">{m.problems.map((p) => <li key={p.path}><span className="mono">{p.path}</span>{p.line ? `, line ${p.line.toLocaleString('en-GB')}` : ''}: {p.detail}</li>)}</ul>
            {m.state === 'look' ? <div className="sub mods-help">The server may still read these without trouble. Studio leaves them alone.</div> : null}
            {m.state === 'broken' ? <div className="sub mods-help">A file that is not valid may not load. Do not put a fresh copy of the mod over it: that would take away what you changed in it. {ASK} Some mods ship part-files that are only there to be copied from: those can stay as they are.</div> : null}
          </>
        ) : null}
      </td>
      <td className="sub">{holdsText(m.holds)}</td>
    </tr>
  );
}
