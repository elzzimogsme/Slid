import 'server-only';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { fail } from './http';
import { loadActor, type Actor } from './effects';
import { feeConfigIn } from './fees';
import { XP } from '@/lib/levels';
import { computeFees, type FeeQuote, type SaleVia } from '@/lib/fees';
import { EXCLUDING_FLAGS, estimateAt, saleFlags, type SaleFlag, type SalePoint } from '@/lib/valuation';
import type { QuestDef } from '@/lib/progression';

const db = () => adminDb();
const DAY = 86_400_000;
/** Sales kept per collectible for valuation and charts (oldest dropped first). */
export const SALES_KEPT = 500;
const HISTORY_KEPT = 50;

export interface OwnerEntry {
  uid: string;
  via: string;
  at: number;
  price?: number;
}

/** The copy's ownership history. Copies pulled before histories existed start from their current owner. */
export function ownerHistory(inv: FirebaseFirestore.DocumentData): OwnerEntry[] {
  if (Array.isArray(inv.history) && inv.history.length) return inv.history as OwnerEntry[];
  return [{ uid: inv.uid, via: inv.acquiredVia ?? 'pack', at: inv.acquiredAt?.toMillis?.() ?? 0 }];
}

/**
 * Moves an inventory doc between owners inside a transaction, records it in the copy's history and keeps stats
 * consistent. The serial number, edition and original owner never change.
 */
export function transferItem(
  tx: FirebaseFirestore.Transaction,
  invRef: FirebaseFirestore.DocumentReference,
  inv: FirebaseFirestore.DocumentData,
  from: Actor,
  to: Actor,
  via: 'market' | 'offer' | 'trade',
  price?: number,
) {
  const now = Timestamp.now();
  const entry: OwnerEntry = { uid: to.uid, via, at: now.toMillis(), ...(price !== undefined ? { price } : {}) };
  const history = [...ownerHistory(inv), entry].slice(-HISTORY_KEPT);
  tx.update(invRef, { uid: to.uid, lock: null, favorite: false, acquiredAt: now, acquiredVia: via === 'offer' ? 'market' : via, previousOwner: from.uid, history });
  from.stat('collectionScore', -inv.score);
  to.stat('collectionScore', inv.score);
  if (!to.discovered[inv.itemId]) {
    to.discovered[inv.itemId] = now;
    to.stat('uniqueItems');
    to.event('collect_unique');
  }
  // Showcases must only contain owned items.
  const showcase: string[] = from.profile.showcase ?? [];
  if (showcase.includes(invRef.id)) from.setProfile({ showcase: showcase.filter((id) => id !== invRef.id) });
}

export const pairKey = (a: string, b: string) => [a, b].sort().join('_');

const toMs = (v: unknown): number => (v && typeof (v as Timestamp).toMillis === 'function' ? (v as Timestamp).toMillis() : typeof v === 'number' ? v : 0);

export function salePoints(doc: FirebaseFirestore.DocumentData | undefined): SalePoint[] {
  return ((doc?.sales ?? []) as { p: number; at: number; x?: boolean }[]).map((s) => ({ price: s.p, at: s.at, excluded: !!s.x }));
}

export interface SaleRequest {
  listingId: string;
  buyerUid: string;
  /** Agreed price in Slid Coins (the asking price for Buy Now, the accepted amount for offers). */
  price: number;
  via: SaleVia;
  offerId?: string;
  /** What the buyer's screen showed. The sale fails instead of charging anything different. */
  expected?: { price: number; buyerTotal?: number };
  quests: QuestDef[];
}

export interface SaleResult {
  transactionId: string;
  coins: number;
  price: number;
  fees: FeeQuote;
  flags: SaleFlag[];
  item: { name: string; image: string; itemId: string };
  sellerUid: string;
  buyer: Actor;
  seller: Actor;
  /** Buyers whose open offers on this listing closed because it sold (notify them after the commit). */
  closedOffers: { id: string; buyerUid: string }[];
}

/**
 * Completes one marketplace sale atomically: payment, fees, ownership transfer, listing status, the sales record,
 * the item's price history and integrity flags. All reads happen before any write. Firestore retries the
 * transaction if anything it read changes, so a listing can never be sold twice and coins never move twice.
 * The caller must call buyer.commit(tx) / seller.commit(tx) after any extra writes of its own.
 */
export async function executeSale(tx: FirebaseFirestore.Transaction, r: SaleRequest): Promise<SaleResult> {
  const lRef = db().collection('marketListings').doc(r.listingId);
  const l = await tx.get(lRef);
  if (!l.exists) throw fail(404, 'not_found', 'Listing not found.');
  const x = l.data()!;
  if (x.status !== 'active') throw fail(409, 'listing_unavailable', 'This listing is no longer available.');
  if (x.sellerUid === r.buyerUid) throw fail(400, 'own_listing', 'You cannot buy your own listing.');
  if (r.via === 'buy' && r.price !== x.price) throw fail(409, 'price_changed', 'The price changed. Please review the listing again.');
  if (r.expected && r.expected.price !== r.price) throw fail(409, 'price_changed', 'The price changed. Please review it again.');
  if (!Number.isInteger(r.price) || r.price < 1) throw fail(400, 'bad_price', 'Invalid price.');

  const invRef = db().collection('inventory').doc(x.inventoryId);
  const [inv, b1, b2, market] = await tx.getAll(
    invRef,
    db().collection('blocks').doc(`${r.buyerUid}_${x.sellerUid}`),
    db().collection('blocks').doc(`${x.sellerUid}_${r.buyerUid}`),
    db().collection('itemMarket').doc(x.itemId),
  );
  const cfg = await feeConfigIn(tx);
  const pair = pairKey(x.sellerUid, r.buyerUid);
  const pairSnap = await tx.get(db().collection('marketTransactions').where('pair', '==', pair).limit(50));
  const offerSnap = await tx.get(db().collection('marketOffers').where('listingId', '==', r.listingId).limit(200));
  const buyer = await loadActor(tx, r.buyerUid, r.quests);
  const seller = await loadActor(tx, x.sellerUid, r.quests);

  if (b1.exists || b2.exists) throw fail(403, 'unavailable', 'You can’t trade with this player.');
  if (!inv.exists || inv.data()!.uid !== x.sellerUid || inv.data()!.lock?.id !== r.listingId) throw fail(409, 'listing_unavailable', 'This collectible is no longer available.');
  if (buyer.user.marketRestricted) throw fail(403, 'market_restricted', 'Your marketplace access is restricted.');
  if (seller.user.marketRestricted) throw fail(409, 'listing_unavailable', 'This listing is no longer available.');

  const fees = computeFees(r.price, { via: r.via, category: x.item?.category }, cfg);
  if (r.expected?.buyerTotal !== undefined && r.expected.buyerTotal !== fees.buyerTotal) {
    throw fail(409, 'fees_changed', 'Marketplace fees changed. Please review the total again.');
  }

  // Integrity signals (for review; flagged sales are left out of valuations).
  const now = Date.now();
  const sales = salePoints(market.data());
  const estimate = estimateAt(sales, now).estimate;
  const pairSales30d = pairSnap.docs.filter((d: FirebaseFirestore.QueryDocumentSnapshot) => toMs(d.data().at) > now - 30 * DAY).length;
  const invData = inv.data()!;
  const roundTrip = ownerHistory(invData).some((h) => h.uid === r.buyerUid && h.at > now - 30 * DAY);
  const flags = saleFlags({
    price: r.price,
    estimate,
    pairSales30d,
    roundTrip,
    buyerAgeMs: now - toMs(buyer.user.createdAt),
    sellerAgeMs: now - toMs(seller.user.createdAt),
  });
  const excluded = flags.some((f) => EXCLUDING_FLAGS.includes(f));

  // ---- writes ----
  const txnRef = db().collection('marketTransactions').doc();
  buyer.addCoins(-fees.buyerTotal, r.via === 'offer' ? 'market_offer_purchase' : 'market_purchase', { listingId: r.listingId, transactionId: txnRef.id, ...(fees.buyerFee ? { buyerFee: fees.buyerFee } : {}) });
  seller.addCoins(fees.sellerProceeds, r.via === 'offer' ? 'market_offer_sale' : 'market_sale', { listingId: r.listingId, transactionId: txnRef.id, fee: fees.sellerFee });
  transferItem(tx, invRef, invData, seller, buyer, r.via === 'offer' ? 'offer' : 'market', r.price);
  const ts = Timestamp.now();
  tx.update(lRef, {
    status: 'sold', buyerUid: r.buyerUid, buyer: { uid: r.buyerUid, username: buyer.username }, soldAt: ts, updatedAt: ts, transactionId: txnRef.id,
    soldPrice: r.price, soldVia: r.via, offerId: r.offerId ?? null,
  });
  tx.set(txnRef, {
    type: 'market', via: r.via, offerId: r.offerId ?? null, listingId: r.listingId, sellerUid: x.sellerUid, buyerUid: r.buyerUid,
    participants: [x.sellerUid, r.buyerUid], pair, inventoryId: x.inventoryId, itemId: x.itemId, item: x.item,
    serial: invData.serial ?? null, askPrice: x.price, price: r.price, fee: fees.sellerFee, feePct: fees.pct, sellerProceeds: fees.sellerProceeds,
    buyerFee: fees.buyerFee, buyerTotal: fees.buyerTotal, estimateBefore: estimate, flags, excluded, at: ts, reviewed: false,
  });
  const md = market.data();
  tx.set(
    db().collection('itemMarket').doc(x.itemId),
    {
      itemId: x.itemId, name: x.item.name, image: x.item.image, rarity: x.item.rarity, category: x.item.category, packId: x.item.packId,
      sales: [...((md?.sales ?? []) as unknown[]), { p: r.price, at: ts.toMillis(), x: excluded, t: txnRef.id }].slice(-SALES_KEPT),
      totalSales: (md?.totalSales ?? 0) + 1, totalVolume: (md?.totalVolume ?? 0) + r.price, lastPrice: r.price, lastAt: ts, updatedAt: ts,
    },
    { merge: true },
  );
  // Every signal is kept on the transaction; a person only needs to look when a sale was left out of the estimate
  // or several signals coincide (a brand-new account on its own is too common to review one by one).
  if (excluded || flags.length >= 2) {
    tx.set(db().collection('suspiciousActivity').doc(`sale_${txnRef.id}`), {
      kind: 'sale', transactionId: txnRef.id, listingId: r.listingId, itemId: x.itemId, itemName: x.item.name, sellerUid: x.sellerUid,
      buyerUid: r.buyerUid, seller: seller.username, buyer: buyer.username, price: r.price, estimate, flags, excluded, status: 'open', at: ts,
    });
  }
  const closedOffers: SaleResult['closedOffers'] = [];
  for (const o of offerSnap.docs) {
    if (o.id === r.offerId || !['pending', 'countered'].includes(o.data().status)) continue;
    tx.update(o.ref, { status: 'closed', closedReason: 'sold', updatedAt: ts, history: FieldValue.arrayUnion({ by: 'system', action: 'closed', at: ts.toMillis() }) });
    closedOffers.push({ id: o.id, buyerUid: o.data().buyerUid });
  }

  buyer.stat('marketPurchases');
  seller.stat('marketSales');
  for (const a of [buyer, seller]) {
    a.event('market_transaction');
    a.addXp(XP.marketTransaction);
  }
  return {
    transactionId: txnRef.id, coins: buyer.coins, price: r.price, fees, flags, item: { name: x.item.name, image: x.item.image, itemId: x.itemId },
    sellerUid: x.sellerUid, buyer, seller, closedOffers,
  };
}
