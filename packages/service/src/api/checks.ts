// X1: looks over the working copy before the owner copies files to the server. Read only, and only the files themselves are asked (D-016).
// 'fix' = these files should not be copied as they are; 'look' = worth knowing, never a stop.
import { posix } from 'node:path';
import { checkTypesNames, parseJson, parseTrader, parseTradersMap, tokenizeXml, type Issue, type TypesDoc } from '@studio/core';
import { Workspace, classify } from './workspace';

export type CheckId = 'outside' | 'changed-readable' | 'min-above-nominal' | 'names' | 'limits-untouched' | 'duplicates' | 'market-no-types' | 'other-unreadable';
export interface CheckItem { path: string; detail: string }
export interface Check { id: CheckId; level: 'ok' | 'look' | 'fix'; items: CheckItem[] }
export interface WorkingCopyChange { path: string; change: 'replace' | 'new' | 'delete' }

export async function checkWorkingCopy(o: { repoRoot: string; workDir: string; files: WorkingCopyChange[]; outside: string[] }): Promise<Check[]> {
  const ws = new Workspace(o.repoRoot, o.workDir);
  const toCopy = new Set(o.files.filter((f) => f.change !== 'delete').map((f) => f.path));
  const listed = await ws.list();

  const broken: CheckItem[] = []; // a file to copy that cannot be read
  const notes: CheckItem[] = []; // cannot be read or edited by Studio, but no reason to stop
  const types: { path: string; doc: TypesDoc }[] = [];
  for (const path of listed) {
    const r = await readable(ws, path);
    if (r.types) types.push({ path, doc: r.types });
    if (r.ok) {
      // Studio reads and edits it, but other programs may not: said, never a stop (block 6 review R-1)
      const f = await strictFaults(ws, path);
      if (f.length) notes.push({ path, detail: f[0]!.message });
      continue;
    }
    // mixed line endings only stop Studio from editing; the readers go on past them, so any real fault is an issue of its own
    const onlyLineEndings = r.issues.length > 0 && r.issues.every((i) => i.code === 'mixed-eol');
    (toCopy.has(path) && !onlyLineEndings ? broken : notes).push({ path, detail: r.issues.map((i) => i.message).join(' ') || 'Studio cannot read this file.' });
  }
  const there = new Set(listed);
  const missing = [...toCopy].filter((p) => !there.has(p)).map((path) => ({ path, detail: 'The file is not in the working copy.' }));

  const copyTypes = types.filter((t) => t.doc.ok && toCopy.has(t.path));
  // "could not check" is never "OK" (review R-4)
  const notRead = (what: string, only?: Set<string>): CheckItem[] => types.filter((t) => !t.doc.ok && (!only || only.has(t.path))).map(({ path }) => ({ path, detail: `Studio cannot read this file safely, so ${what} not checked.` }));
  const minAbove = copyTypes.flatMap(({ path, doc }) => doc.entries.filter((e) => e.nominal && e.min && e.min.value > e.nominal.value)
    .map((e) => ({ path, detail: `${e.name}: min ${e.min!.value}, nominal ${e.nominal!.value}` })));
  const names: CheckItem[] = [];
  for (const { path, doc } of copyTypes) {
    const lim = await ws.limitsFor(path);
    if (!lim) names.push({ path, detail: 'No cfglimitsdefinition.xml was found, so category, usage and tier names are not checked.' });
    else if (!lim.doc.ok) names.push({ path, detail: `${lim.path} cannot be read, so category, usage and tier names are not checked.` });
    else names.push(...checkTypesNames(doc, lim.doc).map((w) => ({ path, detail: w.message })));
  }

  const duplicates = types.flatMap(({ path, doc }) => [...new Set(doc.entries.filter((e) => e.locked === 'duplicate-name').map((e) => e.name))].map((detail) => ({ path, detail })));
  const limitsFiles = o.files.filter((f) => /^cfglimitsdefinition(user)?\.xml$/i.test(posix.basename(f.path)))
    .map((f) => ({ path: f.path, detail: f.change === 'delete' ? 'This file was deleted.' : 'This file was changed. Studio never changes it.' }));

  return [
    check('outside', 'fix', o.outside.map((path) => ({ path, detail: 'Changed outside Studio and not saved in History.' }))),
    check('changed-readable', 'fix', [...missing, ...broken]),
    check('min-above-nominal', 'look', [...minAbove, ...notRead('its nominal and min numbers are', toCopy)]),
    check('names', 'look', [...names, ...notRead('its category, usage and tier names are', toCopy)]),
    check('limits-untouched', 'look', limitsFiles),
    check('duplicates', 'look', [...duplicates, ...notRead('names listed twice are')]),
    check('market-no-types', 'look', await marketWithoutTypes(ws, types)),
    check('other-unreadable', 'look', notes),
  ];
}

const check = (id: CheckId, bad: 'look' | 'fix', items: CheckItem[]): Check => ({ id, level: items.length ? bad : 'ok', items });

/** Is this a kind of file `readable` judges at all? */
export const isChecked = (path: string): boolean => classify(path) !== 'other' || /\.(xml|json)$/i.test(path);

/** Files of a kind Studio knows go through that kind's own reader; other XML and JSON must at least be well formed; anything else is not judged. */
export async function readable(ws: Workspace, path: string): Promise<{ ok: boolean; issues: Issue[]; types?: TypesDoc }> {
  const kind = classify(path);
  if (kind === 'types') { const { doc } = await ws.types(path); return { ok: doc.ok, issues: doc.issues, types: doc }; }
  if (kind === 'trader') return parseTrader(await ws.read(path));
  if (kind !== 'other') return ws.parse(kind, await ws.read(path));
  if (/\.xml$/i.test(path)) return tokenizeXml(await ws.read(path));
  if (/\.json$/i.test(path)) return parseJson(await ws.read(path));
  return { ok: true, issues: [] };
}

/**
 * Faults that Studio's own readers let pass, because editing around them is safe, but that a strict XML reader refuses; also trader lines Studio does not use.
 * Without this a file with a bare & would be called OK (block 6 review R-1). In the order they stand in the file.
 */
export async function strictFaults(ws: Workspace, path: string): Promise<Issue[]> {
  const out: Issue[] = [];
  if (classify(path) === 'traders-map') {
    const doc = parseTradersMap(await ws.read(path));
    for (const e of doc.entries) if (e.locked) out.push({ code: 'unsupported-schema', message: `Line ${e.index + 1} is not laid out like a trader line, so Studio does not use it.`, offset: e.positionSpans[0].start });
    return out;
  }
  if (!/\.xml$/i.test(path)) return out;
  const buf = await ws.read(path);
  const { tokens } = tokenizeXml(buf);
  const dec = new TextDecoder('utf-8');
  const fault = (message: string, offset: number) => out.push({ code: 'syntax', message, offset });
  const ampersands = (start: number, end: number) => {
    for (let i = start; i < end; i++) {
      if (buf[i] !== 0x26) continue;
      let e = i + 1; while (e < end && e - i < 64 && buf[e] !== 0x3b) e++;
      if (buf[e] !== 0x3b || !/^&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+)$/.test(dec.decode(buf.subarray(i, e)))) fault('An & on its own is not correct XML. It should be written as &amp;.', i);
    }
  };
  for (const t of tokens) {
    if (t.kind === 'text') ampersands(t.start, t.end);
    else if (t.kind === 'decl' && t.start !== (tokens[0]!.kind === 'bom' ? 3 : 0)) fault('Something comes before the <?xml line. It must be the very first thing in the file.', t.start);
    else if (t.kind === 'comment' && dec.decode(buf.subarray(t.start + 4, t.end - 3)).replace(/-$/, '--').includes('--')) fault('A comment has two dashes (--) inside it, which is not correct XML.', t.start);
    else if (t.kind === 'start') {
      const seen = new Set<string>();
      for (const a of t.attrs ?? []) {
        if (seen.has(a.name)) fault(`"${a.name}" is given twice in the same tag, which is not correct XML.`, a.nameStart);
        seen.add(a.name); ampersands(a.valueStart, a.valueEnd);
      }
    }
  }
  return out;
}

/** A Market item in no types file never spawns. With a types file Studio cannot read, that is not known, so no item is named. */
async function marketWithoutTypes(ws: Workspace, types: { path: string; doc: TypesDoc }[]): Promise<CheckItem[]> {
  const unread = types.filter((t) => !t.doc.ok);
  if (unread.length) return unread.map(({ path }) => ({ path, detail: 'This types file cannot be read, so Market items are not checked against it.' }));
  const known = new Set(types.flatMap((t) => t.doc.entries.map((e) => e.name.toLowerCase())));
  const { paths, docs } = await ws.marketDocs();
  return docs.flatMap((d, i) => (d.ok ? d.items.filter((it) => !known.has(it.className.toLowerCase())).map((it) => ({ path: paths[i]!, detail: it.className })) : [{ path: paths[i]!, detail: 'Studio cannot read this Market file, so its items are not checked.' }]));
}
