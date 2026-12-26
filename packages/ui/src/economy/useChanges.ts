// Economy: everything typed and not sent yet, what it does to each category, and what the boxes and buttons of both views do.
import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import type { StudioApi, Subcategories, TypesData } from '../api';
import { errorText as msg } from '../shell/unsent';
import { editState, type Edit } from './ItemRow';
import { buildRows, parseWhole, type EcoRow } from './model';
import { buildCategories, catKey, type Category, type Release } from './percent';
import { categoryStates, unsentOf, wholeOf, type CategoryState, type PlanMemo } from './states';
import { partsOf, typePercent, unitsOf } from './units';
import type { TypesFile } from './useTypesFile';

/** Its subcategories have different percentages, and one may be typed for all of them. */
export const mayDraft = (s: CategoryState): boolean => !!s.mixed && !s.unread && !s.proposals;

/** `busyRef`: a send is running, so nothing can be typed. `subs`: the subcategories, once they are read. */
export function useChanges(api: StudioApi, { file, fileRef, data, open, openGroups, setError }: TypesFile, rows: EcoRow[], busyRef: RefObject<boolean>, subs: Subcategories | null) {
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  // E1: the percentages typed or dragged since the file was read (every other box shows the remembered one)
  const [percents, setPercents] = useState<Record<string, string>>({});
  /** Items put back to stock, and stock amounts typed, that go with the next percentage proposal. */
  const [released, setReleased] = useState<Record<string, Release>>({});
  /** What is being typed over "Mixed", for a category whose subcategories have different percentages. It counts once the owner has said that it is for all of them. */
  const [draft, setDraft] = useState<{ key: string; text: string } | null>(null);
  // F-158: every edit of an item's nominal box takes a new number; a price-preview answer counts only while its number is still the item's latest.
  const seqs = useRef<Record<string, number>>({});
  const seqNext = useRef(0);

  const byName = useMemo(() => new Map(rows.map((r) => [r.name, r])), [rows]);
  const byNameRef = useRef(byName); byNameRef.current = byName;
  const editsRef = useRef(edits); editsRef.current = edits;
  // Only rows that have an edit are looked at (not all 2,000+ rows on every keystroke).
  const dirty = useMemo(() => Object.keys(edits).map((n) => byName.get(n)).filter((r): r is EcoRow => !!r && r.editable && !!editState(r, edits[r.name])).sort((a, b) => a.id - b.id), [edits, byName]);

  // E1: what each percentage does to its items' stock amounts. Items the owner set himself, and items already in an open proposal, are left out of it.
  const categories = useMemo(() => buildCategories(rows), [rows]);
  const parts = useMemo(() => new Map(categories.map((c) => [c.key, partsOf(c, subs)] as const)), [categories, subs]);
  const units = useMemo(() => unitsOf(categories, parts, percents, openGroups, data), [categories, parts, percents, openGroups, data]);
  const planMemo = useRef<PlanMemo>(new Map());
  const states = useMemo(() => categoryStates(units.units, { edits, percents, released }, { open, openGroups: units.openGroups }, units.was, planMemo.current), [units, edits, open, percents, released]);
  const stateByRow = useMemo(() => new Map(states.flatMap((s) => s.cat.rows.map((r) => [r.id, s] as const))), [states]);
  /** What an item shares its percentage with. */
  const stateOf = useCallback((r: EcoRow): CategoryState => stateByRow.get(r.id)!, [stateByRow]);
  /** One for each category, also where its subcategories have percentages of their own. */
  const wholes = useMemo(() => {
    const by = new Map(states.map((s) => [s.cat.key, s])); const all = categories.map((c) => by.get(c.key) ?? wholeOf(c, parts.get(c.key)!.map((p) => by.get(p.key)!)));
    return draft ? all.map((s) => (s.cat.key === draft.key && mayDraft(s) ? { ...s, text: draft.text, draft: true } : s)) : all;
  }, [categories, parts, states, draft]);
  /** The subcategories of one category, as they stand: also while they still share one percentage. Empty: it has none. */
  const partsMemo = useRef<PlanMemo>(new Map());
  const partStates = useCallback((key: string): CategoryState[] => {
    const mine = parts.get(key) ?? []; const typed = percents[key];
    // while they share one percentage, what is sent is one proposal for the whole category. So when one of its items is put back to stock, say, that percentage goes to the items of the other subcategories too, and is shown there
    const one = states.find((s) => s.cat.key === key); const all = typed ?? (one?.active && !one.proposals ? one.text : undefined);
    const now = categoryStates(mine, { edits, percents: all === undefined ? percents : Object.fromEntries(mine.map((p) => [p.key, all])), released }, { open, openGroups: units.openGroups }, units.was, partsMemo.current);
    return all === undefined ? now : now.map((s) => ({ ...s, ...(typed === undefined ? { set: false } : { drop: [key] }) })); // one number was typed for all of them
  }, [parts, percents, edits, released, open, units, states]);
  const sum = unsentOf(states, dirty, edits, (r) => stateOf(r).cat); const unsent = wholes.some((s) => s.draft) ? { ...sum, count: sum.count + 1 } : sum;
  const plannedOf = useCallback((r: EcoRow) => stateByRow.get(r.id)?.plan?.items.get(r.name), [stateByRow]);
  const plannedRef = useRef(plannedOf);
  plannedRef.current = plannedOf;
  const patch = useCallback((name: string, f: (e: Edit) => Edit, r: EcoRow) =>
    setEdits((cur) => {
      // E1: the first edit of an item starts from the numbers on the screen, which are the percentage's when it changes the item
      const p = plannedRef.current(r);
      const from = cur[name] && (cur[name].keep || editState(r, cur[name]) || !p) ? cur[name] : { nominal: String(p?.newNominal ?? r.nominal), min: String(p?.newMin ?? r.min), minTouched: false, hint: null, pending: false };
      return { ...cur, [name]: f(from) };
    }), []);
  const stateRef = useRef(stateOf); stateRef.current = stateOf;
  const activeRef = useRef(new Set<string>());
  activeRef.current = new Set(states.filter((s) => s.active).map((s) => s.cat.key));
  /** Is this item's category being worked out now (its percentage was set, or one of its items put back to stock)? Then its own number, even today's, holds the percentage off. */
  const underPercent = (r: EcoRow) => activeRef.current.has(stateRef.current(r)?.cat.key ?? catKey(r.category));
  const releasedRef = useRef(released);
  releasedRef.current = released;
  /** Puts an item back to stock (null), so that the category's percentage decides its number again; or gives it another stock amount (text), which never does that for an item the owner set himself (Codex X-6 of 23 Dec). The last thing done to an item counts. */
  const onRelease = useCallback((r: EcoRow, text: string | null) => {
    if (busyRef.current) return;
    const same = text !== null && parseWhole(text) === r.stock?.nominal; // the stock amount it has: nothing is asked
    if (same && !(r.name in releasedRef.current)) return;
    onDrop(r);
    setReleased((cur) => {
      const { [r.name]: was = { stock: null, back: false }, ...rest } = cur;
      const next: Release = text === null ? { ...was, back: true } : { ...was, stock: same ? null : text };
      return next.back || next.stock !== null ? { ...cur, [r.name]: next } : rest;
    });
  }, [busyRef]); // eslint-disable-line react-hooks/exhaustive-deps
  const onUnrelease = useCallback((r: EcoRow) => { if (!busyRef.current) setReleased((cur) => { if (!(r.name in cur)) return cur; const { [r.name]: _gone, ...rest } = cur; return rest; }); }, [busyRef]);
  const partsRef = useRef(parts); partsRef.current = parts;
  const onPercent = useCallback((unit: Category, text: string) => { if (!busyRef.current) setPercents((cur) => typePercent(cur, unit, text, partsRef.current)); }, [busyRef]);
  /** "Bring along": each percentage as it is remembered, typed again, so that it also goes to the items that are not at it. */
  const onBring = useCallback((all: CategoryState['bring']) => { if (!busyRef.current) setPercents((cur) => ({ ...cur, ...Object.fromEntries(all.map((b) => [b.key, String(b.percent)])) })); }, [busyRef]);
  const onDropPercent = useCallback((keys: readonly string[]) => { if (!busyRef.current) setPercents((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => !keys.includes(k)))); }, [busyRef]);
  const onDrop = useCallback((r: EcoRow) => {
    if (busyRef.current) return;
    seqs.current[r.name] = ++seqNext.current; // an answer still on its way for the dropped number is ignored
    setEdits((cur) => { const { [r.name]: _gone, ...rest } = cur; return rest; });
  }, [busyRef]);

  const onNominal = useCallback((r: EcoRow, text: string) => {
    if (busyRef.current) return; // nothing can be typed while a send runs
    const reqFile = file;
    const seq = (seqs.current[r.name] = ++seqNext.current); // this edit is now the latest; every older answer for the item is stale (also when the text is invalid or the original)
    onUnrelease(r);
    const n = parseWhole(text);
    if (n === null || n === r.nominal) {
      patch(r.name, (e) => ({ ...e, nominal: text, hint: null, pending: false, failed: false, keep: n !== null && underPercent(r), min: e.minTouched ? e.min : String(r.min) }), r);
      return;
    }
    patch(r.name, (e) => ({ ...e, nominal: text, pending: true, failed: false, hint: null }), r); // no computed min from an older nominal while this one loads (F-157)
    api.previewMin(file!, r.name, n).then((p) => {
      if (fileRef.current !== reqFile || seqs.current[r.name] !== seq) return; // the file changed, or a newer edit of this box was made, since the question was asked
      patch(r.name, (e) => ({ ...e, pending: false, failed: false, hint: { computed: p.minComputed, rule: p.rule }, min: e.minTouched ? e.min : String(p.minComputed) }), r);
    }).catch((err) => {
      if (fileRef.current !== reqFile || seqs.current[r.name] !== seq) return;
      patch(r.name, (e) => ({ ...e, pending: false, failed: true, hint: null }), r);
      setError(msg(err));
    });
  }, [api, file, patch]);
  const onMin = useCallback((r: EcoRow, text: string) => { if (busyRef.current) return; onUnrelease(r); patch(r.name, (e) => ({ ...e, min: text, keep: e.keep || underPercent(r), minTouched: e.minTouched || e.pending || text.trim() !== String(e.hint ? e.hint.computed : r.min) }), r); }, [patch]);
  const useComputed = useCallback((r: EcoRow) => { if (busyRef.current) return; patch(r.name, (e) => (e.hint ? { ...e, min: String(e.hint.computed), minTouched: false } : e), r); }, [patch]);

  /** An edit holds the text of both boxes. A box that still held the old number was not a change, so it shows the new one: otherwise the old number would go along as if he had typed it (second review, 1). */
  function followNumbers(d: TypesData) {
    for (const r of buildRows(d)) {
      const e = editsRef.current[r.name]; const was = byNameRef.current.get(r.name);
      if (!e || !was || (was.nominal === r.nominal && was.min === r.min)) continue;
      if (e.nominal.trim() !== String(was.nominal)) onNominal(r, e.nominal); // his nominal stays; the min that goes with it is worked out again, unless he typed that too
      else setEdits((cur) => ({ ...cur, [r.name]: { ...e, nominal: String(r.nominal), ...(e.min.trim() === String(was.min) ? { min: String(r.min), minTouched: false } : {}) } }));
    }
  }

  /** Another file: nothing typed for the one before is kept. */
  const clear = useCallback(() => {
    seqs.current = {}; // a price preview still on its way for the old file must be ignored (F-007)
    setEdits({}); setPercents({}); setReleased({}); setDraft(null);
  }, []);
  /** Fills in one percentage for these (every category, or every subcategory of one), but for the ones with a proposal waiting. */
  const onFill = (all: readonly CategoryState[], p: number) => { if (!busyRef.current) setPercents((cur) => all.filter((s) => !s.proposals && !s.unread).reduce((n, s) => typePercent(n, s.cat, String(p), partsRef.current), cur)); };
  return {
    edits, percents, released, setEdits, setPercents, setReleased, byName, states, wholes, parts, partStates, stateOf, unsent, plannedOf, activeRef, clear, followNumbers,
    onNominal, onMin, onUseComputed: useComputed, onDrop, onRelease, onUnrelease, onPercent, onBring, onDropPercent, onFill, setDraft,
  };
}
export type Changes = ReturnType<typeof useChanges>;
