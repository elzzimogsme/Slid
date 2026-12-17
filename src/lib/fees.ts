/**
 * Marketplace fees, in Slid Coins. Shared by the server (which charges them) and the UI (which shows the exact
 * amounts before anyone confirms). Fees are removed from circulation: Slid Coins have no cash value.
 *
 * - Buy Now sales: `salePct` of the price, or the category's own rate when set.
 * - Sales through an accepted offer or counteroffer: `offerPct` (kept small on purpose).
 * - Every fee is at least `minFee` coins (never more than the price) when its rate is above zero.
 * - `buyerPct` (default 0) is added on top of the price for the buyer, if an admin turns it on.
 */
export interface FeeConfig {
  salePct: number;
  offerPct: number;
  minFee: number;
  buyerPct: number;
  categoryPct: Record<string, number>;
}

export const DEFAULT_FEES: FeeConfig = { salePct: 5, offerPct: 2, minFee: 1, buyerPct: 0, categoryPct: {} };

export const FEE_LIMITS = { pct: { min: 0, max: 15 }, minFee: { min: 0, max: 100 }, buyerPct: { min: 0, max: 5 } } as const;

export type SaleVia = 'buy' | 'offer';

export interface FeeQuote {
  price: number;
  /** Seller commission rate applied, in percent. */
  pct: number;
  sellerFee: number;
  sellerProceeds: number;
  buyerPct: number;
  buyerFee: number;
  /** What the buyer pays in total. */
  buyerTotal: number;
}

export function computeFees(price: number, opts: { via: SaleVia; category?: string }, cfg: FeeConfig = DEFAULT_FEES): FeeQuote {
  const catPct = opts.category !== undefined ? cfg.categoryPct?.[opts.category] : undefined;
  const pct = opts.via === 'offer' ? cfg.offerPct : catPct ?? cfg.salePct;
  const sellerFee = pct > 0 ? Math.min(price, Math.max(cfg.minFee, Math.floor((price * pct) / 100))) : 0;
  const buyerFee = cfg.buyerPct > 0 ? Math.max(cfg.minFee, Math.floor((price * cfg.buyerPct) / 100)) : 0;
  return { price, pct, sellerFee, sellerProceeds: price - sellerFee, buyerPct: cfg.buyerPct, buyerFee, buyerTotal: price + buyerFee };
}

/** Validates an admin edit. Returns a clean config or an error message. */
export function validateFees(input: Partial<FeeConfig>, categories: readonly string[]): { ok: true; config: FeeConfig } | { ok: false; error: string } {
  const pct = (v: unknown, name: string, lim: { min: number; max: number }) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < lim.min || v > lim.max || Math.round(v * 100) !== v * 100) throw new Error(`${name} must be between ${lim.min} and ${lim.max} (up to 2 decimals).`);
    return v;
  };
  try {
    const config: FeeConfig = {
      salePct: pct(input.salePct, 'Buy Now commission', FEE_LIMITS.pct),
      offerPct: pct(input.offerPct, 'Offer commission', FEE_LIMITS.pct),
      minFee: pct(input.minFee, 'Minimum fee', FEE_LIMITS.minFee),
      buyerPct: pct(input.buyerPct, 'Buyer fee', FEE_LIMITS.buyerPct),
      categoryPct: {},
    };
    if (!Number.isInteger(config.minFee)) throw new Error('Minimum fee must be a whole number of coins.');
    for (const [k, v] of Object.entries(input.categoryPct ?? {})) {
      if (!categories.includes(k)) throw new Error(`Unknown category "${k}".`);
      config.categoryPct[k] = pct(v, `${k} commission`, FEE_LIMITS.pct);
    }
    return { ok: true, config };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
