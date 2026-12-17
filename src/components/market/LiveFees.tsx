'use client';
import { DEFAULT_FEES } from '@/lib/fees';
import { useFees } from './MarketBits';

/** The marketplace fees in force right now (read from the server), for policy pages and the FAQ. */
export function LiveFees({ field }: { field: 'salePct' | 'offerPct' | 'minFee' | 'buyerPct' }) {
  const f = useFees() ?? DEFAULT_FEES;
  const v = f[field];
  return <strong>{field === 'minFee' ? `${v} coin${v === 1 ? '' : 's'}` : `${v}%`}</strong>;
}

/** Category overrides, if an admin has set any. */
export function CategoryFees() {
  const f = useFees();
  const entries = Object.entries(f?.categoryPct ?? {});
  if (!entries.length) return null;
  return (
    <li>
      Category rates for Buy Now:{' '}
      {entries.map(([c, p], i) => (
        <span key={c}>
          {i ? ', ' : ''}
          {c} {p}%
        </span>
      ))}
      .
    </li>
  );
}
