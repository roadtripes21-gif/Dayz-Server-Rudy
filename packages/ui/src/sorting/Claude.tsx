// Sorting, "Why?": what Claude said about a family, what that rests on, and the question for a second opinion. Asking for one spends nothing: it goes to the runs on the AI settings.
import { useState } from 'react';
import { errorText } from '../shell/unsent';
import type { AiWhy, ClaudeAnswer, Family, SortingApi } from './api';
import { Mono, Name } from './parts';

export const AI_HREF = '#/ai';
const day = (iso: string): string => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
const outside = { target: '_blank', rel: 'noreferrer noopener' };

function Sources({ of }: { of: ClaudeAnswer['sources'] }) {
  if (!of.length) return <>It names no source.</>;
  return <>It rests on {of.map((s, k) => <span key={k}>{k ? (k === of.length - 1 ? ' and ' : ', ') : ''}{s.url ? <a className="link" href={s.url} {...outside}>{s.what}</a> : s.what === 'own knowledge' ? 'what Claude knows itself' : s.what}</span>)}.</>;
}

export function ClaudeSaid({ f, first, sorting }: { f: Family; first: AiWhy; sorting: SortingApi }) {
  const [ai, setAi] = useState(first); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  if (!ai.answers.length) return null;
  const a = ai.answers.find((x) => x.used) ?? null; const others = ai.answers.filter((x) => x !== a);
  const want = async (on: boolean) => { if (busy || !sorting.second) return; setBusy(true); setError(null); try { setAi(await sorting.second(f.id, on)); } catch (e) { setError(errorText(e)); } finally { setBusy(false); } };
  return (
    <div className="card dark" data-testid="claude-said">
      <div className="lab">What Claude said</div>
      {a ? <>
        <div className="what">{a.why}</div>
        <div className="srt-f" style={{ marginTop: 8 }}>{a.like ? <>Most like <Mono><Name of={a.like} /></Mono>. </> : null}<Sources of={a.sources} /></div>
        {a.sure === 'low' ? <div className="srt-f warntext" style={{ marginTop: 8 }}>Unsure, so look at it yourself.{a.but ? ` ${a.but}` : ''}</div> : null}
        <div className="srt-f" style={{ marginTop: 8 }}>{a.claude}, {day(a.at)}</div>
      </> : <div className="what">There is no answer Studio can use, so this is what Studio thinks itself.</div>}
      {others.map((x, k) => <div key={k} className="srt-f" style={{ marginTop: 8 }}>{x.claude}, {day(x.at)}: {x.but && x.state !== 'unsure' ? x.but : <>{[x.category, x.subcategory].filter(Boolean).join(' › ')}{x.tiers.length ? `, ${x.tiers.join(', ')}` : ''}</>}</div>)}
      <details className="srt-more"><summary>What was sent, and what came back</summary>{ai.answers.map((x, k) => <div key={k} className="mono srt-code">{x.sent}{'\n\n'}{x.got ?? 'nothing about this one'}</div>)}</details>
      {error ? <div className="alert inline" role="alert">{error}</div> : null}
      {ai.asked ? <div className="srt-f" style={{ marginTop: 10 }}>A second opinion waits on <a className="link" href={AI_HREF}>AI settings</a>, with its cost. <button type="button" className="link" disabled={busy} onClick={() => void want(false)}>Never mind</button></div>
        : ai.can && sorting.second ? <div className="srt-actions"><button type="button" className="btn quiet" disabled={busy} onClick={() => void want(true)}>Ask for a second opinion</button></div> : null}
    </div>
  );
}
