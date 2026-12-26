// Economy: what the percentage of each category or subcategory does to its items, worked out from what is typed and what is in Proposals already. No state, no requests and nothing drawn in here.
import type { EcoRow } from './model';
import { parseWhole } from './model';
import { editState, type Edit } from './ItemRow';
import { parsePercent, planCategory, waitText, type Category, type CategoryPlan, type Release } from './percent';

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
  /** The percentage remembered for it, and how many of its items are not at it. Null: its subcategories have different ones. */
  was: number | null; behind: number;
  /** The subcategories of the category have different percentages now, typed ones included: then there is no one number to show, and these are they (empty when `unread`). */
  mixed: { name: string; text: string }[] | null;
  /** Mixed, and `text` is what the owner is typing to take the place of all of them. He is asked once he is done typing. */
  draft?: boolean;
  /** The subcategories this was put together from: an item is worked out with its own one. */
  units?: readonly CategoryState[];
  /** Mixed, but which item is in which subcategory is not known (yet), so nothing can be done here. */
  unread: boolean;
  /** What "Bring along" types, and what "Drop my number" takes away: for the category itself, or for some of its subcategories. */
  bring: { key: string; percent: number }[]; drop: string[];
  /** The items whose typed stock amount is not a whole number. */
  badStock: string[];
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

/** `remembered`: the percentage Studio remembers for each category or subcategory, by its key (units.ts). Items the owner set himself, and items already in an open proposal, are left out of a percentage. */
export function categoryStates(categories: Category[], { edits, percents, released }: Typed, { open, openGroups }: InProposals, remembered: ReadonlyMap<string, number | null>, memo: PlanMemo): CategoryState[] {
  return categories.map((cat) => {
    // Codex X-3 of 24 Dec: the open proposals can come in late, or change. What he typed or chose is worked out as if this category had none, so that it stays, is counted
    // and is said; `plan` (what is shown for the items, and sent) stays empty while it has one.
    const proposals = openGroups[cat.key]?.map((p) => p.id);
    const waits = (r: EcoRow) => !!open[r.name]?.some((id) => !proposals?.includes(id)); // a proposal of its own, not the category's
    const waiting = cat.rows.filter((r) => r.editable && waits(r)).map((r) => r.name);
    const was = remembered.has(cat.key) ? remembered.get(cat.key)! : 100; const unread = was === null && percents[cat.key] === undefined;
    const text = percents[cat.key] ?? (was === null ? '' : String(was));
    const percent = parsePercent(text);
    const touched = cat.rows.filter((r) => r.editable && !waits(r) && r.name in released);
    const follow = touched.filter((r) => released[r.name]!.back).map((r) => r.name);
    /** Its percentage was set just now, or one of its items put back to stock or given another stock amount. Only then does an item typed back to today's number hold something off. */
    const active = percents[cat.key] !== undefined || touched.length > 0;
    const typedRows = cat.rows.filter((r) => r.editable && !waits(r) && ((active && edits[r.name]?.keep) || editState(r, edits[r.name])));
    const badStock = touched.filter((r) => released[r.name]!.stock !== null && parseWhole(released[r.name]!.stock!) === null).map((r) => r.name);
    let plan: CategoryPlan | null = null; let behind = 0; let ready = false; let held = 0; let tooHigh: CategoryState['tooHigh'] = new Map();
    const keep = typedRows.filter((r) => !editState(r, edits[r.name])).map((r) => r.name);
    if (percent !== null && !badStock.length) {
      const except = [...typedRows.map((r) => r.name), ...waiting];
      const stock = Object.fromEntries(touched.flatMap((r) => (released[r.name]!.stock === null ? [] : [[r.name, parseWhole(released[r.name]!.stock!)!]])));
      const sig = JSON.stringify([percent, except, follow, stock]); const hit = memo.get(cat.key);
      const p = hit?.cat === cat && hit.sig === sig ? hit.plan : planCategory(cat, percent, { except, follow, stock });
      memo.set(cat.key, { cat, sig, plan: p });
      ready = active && (p.plan.changed.length > 0 || percent !== was || p.plan.stock.length > 0 || touched.some((r) => r.own && follow.includes(r.name)) || typedRows.some((r) => r.own !== 'hand' && keep.includes(r.name)));
      tooHigh = proposals ? new Map([...p.tooHigh].filter(([x]) => !ready && !open[x])) : p.tooHigh;
      if (ready && proposals) held = Math.max(1, p.plan.changed.length); else if (ready) plan = p; else behind = p.plan.changed.length; // untouched: how many items are not at the remembered percentage
    } else if (proposals && !unread) held = 1;
    const heldNumber = held > 0 && percents[cat.key] !== undefined && (percent !== was || !touched.length);
    const heldText = held ? waitText(cat.part ? 'subcategory' : 'category', !heldNumber ? 'what you chose for its items' : percent === null ? 'what you typed' : `your ${percent}%`, !heldNumber ? 'undo it in the list below' : percent === null ? 'drop what you typed' : 'drop your number', proposals!.length, openGroups[cat.key]!.map((p) => p.percent)) : null;
    // for an item with a proposal of its own: a typed stock amount, or "Kept as it is". ("Back to stock" is said on its row but not counted: finding A-9.)
    held += cat.rows.filter((r) => r.editable && waits(r) && (released[r.name] ? released[r.name]!.stock !== null : active && !!edits[r.name]?.keep && !editState(r, edits[r.name]))).length;
    const byHand = cat.rows.reduce((sum, r) => { const s = r.editable ? editState(r, edits[r.name]) : null; return s?.valid ? sum + s.n! - r.nominal! : sum; }, 0);
    const left = proposals ? [] : cat.rows.filter((r) => r.own && !typedRows.includes(r) && !follow.includes(r.name) && !open[r.name]);
    return { cat, text, was, mixed: unread ? [] : null, unread, bring: behind && was !== null ? [{ key: cat.key, percent: was }] : [], drop: [cat.key], plan, behind, tooHigh, badStock, active, keep: plan ? keep : [], own: left.filter((r) => r.own === 'hand').length, outside: left.filter((r) => r.own === 'outside').length, after: (plan?.plan.totals.after ?? cat.total) + byHand, typed: typedRows.length, waiting: waiting.length, proposals, set: percents[cat.key] !== undefined, held, heldText, heldNumber };
  });
}

/** One category, put together from its subcategories, for the view with a percentage per category. */
export function wholeOf(cat: Category, parts: readonly CategoryState[]): CategoryState {
  const sum = (of: (s: CategoryState) => number) => parts.reduce((n, s) => n + of(s), 0); const one = <T,>(of: (s: CategoryState) => T): T | null => { const all = new Set(parts.map(of)); return all.size === 1 ? [...all][0]! : null; };
  const text = one((s) => s.text); const plans = parts.flatMap((s) => (s.plan ? [s.plan] : [])); const ids = [...new Set(parts.flatMap((s) => s.proposals ?? []))]; const waits = parts.filter((s) => s.heldText);
  const list = <K extends 'changed' | 'unchanged' | 'zeros' | 'locked' | 'excepted' | 'own' | 'follow' | 'stock' | 'overLimit'>(k: K) => plans.flatMap((p) => p.plan[k] as unknown[]) as CategoryPlan['plan'][K];
  const plan: CategoryPlan | null = plans.length ? {
    key: cat.key, percent: plans[0]!.percent, items: new Map(plans.flatMap((p) => [...p.items])), tooHigh: new Map(plans.flatMap((p) => [...p.tooHigh])), roundedHundredths: plans.reduce((n, p) => n + p.roundedHundredths, 0),
    plan: { errors: [], changed: list('changed'), unchanged: list('unchanged'), zeros: list('zeros'), locked: list('locked'), excepted: list('excepted'), own: list('own'), follow: list('follow'), stock: list('stock'), overLimit: list('overLimit'), totals: { before: cat.total, after: sum((s) => s.after) } },
  } : null;
  return {
    cat, text: text ?? '', was: one((s) => s.was), mixed: text === null ? parts.map((s) => ({ name: s.cat.label, text: s.text })) : null, units: parts, unread: false, bring: parts.flatMap((s) => s.bring), drop: waits.flatMap((s) => s.drop), plan, behind: sum((s) => s.behind), badStock: parts.flatMap((s) => s.badStock), active: parts.some((s) => s.active),
    tooHigh: new Map(parts.flatMap((s) => [...s.tooHigh])), keep: parts.flatMap((s) => s.keep), own: sum((s) => s.own), outside: sum((s) => s.outside), after: sum((s) => s.after), typed: sum((s) => s.typed), waiting: sum((s) => s.waiting),
    proposals: ids.length ? ids : undefined, set: false, held: sum((s) => s.held), heldText: waits.length ? waits.map((s) => `${s.cat.label}: ${s.heldText}`).join(' ') : null, heldNumber: waits.some((s) => s.heldNumber),
  };
}

/** What waits to be sent, added up. `dirty`: the items with a number of their own that is not today's. */
export function unsentOf(states: CategoryState[], dirty: EcoRow[], edits: Typed['edits'], unitOf: (r: EcoRow) => Category) {
  const ready = states.filter((s) => s.plan);
  const planned = ready.reduce((sum, s) => sum + s.plan!.plan.changed.length, 0);
  const badPercents = states.filter((s) => !s.proposals && !s.unread && (parsePercent(s.text) === null || s.badStock.length));
  /** Each percentage, stock amount and item number that Studio cannot use: then nothing is sent. */
  const bad: { cat: Category; item?: string }[] = [...badPercents.flatMap((s) => (s.badStock.length ? s.badStock.map((item) => ({ cat: s.cat, item })) : [{ cat: s.cat }])), ...dirty.filter((r) => { const { valid, e } = editState(r, edits[r.name])!; return !valid || e.failed; }).map((r) => ({ cat: unitOf(r), item: r.name }))];
  /** Percentages to remember that change no number now. */
  const quiet = ready.filter((s) => !s.plan!.plan.changed.length).length;
  const heldIn = states.filter((s) => s.held);
  const held = heldIn.reduce((sum, s) => sum + s.held, 0);
  const readyIn = [...ready.map((s) => s.cat), ...dirty.map(unitOf)];
  return { dirty, ready, planned, bad, quiet, quietIn: ready.filter((s) => !s.plan!.plan.changed.length).map((s) => s.cat), heldIn, held, count: dirty.length + planned + badPercents.length + quiet + held, readyIn };
}
/** "3 subcategories", "1 category", "3 subcategories and 1 category". `none`: what to say when there are none. */
export function placesText(all: readonly Category[], none = '0 categories'): string {
  if (!all.length) return none;
  const keys = (part: boolean) => new Set(all.filter((c) => !!c.part === part).map((c) => c.key)).size; const parts = keys(true), whole = keys(false);
  return [...(parts ? [`${parts} ${parts === 1 ? 'subcategory' : 'subcategories'}`] : []), ...(whole || !parts ? [`${whole} ${whole === 1 ? 'category' : 'categories'}`] : [])].join(' and ');
}
export type Unsent = ReturnType<typeof unsentOf>;
