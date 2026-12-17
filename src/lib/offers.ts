/**
 * Offer rules shared by the server (which enforces them) and the UI (which explains them before submitting).
 * Offers are in Slid Coins. Coins are not held while an offer is open: the buyer's balance is checked when the
 * offer is made and again, atomically, when it is accepted.
 */
export const OFFER_TTL_MS = 48 * 3600 * 1000;
/** Offers below this share of the asking price are refused (keeps lowball spam out of sellers' inboxes). */
export const MIN_OFFER_PCT = 30;
export const MAX_OPEN_OFFERS = 20;
/** "Expiring soon" reminder window. */
export const OFFER_REMIND_MS = 6 * 3600 * 1000;

export const OFFER_OPEN = ['pending', 'countered'] as const;
export type OfferStatus = 'pending' | 'countered' | 'completed' | 'rejected' | 'cancelled' | 'expired' | 'closed';

export const OFFER_STATUS_LABEL: Record<OfferStatus, string> = {
  pending: 'Waiting for seller',
  countered: 'Seller countered',
  completed: 'Completed',
  rejected: 'Declined',
  cancelled: 'Withdrawn',
  expired: 'Expired',
  closed: 'Closed',
};

export const minOffer = (ask: number) => Math.max(1, Math.ceil((ask * MIN_OFFER_PCT) / 100));

/** Percent difference from the asking price, one decimal (negative = below asking). */
export const pctVsAsk = (amount: number, ask: number) => (ask > 0 ? Math.round(((amount - ask) / ask) * 1000) / 10 : 0);

/** Validates a buyer's amount. `floor` is their previous amount when raising an offer. */
export function checkOfferAmount(amount: number, ask: number, opts: { floor?: number; ceiling?: number } = {}): string | null {
  if (!Number.isInteger(amount) || amount < 1) return 'Offers are whole Slid Coins.';
  if (amount >= ask) return 'That is the asking price or more. Use Buy Now instead.';
  if (opts.ceiling !== undefined && amount >= opts.ceiling) return 'That meets the seller’s counteroffer. Accept the counteroffer instead.';
  if (amount < minOffer(ask)) return `Offers must be at least ${MIN_OFFER_PCT}% of the asking price (${minOffer(ask).toLocaleString()} coins).`;
  if (opts.floor !== undefined && amount <= opts.floor) return `Your new offer must be higher than ${opts.floor.toLocaleString()} coins.`;
  return null;
}

/** Validates a seller's counteroffer against the buyer's offer and the asking price. */
export function checkCounter(counter: number, offer: number, ask: number): string | null {
  if (!Number.isInteger(counter) || counter < 1) return 'Counteroffers are whole Slid Coins.';
  if (counter <= offer) return 'A counteroffer must be higher than the buyer’s offer. To agree, accept the offer.';
  if (counter > ask) return 'A counteroffer cannot be above your asking price.';
  return null;
}
