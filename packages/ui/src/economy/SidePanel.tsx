// Economy: the panel on the right. The item that was clicked, the names in the file that the server does not define, and what the words mean.
import { useMemo } from 'react';
import type { TypesData } from '../api';
import { warningSummary, type EcoRow } from './model';

export function SidePanel({ data, focusRow }: { data: TypesData | null; focusRow: EcoRow | null }) {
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
      <div className="card tight">
        <div className="lab">Names this file uses</div>
        {data?.limits?.ok ? <div className="what">Checked against {data.limits.path}.</div> : null}
        {data && !data.limits?.ok ? <div className="what">{data.warnings[0] ?? 'Names were not checked.'}</div> : null}
        {data?.limits?.ok && warnings.length === 0 ? <div className="what">Every category, tier and usage in this file is defined.</div> : null}
        {warnings.length ? <ul className="notes">{warnings.map((w) => <li key={w.key}>{w.text}</li>)}</ul> : null}
        {warnings.length ? <div className="sub">These are warnings only. Studio does not change names in this version.</div> : null}
      </div>
      <div className="card tight dark">
        <div className="lab">What stock means</div>
        <div className="what">An item's stock is the amount in the file when it first came into Studio, or the one you type for it. A percentage is always of the stock, so 100% puts a category back to it. Items you set yourself stay as they are until you press "Back to stock".</div>
      </div>
      <div className="card tight dark">
        <div className="lab">How the min is chosen</div>
        <div className="what">Raising a nominal from 0: min is 60% of the new nominal, rounded up. Otherwise the min keeps its ratio to the nominal, rounded up, never above it. You can always change it.</div>
      </div>
    </aside>
  );
}
