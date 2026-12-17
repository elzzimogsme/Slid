/**
 * Market valuation from verified, completed sales only. Shared by the server (stored stats) and the UI (charts).
 *
 * Rules:
 * - Only completed sales count. Asking prices are never treated as sales; the cheapest active listing can only
 *   cap the estimate (you could buy one for that), never raise it.
 * - Sales flagged by the integrity checks (repeat pairs, round trips, extreme prices) are excluded.
 * - At least VALUATION.minSales recent sales are required; otherwise there is no estimate ("Insufficient market data").
 * - Rarity and pack odds are never used as a price.
 * All amounts are Slid Coins, which have no cash value.
 */
export interface SalePoint {
  price: number;
  at: number;
  /** Excluded from valuation (flagged by integrity checks or an admin). */
  excluded?: boolean;
}

export const VALUATION = {
  minSales: 3,
  lookbackDays: 90,
  sampleSize: 20,
  halfLifeDays: 7,
  /** With 5+ sales, prices beyond median × / ÷ this factor are ignored as outliers. */
  outlierFactor: 4,
} as const;

const DAY = 86_400_000;

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Estimate as of `asOf`, using only sales up to that moment. null = insufficient market data. */
export function estimateAt(sales: SalePoint[], asOf: number): { estimate: number | null; sample: number; median: number | null; weighted: number | null } {
  let sample = sales
    .filter((s) => !s.excluded && s.at <= asOf && s.at > asOf - VALUATION.lookbackDays * DAY)
    .sort((a, b) => b.at - a.at)
    .slice(0, VALUATION.sampleSize);
  if (sample.length >= 5) {
    const m = median(sample.map((s) => s.price))!;
    sample = sample.filter((s) => s.price <= m * VALUATION.outlierFactor && s.price >= m / VALUATION.outlierFactor);
  }
  if (sample.length < VALUATION.minSales) return { estimate: null, sample: sample.length, median: null, weighted: null };
  let wSum = 0;
  let pSum = 0;
  for (const s of sample) {
    const w = Math.pow(0.5, Math.max(0, asOf - s.at) / DAY / VALUATION.halfLifeDays);
    wSum += w;
    pSum += w * s.price;
  }
  const weighted = pSum / wSum;
  const med = median(sample.map((s) => s.price))!;
  return { estimate: Math.max(1, Math.round(0.6 * weighted + 0.4 * med)), sample: sample.length, median: med, weighted };
}

const pctChange = (now: number | null, then: number | null) => (now !== null && then !== null && then > 0 ? Math.round(((now - then) / then) * 1000) / 10 : null);

export interface Valuation {
  /** Market estimate (capped by the cheapest active listing). null = insufficient market data. */
  estimate: number | null;
  /** Estimate from sales alone, used for price movement. */
  salesEstimate: number | null;
  sample: number;
  medianPrice: number | null;
  averagePrice: number | null;
  lastSale: number | null;
  lastSaleAt: number | null;
  floor: number | null;
  change24h: number | null;
  change7d: number | null;
  change30d: number | null;
  sales24h: number;
  volume24h: number;
  sales7d: number;
  volume7d: number;
  sales30d: number;
  volume30d: number;
  totalSales: number;
  totalVolume: number;
}

export function valuate(all: SalePoint[], floor: number | null, now = Date.now()): Valuation {
  const valid = all.filter((s) => !s.excluded).sort((a, b) => b.at - a.at);
  const cur = estimateAt(valid, now);
  const win = (days: number) => valid.filter((s) => s.at > now - days * DAY);
  const recent = win(VALUATION.lookbackDays).slice(0, VALUATION.sampleSize);
  const estimate = cur.estimate === null ? null : floor !== null ? Math.min(cur.estimate, floor) : cur.estimate;
  return {
    estimate,
    salesEstimate: cur.estimate,
    sample: cur.sample,
    medianPrice: cur.median,
    averagePrice: recent.length ? Math.round(recent.reduce((a, s) => a + s.price, 0) / recent.length) : null,
    lastSale: valid[0]?.price ?? null,
    lastSaleAt: valid[0]?.at ?? null,
    floor,
    change24h: pctChange(cur.estimate, estimateAt(valid, now - DAY).estimate),
    change7d: pctChange(cur.estimate, estimateAt(valid, now - 7 * DAY).estimate),
    change30d: pctChange(cur.estimate, estimateAt(valid, now - 30 * DAY).estimate),
    sales24h: win(1).length,
    volume24h: win(1).reduce((a, s) => a + s.price, 0),
    sales7d: win(7).length,
    volume7d: win(7).reduce((a, s) => a + s.price, 0),
    sales30d: win(30).length,
    volume30d: win(30).reduce((a, s) => a + s.price, 0),
    totalSales: valid.length,
    totalVolume: valid.reduce((a, s) => a + s.price, 0),
  };
}

/** Daily estimate line for charts: one point per day where enough data existed. Never invents points. */
export function estimateSeries(all: SalePoint[], from: number, to = Date.now()): { at: number; estimate: number }[] {
  const out: { at: number; estimate: number }[] = [];
  const step = to - from > 120 * DAY ? 7 * DAY : DAY;
  for (let t = Math.ceil(from / DAY) * DAY; t <= to; t += step) {
    const e = estimateAt(all, t).estimate;
    if (e !== null) out.push({ at: t, estimate: e });
  }
  const last = estimateAt(all, to).estimate;
  if (last !== null && (!out.length || out[out.length - 1].at !== to)) out.push({ at: to, estimate: last });
  return out;
}

// ---------------------------------------------------------------------------------------------
// Sale integrity. Flags are signals for review, never proof. Flagged sales are left out of valuations.
// ---------------------------------------------------------------------------------------------
export type SaleFlag = 'repeat_pair' | 'round_trip' | 'price_outlier' | 'new_account';
export const FLAG_LABEL: Record<SaleFlag, string> = {
  repeat_pair: 'Same buyer and seller traded 3+ times in 30 days',
  round_trip: 'Copy returned to a recent previous owner',
  price_outlier: 'Price far from the market estimate',
  new_account: 'Buyer or seller account is less than a day old',
};
/** Flags that keep a sale out of the market estimate. */
export const EXCLUDING_FLAGS: readonly SaleFlag[] = ['repeat_pair', 'round_trip', 'price_outlier'];

export function saleFlags(x: { price: number; estimate: number | null; pairSales30d: number; roundTrip: boolean; buyerAgeMs: number; sellerAgeMs: number }): SaleFlag[] {
  const f: SaleFlag[] = [];
  if (x.pairSales30d >= 2) f.push('repeat_pair');
  if (x.roundTrip) f.push('round_trip');
  if (x.estimate !== null && (x.price > x.estimate * VALUATION.outlierFactor || x.price < x.estimate / VALUATION.outlierFactor)) f.push('price_outlier');
  if (x.buyerAgeMs < DAY || x.sellerAgeMs < DAY) f.push('new_account');
  return f;
}
