// Economy: what each category's percentage does to its items, worked out from what is typed and what is in Proposals already. No state, no requests and nothing drawn in here.
import type { EcoRow } from './model';
import { parseWhole } from './model';
import { editState, type Edit } from './ItemRow';
import { catKey, parsePercent, planCategory, waitText, type Category, type CategoryPlan, type Release } from './percent';

/** Not sent yet. Edits and releases go by item name, percentages by category key. */
export interface Typed {
  edits: Record<string, Edit>;
  /** The percentages typed or dragged since the file was read (every other box shows the remembered one). */
  percents: Record<string, string>;
  /** Items put back to stock, and stock amounts typed, that go with the next percentage proposal. */
  released: Record<string, Release>;
}
/** What is in Proposals for this file: the proposals that change an item, and the percentage proposals of a category. */
export interface InProposals { open: Record<string, string[]>; openGroups: Record<string, { id: string; percent: number }[]> }

export interface CategoryState {
  cat: Category; text: string; plan: CategoryPlan | null;
  /** The percentage remembered for it, and how many of its items are not at it. */
  was: number; behind: number;
  /** A stock amount typed for one of its items is not a whole number. */
  badStock: boolean;
  /** Its percentage was set just now, or one of its items put back to stock. */
  active: boolean;
  /** Items the percentage would take above the limit, with the number they would get. */
  tooHigh: Map<string, number>;
  /** Items kept at today's number while the percentage changes; items the owner set himself before; items changed outside Studio. */
  keep: string[]; own: number; outside: number;
  /** The new nominal total, with the items set by hand. */
  after: number;
  typed: number; waiting: number;
  /** Open percentage proposals for this category: it can be changed again once they are approved or rejected. */
  proposals: string[] | undefined;
  /** Codex X-3 of 24 Dec: he set its percentage himself, so the box stays his to use, also when a proposal for it turns up while he types. */
  set: boolean;
  /** Unsent changes that wait for an open proposal: they stay on the screen and are not sent. And what is said about them beside the percentage. */
  held: number; heldText: string | null; heldNumber: boolean;
}

/** The same rows (of this file, as read now: Codex X-3), percentage and items give the same objects, so unchanged rows are not drawn again. */
export type PlanMemo = Map<string, { cat: Category; sig: string; plan: CategoryPlan }>;

/** `remembered`: the percentage Studio remembers for a category, by its key. Items the owner set himself, and items already in an open proposal, are left out of a percentage. */
export function categoryStates(categories: Category[], { edits, percents, released }: Typed, { open, openGroups }: InProposals, remembered: Map<string, number>, memo: PlanMemo): CategoryState[] {
  return categories.map((cat) => {
    // Codex X-3 of 24 Dec: the open proposals can come in late, or change. What he typed or chose is worked out as if this category had none, so that it stays, is counted
    // and is said; `plan` (what is shown for the items, and sent) stays empty while it has one.
    const proposals = openGroups[cat.key]?.map((p) => p.id);
    const waits = (r: EcoRow) => !!open[r.name]?.some((id) => !proposals?.includes(id)); // a proposal of its own, not the category's
    const waiting = cat.rows.filter((r) => r.editable && waits(r)).map((r) => r.name);
    const was = remembered.get(cat.key) ?? 100;
    const text = percents[cat.key] ?? String(was);
    const percent = parsePercent(text);
    const touched = cat.rows.filter((r) => r.editable && !waits(r) && r.name in released);
    const follow = touched.filter((r) => released[r.name]!.back).map((r) => r.name);
    /** Its percentage was set just now, or one of its items put back to stock or given another stock amount. Only then does an item typed back to today's number hold something off. */
    const active = percents[cat.key] !== undefined || touched.length > 0;
    const typedRows = cat.rows.filter((r) => r.editable && !waits(r) && ((active && edits[r.name]?.keep) || editState(r, edits[r.name])));
    const badStock = touched.some((r) => released[r.name]!.stock !== null && parseWhole(released[r.name]!.stock!) === null);
    let plan: CategoryPlan | null = null; let behind = 0; let ready = false; let held = 0; let tooHigh: CategoryState['tooHigh'] = new Map();
    const keep = typedRows.filter((r) => !editState(r, edits[r.name])).map((r) => r.name);
    if (percent !== null && !badStock) {
      const except = [...typedRows.map((r) => r.name), ...waiting];
      const stock = Object.fromEntries(touched.flatMap((r) => (released[r.name]!.stock === null ? [] : [[r.name, parseWhole(released[r.name]!.stock!)!]])));
      const sig = JSON.stringify([percent, except, follow, stock]); const hit = memo.get(cat.key);
      const p = hit?.cat === cat && hit.sig === sig ? hit.plan : planCategory(cat, percent, { except, follow, stock });
      memo.set(cat.key, { cat, sig, plan: p });
      ready = active && (p.plan.changed.length > 0 || percent !== was || p.plan.stock.length > 0 || touched.some((r) => r.own && follow.includes(r.name)) || typedRows.some((r) => r.own !== 'hand' && keep.includes(r.name)));
      tooHigh = proposals ? new Map([...p.tooHigh].filter(([x]) => !ready && !open[x])) : p.tooHigh;
      if (ready && proposals) held = Math.max(1, p.plan.changed.length); else if (ready) plan = p; else behind = p.plan.changed.length; // untouched: how many items are not at the remembered percentage
    } else if (proposals) held = 1;
    const heldNumber = held > 0 && percents[cat.key] !== undefined && (percent !== was || !touched.length);
    const heldText = held ? waitText('category', !heldNumber ? 'what you chose for its items' : percent === null ? 'what you typed' : `your ${percent}%`, !heldNumber ? 'undo it in the list below' : percent === null ? 'drop what you typed' : 'drop your number', proposals!.length, openGroups[cat.key]!.map((p) => p.percent)) : null;
    // for an item with a proposal of its own: a typed stock amount, or "Kept as it is". ("Back to stock" is said on its row but not counted: finding A-9.)
    held += cat.rows.filter((r) => r.editable && waits(r) && (released[r.name] ? released[r.name]!.stock !== null : active && !!edits[r.name]?.keep && !editState(r, edits[r.name]))).length;
    const byHand = cat.rows.reduce((sum, r) => { const s = r.editable ? editState(r, edits[r.name]) : null; return s?.valid ? sum + s.n! - r.nominal! : sum; }, 0);
    const left = proposals ? [] : cat.rows.filter((r) => r.own && !typedRows.includes(r) && !follow.includes(r.name) && !open[r.name]);
    return { cat, text, was, plan, behind, tooHigh, badStock, active, keep: plan ? keep : [], own: left.filter((r) => r.own === 'hand').length, outside: left.filter((r) => r.own === 'outside').length, after: (plan?.plan.totals.after ?? cat.total) + byHand, typed: typedRows.length, waiting: waiting.length, proposals, set: percents[cat.key] !== undefined, held, heldText, heldNumber };
  });
}

/** What waits to be sent, added up. `dirty`: the items with a number of their own that is not today's. */
export function unsentOf(states: CategoryState[], dirty: EcoRow[]) {
  const ready = states.filter((s) => s.plan);
  const planned = ready.reduce((sum, s) => sum + s.plan!.plan.changed.length, 0);
  const badPercents = states.filter((s) => !s.proposals && (parsePercent(s.text) === null || s.badStock)).length;
  /** Percentages to remember that change no number now. */
  const quiet = ready.filter((s) => !s.plan!.plan.changed.length).length;
  const heldIn = states.filter((s) => s.held);
  const held = heldIn.reduce((sum, s) => sum + s.held, 0);
  const readyIn = [...ready.map((s) => s.cat.key), ...dirty.map((r) => catKey(r.category))];
  return { dirty, ready, planned, badPercents, quiet, heldIn, held, count: dirty.length + planned + badPercents + quiet + held, readyIn, changedCategories: new Set(readyIn).size };
}
export type Unsent = ReturnType<typeof unsentOf>;
