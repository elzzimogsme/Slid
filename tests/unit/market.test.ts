import { describe, expect, it } from 'vitest';
import { computeFees, DEFAULT_FEES, validateFees } from '@/lib/fees';
import { estimateAt, estimateSeries, saleFlags, valuate, VALUATION } from '@/lib/valuation';
import { formatSerial } from '@/lib/editions';

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 17);

describe('fees', () => {
  it('charges the small offer commission on offer sales and the Buy Now rate otherwise', () => {
    expect(computeFees(1000, { via: 'offer' })).toMatchObject({ pct: 2, sellerFee: 20, sellerProceeds: 980, buyerTotal: 1000 });
    expect(computeFees(1000, { via: 'buy' })).toMatchObject({ pct: 5, sellerFee: 50, sellerProceeds: 950 });
  });
  it('applies the minimum fee but never more than the price', () => {
    expect(computeFees(10, { via: 'offer' }).sellerFee).toBe(1);
    expect(computeFees(1, { via: 'buy' }, { ...DEFAULT_FEES, minFee: 5 }).sellerFee).toBe(1);
  });
  it('uses category rates for Buy Now only and adds an optional buyer fee', () => {
    const cfg = { ...DEFAULT_FEES, categoryPct: { Gaming: 8 }, buyerPct: 1 };
    expect(computeFees(1000, { via: 'buy', category: 'Gaming' }, cfg)).toMatchObject({ pct: 8, sellerFee: 80, buyerFee: 10, buyerTotal: 1010 });
    expect(computeFees(1000, { via: 'offer', category: 'Gaming' }, cfg).pct).toBe(2);
  });
  it('rejects out-of-range admin settings', () => {
    expect(validateFees({ ...DEFAULT_FEES, salePct: 40 }, ['Gaming']).ok).toBe(false);
    expect(validateFees({ ...DEFAULT_FEES, categoryPct: { Nope: 3 } }, ['Gaming']).ok).toBe(false);
    expect(validateFees({ ...DEFAULT_FEES, offerPct: 1.5 }, ['Gaming']).ok).toBe(true);
  });
});

describe('valuation', () => {
  const sales = (prices: number[], spacingDays = 1) => prices.map((p, i) => ({ price: p, at: now - (i + 1) * spacingDays * DAY }));

  it('needs a minimum number of real sales before showing an estimate', () => {
    expect(valuate(sales([100, 110]), null, now).estimate).toBeNull();
    expect(valuate(sales([100, 110, 120]), null, now).estimate).not.toBeNull();
  });
  it('never treats listings as sales: a listing only caps the estimate', () => {
    expect(valuate([], 50, now).estimate).toBeNull();
    const v = valuate(sales([100, 100, 100]), 80, now);
    expect(v.estimate).toBe(80);
    expect(valuate(sales([100, 100, 100]), 500, now).estimate).toBe(100);
  });
  it('ignores excluded (flagged) sales and extreme outliers', () => {
    const s = [...sales([100, 100, 100, 100, 100]), { price: 100_000, at: now - DAY / 2 }];
    expect(valuate(s, null, now).estimate).toBe(100);
    const flagged = [...sales([100, 100, 100]), { price: 900, at: now - 1000, excluded: true }];
    expect(valuate(flagged, null, now)).toMatchObject({ estimate: 100, totalSales: 3 });
  });
  it('weights recent sales more and reports movement from real history', () => {
    const s = [...sales([200, 200, 200], 0.2), ...sales([100, 100, 100, 100], 10).map((x) => ({ ...x, at: x.at - 8 * DAY }))];
    const v = valuate(s, null, now);
    expect(v.estimate!).toBeGreaterThan(150);
    expect(v.change7d!).toBeGreaterThan(0);
    expect(v.change24h!).toBeGreaterThan(0); // 24h ago only the older ~100 sales existed
    expect(valuate(sales([100, 100, 100], 0.2), null, now).change24h).toBeNull(); // no history before today
  });
  it('builds chart points only where data existed', () => {
    expect(estimateSeries(sales([100, 100]), now - 30 * DAY, now)).toHaveLength(0);
    const pts = estimateSeries(sales([100, 100, 100], 2), now - 30 * DAY, now);
    expect(pts.length).toBeGreaterThan(0);
    expect(pts.every((p) => p.at >= now - 6 * DAY)).toBe(true);
    expect(estimateAt(sales([100, 100, 100]), now).sample).toBe(VALUATION.minSales);
  });
});

describe('integrity flags', () => {
  const base = { price: 100, estimate: 100, pairSales30d: 0, roundTrip: false, buyerAgeMs: 10 * DAY, sellerAgeMs: 10 * DAY };
  it('flags repeat pairs, round trips, outliers and brand-new accounts', () => {
    expect(saleFlags(base)).toEqual([]);
    expect(saleFlags({ ...base, pairSales30d: 2 })).toContain('repeat_pair');
    expect(saleFlags({ ...base, roundTrip: true })).toContain('round_trip');
    expect(saleFlags({ ...base, price: 1000 })).toContain('price_outlier');
    expect(saleFlags({ ...base, buyerAgeMs: 1000 })).toContain('new_account');
  });
});

describe('editions', () => {
  it('formats permanent serial numbers', () => {
    expect(formatSerial(42)).toBe('#0042');
    expect(formatSerial(42, 1000)).toBe('#0042 / 1,000');
    expect(formatSerial(7, 25_000)).toBe('#00007 / 25,000');
    expect(formatSerial(null)).toBeNull();
  });
});
