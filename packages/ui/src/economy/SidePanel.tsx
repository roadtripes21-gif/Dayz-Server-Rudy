// Economy: the panel on the right. The item that was clicked, the names in the file that the server does not define, and what the words mean.
import { useMemo } from 'react';
import type { TypesData } from '../api';
import { CATEGORIES_HREF } from '../sorting/CategoriesScreen';
import { warningSummary, type EcoRow } from './model';
import type { Changes } from './useChanges';

const MIN_TEXT = 'Raising a nominal from 0: min is 60% of the new nominal, rounded up. Otherwise the min keeps its ratio to the nominal, rounded up, never above it. You can always change it.';

/** `percents`: in Intermediate, what is typed there; its explanations then take the place of the list of names. */
export function SidePanel({ data, percents, focusRow }: { data: TypesData | null; percents: (Pick<Changes, 'wholes' | 'parts'> & { /** The category that is shown. */ selected: string }) | null; focusRow: EcoRow | null }) {
  const warnings = useMemo(() => (data ? warningSummary(data) : []), [data]);
  return (
    <aside className="adv wide" aria-label="Advisor">
      {focusRow ? (
        <div className="card tight" data-testid="item-detail">
          <div className="adv-title mono">{focusRow.name}</div>
          <div className="what">Category: {focusRow.category ?? 'No category'}</div>
          <div className="what">Tiers: {focusRow.tiers.length ? focusRow.tiers.map((t) => t.label).join(', ') : 'none'}</div>
          <div className="what">Usages: {focusRow.usages.length ? focusRow.usages.map((t) => t.label).join(', ') : 'none'}</div>
          {focusRow.stock ? <div className="what">Stock: {focusRow.stock.nominal}, min {focusRow.stock.min}{focusRow.stock.first !== focusRow.stock.nominal ? ` (typed by you; it came in as ${focusRow.stock.first})` : ''}</div> : null}
          {focusRow.own ? <div className="what">{focusRow.own === 'hand' ? 'Set by you' : 'Changed outside Studio'}, so percentages leave it alone.</div> : null}
          {focusRow.locked ? <div className="what">Locked: {focusRow.lockedReason}</div> : null}
        </div>
      ) : null}
      {percents ? <Explained {...percents} /> : <>
      <div className="card tight">
        <div className="lab">Names this file uses</div>
        {data?.limits?.ok ? <div className="what">Checked against {data.limits.path}.</div> : null}
        {data && !data.limits?.ok ? <div className="what">{data.warnings[0] ?? 'Names were not checked.'}</div> : null}
        {data?.limits?.ok && warnings.length === 0 ? <div className="what">Every category, tier and usage in this file is defined.</div> : null}
        {warnings.length ? <ul className="notes">{warnings.map((w) => <li key={w.key}>{w.text}</li>)}</ul> : null}
        {warnings.length ? <div className="sub">These are warnings only. The Sorting screen can put categories and tiers right. For an item without stock, or with an unusual entry, it leaves the file as it is.</div> : null}
      </div>
      <div className="card tight dark">
        <div className="lab">What stock means</div>
        <div className="what">An item's stock is the amount in the file when it first came into Studio, or the one you type for it. A percentage is always of the stock, so 100% puts a category back to it. Items you set yourself stay as they are until you press "Back to stock".</div>
      </div>
      <div className="card tight dark">
        <div className="lab">How the min is chosen</div>
        <div className="what">{MIN_TEXT}</div>
      </div>
      </>}
    </aside>
  );
}

/** Intermediate. The examples are items and categories of this file, from the category that is shown when it has one. */
function Explained({ wholes, parts, selected }: Pick<Changes, 'wholes' | 'parts'> & { selected: string }) {
  const rows = [...wholes].sort((a, b) => Number(b.cat.key === selected) - Number(a.cat.key === selected)).flatMap((s) => s.cat.rows); const example = rows.find((r) => r.stock && r.stock.nominal >= 10 && r.stock.nominal % 10 === 0) ?? rows.find((r) => r.stock && r.stock.nominal > 0);
  const at = (percent: number) => Math.ceil((example!.stock!.nominal * percent) / 100); const mixed = wholes.find((s) => s.mixed); const single = wholes.find((s) => s.cat.category !== null && !parts.get(s.cat.key)?.length);
  return (
    <>
      <div className="card tight dark">
        <div className="lab">What stock means</div>
        <div className="what">An item's stock is the amount in the file when it first came into Studio, or the one you type for it. A percentage is always of the stock, so 100% puts a subcategory back to it. Items you set yourself stay as they are until you press "Back to stock".</div>
      </div>
      {example ? <div className="card tight dark">
        <div className="lab">Percentages do not stack</div>
        <div className="what">{example.name} has a stock of {example.stock!.nominal}. At 150% it is {at(150)}. Change it to 110% later and it is {at(110)}, which is 110% of {example.stock!.nominal}, not of {at(150)}.</div>
      </div> : null}
      <div className="card tight dark">
        <div className="lab">Simple and Intermediate together</div>
        <div className="what">Both show the same numbers. {mixed ? `Simple now says "Mixed" for ${mixed.cat.label}, because its subcategories differ.` : 'Simple says "Mixed" for a category when its subcategories differ.'} Typing a percentage there sets all of them again, and Studio says so first.</div>
      </div>
      <div className="card tight dark">
        <div className="lab">How the min is chosen</div>
        <div className="what">{MIN_TEXT}</div>
      </div>
      <div className="card tight">
        <div className="lab">Subcategories</div>
        <div className="what">They come from Sorting and are never written to a types file. A category with none{single ? `, such as ${single.cat.label},` : ''} has one slider.</div>
        <div className="what" style={{ marginTop: 12 }}><a className="link" href={CATEGORIES_HREF}>Change the list</a></div>
      </div>
    </>
  );
}
