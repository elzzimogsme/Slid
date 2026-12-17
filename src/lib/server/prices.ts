import 'server-only';
import { adminDb } from './admin';
import { salePoints } from './sales';
import { valuate, type Valuation } from '@/lib/valuation';

const db = () => adminDb();

export interface PriceRow {
  itemId: string;
  /** Market estimate from completed sales, capped by the cheapest active listing. null = insufficient data. */
  estimate: number | null;
  floor: number | null;
  lastSale: number | null;
  change24h: number | null;
  change7d: number | null;
  sales7d: number;
  volume7d: number;
  totalSales: number;
}

let cache: { at: number; rows: Map<string, Valuation> } | null = null;

/** Sales-based valuations for every collectible that has sold at least once (floor applied separately). */
async function salesValuations(): Promise<Map<string, Valuation>> {
  if (cache && Date.now() - cache.at < 60_000) return cache.rows;
  const s = await db().collection('itemMarket').limit(2000).get();
  const now = Date.now();
  const rows = new Map<string, Valuation>();
  for (const d of s.docs) rows.set(d.id, valuate(salePoints(d.data()), null, now));
  cache = { at: now, rows };
  return rows;
}
export function invalidatePrices() {
  cache = null;
}

/** Per-item market data for tiles, inventory and sorting. `floors` maps itemId → cheapest active listing. */
export async function priceTable(floors: Map<string, number>): Promise<Map<string, PriceRow>> {
  const vals = await salesValuations();
  const out = new Map<string, PriceRow>();
  const ids = new Set([...vals.keys(), ...floors.keys()]);
  for (const id of ids) {
    const v = vals.get(id);
    const floor = floors.get(id) ?? null;
    const est = v?.salesEstimate ?? null;
    out.set(id, {
      itemId: id,
      estimate: est === null ? null : floor !== null ? Math.min(est, floor) : est,
      floor,
      lastSale: v?.lastSale ?? null,
      change24h: v?.change24h ?? null,
      change7d: v?.change7d ?? null,
      sales7d: v?.sales7d ?? 0,
      volume7d: v?.volume7d ?? 0,
      totalSales: v?.totalSales ?? 0,
    });
  }
  return out;
}

/** Full valuation and the raw sale history for one collectible's page. */
export async function itemMarketData(itemId: string, floor: number | null) {
  const d = await db().collection('itemMarket').doc(itemId).get();
  const sales = salePoints(d.data());
  return { valuation: valuate(sales, floor), sales };
}
