// Economy: what Send makes of everything that waits. One proposal for each item with a number of its own, then one for each percentage of a category or subcategory.
import type { Dispatch, SetStateAction } from 'react';
import type { SendJob } from '../shell/unsent';
import { editState, sameEditText } from './ItemRow';
import { parseWhole } from './model';
import type { Typed, Unsent } from './states';

export interface ChangeTyped { setEdits: Dispatch<SetStateAction<Typed['edits']>>; setPercents: Dispatch<SetStateAction<Typed['percents']>>; setReleased: Dispatch<SetStateAction<Typed['released']>> }

/** `file`: the one the send was started for. Once a proposal exists, only what went into it is taken off the screen. */
export function sendJobs(file: string, unsent: Unsent, { edits, percents, released, setEdits, setPercents, setReleased }: Typed & ChangeTyped, open: Record<string, string[]>): SendJob[] {
  const jobs: SendJob[] = unsent.dirty.map((r) => {
    const st = editState(r, edits[r.name])!; const snap = edits[r.name]!;
    const request: Record<string, unknown> = { kind: 'types', file, name: r.name };
    if (st.nominalChanged) request.nominal = st.n;
    if (st.nominalChanged || st.minChanged) request.min = st.m;
    // only this row's edit goes, and only if its text is still what was sent
    return { request, onSent: () => setEdits((cur) => { if (!sameEditText(snap, cur[r.name])) return cur; const { [r.name]: _gone, ...rest } = cur; return rest; }) };
  });
  // E1: one proposal for each percentage; the items left out are the ones with their own number or their own open proposal
  for (const { cat, plan, keep } of unsent.ready) {
    const names = cat.rows.map((r) => r.name).filter((x) => x in released && !open[x]);
    const follow = names.filter((x) => released[x]!.back); const stock = Object.fromEntries(names.filter((x) => released[x]!.stock !== null).map((x) => [x, parseWhole(released[x]!.stock!)!]));
    const sentPercent = percents[cat.key]; const sentBack = released;
    jobs.push({
      request: { kind: 'types-percent', file, category: cat.category, ...(cat.part ? { group: cat.part.id } : {}), percent: plan!.percent, except: plan!.plan.excepted.filter((x) => !keep.includes(x)),
        ...(keep.length ? { keep } : {}), ...(follow.length ? { follow } : {}), ...(Object.keys(stock).length ? { stock } : {}) },
      onSent: () => {
        setPercents((cur) => { if (cur[cat.key] !== sentPercent) return cur; const { [cat.key]: _gone, ...rest } = cur; return rest; });
        setReleased((cur) => Object.fromEntries(Object.entries(cur).filter(([x, v]) => !names.includes(x) || sentBack[x] !== v)));
        setEdits((cur) => Object.fromEntries(Object.entries(cur).filter(([x]) => !keep.includes(x)))); // kept as it is: that went with the percentage
      },
    });
  }
  return jobs;
}
