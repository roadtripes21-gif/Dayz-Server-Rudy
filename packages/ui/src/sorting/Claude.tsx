// Sorting, "Why?": what Claude said about a family, what that rests on, and the question for a second opinion. Asking for one spends nothing: it goes to the runs on the AI settings.
import { useState } from 'react';
import { OWN_UNREAD } from '../shell/notKnown';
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

const saysOf = (a: ClaudeAnswer) => [[a.category, a.subcategory].filter(Boolean).join(' › '), a.tiers.join(', ')].filter(Boolean).join(', ');

export function ClaudeSaid({ f, first, sorting, unsure, onLoad }: { f: Family; first: AiWhy; sorting: SortingApi; /** The map's own loot file could not be read, so nobody can tell whether what Claude said still counts. */ unsure: boolean; /** Reads the table again. */ onLoad: () => Promise<void> }) {
  const [ai, setAi] = useState(first); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  if (ai.unread) return <div className="card dark" data-testid="claude-said"><div className="lab">What Claude said</div><div className="what">The file with Claude's answers could not be read just now, so Studio does not know what Claude said about this, or whether it was asked.</div></div>;
  if (!ai.answers.length) return null;
  const a = ai.answers.find((x) => x.used) ?? null; const others = ai.answers.filter((x) => x !== a);
  const act = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); setError(null); try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); } };
  const want = (on: boolean) => act(async () => { if (sorting.second) setAi(await sorting.second(f.id, on)); });
  const none = ai.over === 'approved' ? (f.approved === 'all' ? 'You approved this family. This is what Claude said about it before.' : 'You approved a part of this family. This is what Claude said about it before.') : ai.over === 'sure' ? 'This is no question for Claude any more, so what it said is not used.'
    : ai.answers.every((x) => x.old) ? unsure ? `${OWN_UNREAD}, so Studio cannot tell whether what Claude said still counts.` : "The mod's file or the map has changed since, so what Claude said does not count any more." : 'There is no answer Studio can use, so this is what Studio thinks itself.';
  return (
    <div className="card dark" data-testid="claude-said">
      <div className="lab">What Claude said</div>
      {a ? <>
        <div className="what"><b>{saysOf(a)}</b></div>
        <div className="what" style={{ marginTop: 6 }}>{a.why}</div>
        <div className="srt-f" style={{ marginTop: 8 }}>{a.like ? <>Most like <Mono><Name of={a.like} /></Mono>. </> : null}<Sources of={a.sources} /></div>
        {a.sure === 'low' ? <div className="srt-f warntext" style={{ marginTop: 8 }}>Unsure, so look at it yourself.{a.but ? ` ${a.but}` : ''}</div> : null}
        {ai.left ? <div className="srt-f" style={{ marginTop: 8 }}>{ai.left}</div> : null}
        <div className="srt-f" style={{ marginTop: 8 }}>{a.claude}, {day(a.at)}</div>
      </> : <div className="what">{none}</div>}
      {ai.over === null && ai.row !== (f.ai?.id ?? null) ? <div className="srt-f warntext" style={{ marginTop: 8 }}>The table was read before this answer changed. <button type="button" className="link" disabled={busy} onClick={() => void act(onLoad)}>Read it again</button></div> : null}
      {others.map((x) => <div key={x.id} className="srt-f" style={{ marginTop: 8 }}>{x.claude}, {day(x.at)}: {x.but && x.state !== 'unsure' ? x.but : <>{saysOf(x)}. {x.why}</>}</div>)}
      <details className="srt-more"><summary>What was sent, and what came back</summary>{ai.answers.map((x) => <div key={x.id} className="mono srt-code">{x.sent}{'\n\n'}{x.got ?? 'nothing about this one'}</div>)}</details>
      {error ? <div className="alert inline" role="alert">{error}</div> : null}
      {ai.asked ? <div className="srt-f" style={{ marginTop: 10 }}>A second opinion waits on <a className="link" href={AI_HREF}>AI settings</a>, with its cost. <button type="button" className="link" disabled={busy} onClick={() => void want(false)}>Never mind</button></div>
        : ai.can && sorting.second ? <div className="srt-actions"><button type="button" className="btn quiet" disabled={busy} onClick={() => void want(true)}>Ask for a second opinion</button></div> : null}
    </div>
  );
}
