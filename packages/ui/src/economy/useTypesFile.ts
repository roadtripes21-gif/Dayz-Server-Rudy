// Economy: the types file on the screen, what it holds, and what is in Proposals for it already.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { StudioApi, Subcategories, TypesData, TypesFile as Listed } from '../api';
import { errorText as msg } from '../shell/unsent';
import { isVanillaFile } from './model';
import { catKey } from './percent';
import { partKey } from './units';
import type { InProposals } from './states';

const defaultFile = (files: { path: string }[]) => (files.find((f) => isVanillaFile(f.path)) ?? files[0])?.path ?? null;

export function useTypesFile(api: StudioApi) {
  const [files, setFiles] = useState<string[] | null>(null);
  /** Files that could not be read, so that they are not in the list: he is told which, and why (F-691). */
  const [left, setLeft] = useState<Listed[]>([]);
  const [file, setFile] = useState<string | null>(null);
  const [data, setData] = useState<TypesData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<InProposals['open']>({});
  const [openGroups, setOpenGroups] = useState<InProposals['openGroups']>({});
  /** The last question for the open proposals failed: what is locked or marked here may be out of date. */
  const [openUnknown, setOpenUnknown] = useState(false);
  /** "Check again" is reading: what would be sent may be about to change, so Send waits for it. */
  const [looking, setLooking] = useState(false);
  const lookSeq = useRef(0);
  /** The newest question whose numbers are on the screen: an answer to an older one, which can come in later, is from before them. */
  const readSeq = useRef(0);
  const fileRef = useRef<string | null>(null);
  fileRef.current = file;

  useEffect(() => {
    let live = true;
    api.listTypesFiles().then((l) => {
      if (!live) return;
      const ok = l.filter((f) => f.ok !== false);
      setFiles(ok.map((f) => f.path)); setLeft(l.filter((f) => f.ok === false));
      setFile(defaultFile(ok));
    }).catch((e) => live && setError(msg(e)));
    return () => { live = false; };
  }, [api]);

  /** Only the answer to the latest question counts: one for the file that was open before must not touch what is typed for this one (Codex X-3 of 23 Dec). */
  const openSeq = useRef(0);
  const loadOpen = useCallback(async (path: string) => {
    const mine = ++openSeq.current;
    try {
      const all = await api.listProposals();
      if (mine !== openSeq.current) return;
      const map: Record<string, string[]> = {}; const groups: InProposals['openGroups'] = {};
      for (const p of all) {
        if (!['pending', 'approved', 'stale', 'unconfirmed'].includes(p.status)) continue;
        const { file, category, group, percent, name } = p.request as { file?: unknown; category?: string | null; group?: string | null; percent?: unknown; name?: unknown };
        if (p.kind === 'types') { if (file === path) (map[String(name)] ??= []).push(p.id); continue; }
        if (p.kind === 'types-percent') { if (file !== path) continue; (groups[group === undefined || !category ? catKey(category ?? null) : partKey(category, group)] ??= []).push({ id: p.id, percent: Number(percent) }); }
        // any other proposal that changes a nominal or a min here too, such as a merge of subcategories
        for (const item of new Set(p.preview.fields.filter((f) => f.path === path && (f.field === 'nominal' || f.field === 'min')).map((f) => f.item))) (map[item] ??= []).push(p.id);
      }
      setOpen(map); setOpenGroups(groups); setOpenUnknown(false);
    } catch { if (mine === openSeq.current) setOpenUnknown(true); } // what was known stays, and the screen says so: without the list he could send the same thing twice
  }, [api]);

  /** Another file: everything of the one before goes (a message in `error` stays), and this one is read. Gives back what stops an answer that comes too late. */
  const read = useCallback((path: string) => {
    let live = true; const mine = ++lookSeq.current;
    setLooking(false);
    setData(null); setOpen({}); setOpenGroups({}); setOpenUnknown(false);
    api.getTypes(path).then((d) => { if (live && mine > readSeq.current) setData(d); }).catch((e) => live && setError(msg(e)));
    void loadOpen(path);
    return () => { live = false; };
  }, [api, loadOpen]);

  /**
   * He may have rejected or approved a proposal in another window, and nothing else looks again while the screen is open. The numbers are read again too: a proposal that is gone may
   * have been approved, and then they are other numbers (fresh review, R-4). What he typed stays.
   */
  async function lookAgain(path: string, followNumbers: (d: TypesData) => void) {
    const mine = ++lookSeq.current; const latest = () => fileRef.current === path && mine === lookSeq.current; // only the last press counts
    setLooking(true);
    try {
      await loadOpen(path); // first: a proposal that is not in this list any more is in the numbers that are read after it
      const d = await api.getTypes(path);
      if (latest()) { readSeq.current = mine; setData(d); followNumbers(d); }
    } catch { if (latest()) setOpenUnknown(true); }
    finally { if (latest()) setLooking(false); }
  }

  return { files, left, file, fileRef, setFile, data, error, setError, open, openGroups, openUnknown, looking, loadOpen, read, lookAgain };
}
export type TypesFile = ReturnType<typeof useTypesFile>;

/** The subcategories of the items of the file, read when something on the screen needs them: `need`. Read again with the file, because they can have changed too. */
export function useSubcategories(api: StudioApi, data: TypesData | null, need: boolean) {
  const [got, setGot] = useState<{ path: string; subs?: Subcategories; message?: string } | null>(null); const [turn, setTurn] = useState(0);
  const path = data?.ok ? data.path : null; const ask = need && !!api.getSubcategories;
  useEffect(() => {
    if (!ask || path === null) return;
    let live = true;
    api.getSubcategories!(path).then((subs) => live && setGot({ path, subs }), (e) => live && setGot({ path, message: msg(e) }));
    return () => { live = false; };
  }, [api, ask, data, path, turn]);
  const mine = got?.path === path ? got : null; // never those of the file that was open before
  return { subs: mine?.subs ?? null, message: mine?.message ?? null, again: () => { setGot(null); setTurn((t) => t + 1); } };
}
