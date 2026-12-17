import 'server-only';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { fail, idempotent, rateLimit, requireP2P } from './http';
import { getActiveQuests, getItemIndex } from './catalog';
import { loadActor, notifyUser, recordUniqueEvent } from './effects';
import { executeSale, ownerHistory } from './sales';
import { median } from '@/lib/valuation';
import { getFeeConfig } from './fees';
import { priceTable, type PriceRow } from './prices';
import { checkAlerts } from './alerts';
import { closeOffersIn, invalidateOfferCache, listingOffers, openOfferIndex } from './offers';
import { getProfiles, isBlockedEither, listingCard, mini, resolveUser } from './social';
import { moderateText } from '@/lib/moderation';
import { XP } from '@/lib/levels';
import { RARITY_META, isRarity, rarityRank } from '@/lib/rarity';
import { CATEGORIES } from '@/lib/catalog';
import { dayKey } from '@/lib/time';
import { reputationBadge, reputationPoints } from '@/lib/progression';

const db = () => adminDb();
import { MARKET_FEE_PCT, MAX_ACTIVE_LISTINGS, MAX_PRICE } from '@/lib/limits';
export { MARKET_FEE_PCT, MAX_ACTIVE_LISTINGS, MAX_PRICE };

function cleanTags(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.map((t) => String(t).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20)).filter((t) => t.length >= 2))].slice(0, 6);
}
function cleanWanted(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const allowed = new Set<string>([...Object.keys(RARITY_META), ...CATEGORIES.map((c) => c.toLowerCase()), 'any']);
  return [...new Set(v.map((x) => String(x).toLowerCase()))].filter((x) => allowed.has(x)).slice(0, 8);
}

export { transferItem } from './sales';

export async function createListing(
  uid: string,
  input: { inventoryId: string; price: number; description?: string; wanted?: string[]; tags?: string[] },
  requestId: string,
) {
  await rateLimit(`listing:${uid}`, 30, 3600, 'You have created a lot of listings. Try again later.');
  if (!Number.isInteger(input.price) || input.price < 1 || input.price > MAX_PRICE) throw fail(400, 'bad_price', `Price must be between 1 and ${MAX_PRICE.toLocaleString()} Slid Coins.`);
  let description = '';
  if (input.description?.trim()) {
    const m = moderateText(input.description, { max: 500, allowNewlines: true });
    if (!m.ok) throw fail(400, 'description_blocked', m.reason);
    description = m.text;
  }
  const quests = await getActiveQuests();
  const result = await db().runTransaction(async (tx) => {
    const idem = await idempotent<{ id: string }>(tx, uid, requestId, 'listing');
    const invRef = db().collection('inventory').doc(input.inventoryId);
    const inv = await tx.get(invRef);
    const active = await tx.get(db().collection('marketListings').where('sellerUid', '==', uid).where('status', 'in', ['active', 'paused']).limit(MAX_ACTIVE_LISTINGS + 1));
    const actor = await loadActor(tx, uid, quests);
    if (idem.previous) return idem.previous;
    if (actor.user.marketRestricted) throw fail(403, 'market_restricted', 'Your marketplace access is restricted. Contact support.');
    if (!inv.exists || inv.data()!.uid !== uid) throw fail(403, 'not_owner', 'You can only list collectibles you own.');
    if (inv.data()!.lock) throw fail(409, 'item_locked', 'This collectible is already listed or part of a pending trade.');
    if (active.size >= MAX_ACTIVE_LISTINGS) throw fail(429, 'too_many_listings', `You can have up to ${MAX_ACTIVE_LISTINGS} active listings.`);
    const x = inv.data()!;
    const ref = db().collection('marketListings').doc();
    const now = Timestamp.now();
    tx.set(ref, {
      sellerUid: uid,
      seller: { uid, username: actor.username, avatar: actor.profile.avatar ?? null, slidId: actor.profile.slidId, level: actor.profile.level ?? 0 },
      inventoryId: invRef.id,
      itemId: x.itemId,
      item: {
        itemId: x.itemId, name: x.name, variant: x.variant ?? null, image: x.image, rarity: x.rarity, packId: x.packId, packName: x.packName, category: x.category, score: x.score, units: x.units,
        serial: x.serial ?? null, edition: x.edition ?? 'standard', maxSupply: x.maxSupply ?? null,
      },
      nameLower: String(x.name).toLowerCase(),
      price: input.price,
      description,
      wanted: cleanWanted(input.wanted),
      tags: cleanTags(input.tags),
      status: 'active',
      favorites: 0,
      views: 0,
      createdAt: now,
      updatedAt: now,
    });
    tx.update(invRef, { lock: { type: 'listing', id: ref.id } });
    actor.event('create_listing');
    actor.addXp(XP.listingCreated);
    actor.post({ type: 'listing', text: `listed ${x.name}`, image: x.image, rarity: x.rarity, link: `/market/listing/${ref.id}` });
    actor.commit(tx);
    const res = { id: ref.id };
    idem.save(res);
    return res;
  });
  // Wishlist alerts: tell players who want this collectible (sellers only ever see a count).
  void notifyWishlisters(uid, result.id).catch((e) => console.warn('wishlist notify failed', e));
  void runAlerts(result.id).catch((e) => console.warn('price alerts failed', e));
  return result;
}

async function runAlerts(listingId: string) {
  const l = await db().collection('marketListings').doc(listingId).get();
  if (!l.exists || l.data()!.status !== 'active') return;
  const x = l.data()!;
  await checkAlerts({ id: listingId, itemId: x.itemId, price: x.price, sellerUid: x.sellerUid, name: x.item.name, image: x.item.image });
}

async function notifyWishlisters(sellerUid: string, listingId: string) {
  const l = await db().collection('marketListings').doc(listingId).get();
  if (!l.exists) return;
  const x = l.data()!;
  const wl = await db().collection('wishlists').where('itemId', '==', x.itemId).limit(200).get();
  await Promise.all(
    wl.docs
      .map((d) => d.data().uid as string)
      .filter((u) => u !== sellerUid)
      .map((u) =>
        notifyUser(u, { type: 'wishlist', title: 'Wishlist item listed', body: `${x.item.name} was just listed for ${x.price.toLocaleString()} coins.`, link: `/market/listing/${listingId}`, image: x.item.image, collapseKey: `wl_${listingId}` }),
      ),
  );
}

export async function updateListing(uid: string, listingId: string, input: { price?: number; description?: string; tags?: string[]; wanted?: string[]; status?: 'active' | 'paused' | 'cancelled' }) {
  const ref = db().collection('marketListings').doc(listingId);
  const out = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const offers = input.status === 'cancelled' ? await tx.get(db().collection('marketOffers').where('listingId', '==', listingId).limit(200)) : null;
    let closed: { id: string; buyerUid: string }[] = [];
    if (!s.exists || s.data()!.sellerUid !== uid) throw fail(404, 'not_found', 'Listing not found.');
    const x = s.data()!;
    if (!['active', 'paused'].includes(x.status)) throw fail(409, 'listing_closed', 'This listing is closed.');
    const patch: Record<string, unknown> = { updatedAt: Timestamp.now() };
    if (input.price !== undefined) {
      if (!Number.isInteger(input.price) || input.price < 1 || input.price > MAX_PRICE) throw fail(400, 'bad_price', 'Invalid price.');
      patch.price = input.price;
    }
    if (input.description !== undefined) {
      if (input.description.trim()) {
        const m = moderateText(input.description, { max: 500, allowNewlines: true });
        if (!m.ok) throw fail(400, 'description_blocked', m.reason);
        patch.description = m.text;
      } else patch.description = '';
    }
    if (input.tags !== undefined) patch.tags = cleanTags(input.tags);
    if (input.wanted !== undefined) patch.wanted = cleanWanted(input.wanted);
    if (input.status) {
      patch.status = input.status;
      if (input.status === 'cancelled') {
        const invRef = db().collection('inventory').doc(x.inventoryId);
        const inv = await tx.get(invRef);
        if (inv.exists && inv.data()!.lock?.id === listingId) tx.update(invRef, { lock: null });
        patch.closedAt = Timestamp.now();
        if (offers) closed = closeOffersIn(tx, offers, 'listing_cancelled');
      }
    }
    tx.update(ref, patch);
    return { res: { id: listingId, ...('status' in patch ? { status: patch.status } : {}) }, closed, name: x.item.name as string };
  });
  if (input.price !== undefined || input.status === 'active') void runAlerts(listingId).catch(() => {});
  if (out.closed.length) {
    invalidateOfferCache();
    await Promise.all(
      out.closed.map((o) =>
        notifyUser(o.buyerUid, { type: 'offer_closed', title: 'Offer closed', body: `The seller cancelled the ${out.name} listing, so your offer closed. No coins were taken.`, link: '/market/mine?tab=offers', collapseKey: `offer_${o.id}` }).catch(() => {}),
      ),
    );
  }
  return out.res;
}

export async function purchaseListing(buyerUid: string, listingId: string, expectedPrice: number, requestId: string, expectedTotal?: number) {
  requireP2P();
  await rateLimit(`buy:${buyerUid}`, 20, 3600);
  const quests = await getActiveQuests();
  const result = await db().runTransaction(async (tx) => {
    const idem = await idempotent<{ transactionId: string; coins: number; price: number; fee: number; buyerTotal: number }>(tx, buyerUid, requestId, 'purchase');
    if (idem.previous) return { ...idem.previous, closedOffers: [] as { id: string; buyerUid: string }[], itemName: '' };
    const s = await executeSale(tx, { listingId, buyerUid, price: expectedPrice, via: 'buy', expected: { price: expectedPrice, buyerTotal: expectedTotal }, quests });
    const { buyer, seller, fees } = s;
    buyer.notify({ type: 'purchase', title: 'Purchase complete', body: `${s.item.name} is now in your inventory.`, link: '/inventory', image: s.item.image });
    seller.notify({ type: 'sale', title: 'Your listing sold', body: `${buyer.username} bought ${s.item.name} for ${s.price.toLocaleString()} coins (−${fees.sellerFee} fee).`, link: '/market/mine?tab=sales', image: s.item.image });
    buyer.commit(tx);
    seller.commit(tx);
    const res = { transactionId: s.transactionId, coins: buyer.coins, price: s.price, fee: fees.sellerFee, buyerTotal: fees.buyerTotal };
    idem.save(res);
    return { ...res, closedOffers: s.closedOffers, itemName: s.item.name };
  });
  await notifyClosedOffers(result.closedOffers, result.itemName);
  const { closedOffers: _c, itemName: _n, ...out } = result;
  return out;
}

/** Offers on a listing that sold to someone else close; their buyers hear about it once. */
export async function notifyClosedOffers(closed: { id: string; buyerUid: string }[], itemName: string) {
  await Promise.all(
    closed.map((o) =>
      notifyUser(o.buyerUid, { type: 'offer_closed', title: 'Offer closed', body: `${itemName} sold to another collector, so your offer closed. No coins were taken.`, link: '/market/mine?tab=offers', collapseKey: `offer_${o.id}` }).catch(() => {}),
    ),
  );
}

export async function reviewSeller(uid: string, transactionId: string, rating: number, text: string) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw fail(400, 'bad_rating', 'Rating must be 1–5.');
  let clean = '';
  if (text.trim()) {
    const m = moderateText(text, { max: 300 });
    if (!m.ok) throw fail(400, 'review_blocked', m.reason);
    clean = m.text;
  }
  return db().runTransaction(async (tx) => {
    const tRef = db().collection('marketTransactions').doc(transactionId);
    const t = await tx.get(tRef);
    const me = await tx.get(db().collection('profiles').doc(uid));
    if (!t.exists || t.data()!.buyerUid !== uid) throw fail(404, 'not_found', 'Transaction not found.');
    if (t.data()!.reviewed) throw fail(409, 'already_reviewed', 'You already reviewed this purchase.');
    const now = Timestamp.now();
    tx.set(db().collection('reviews').doc(transactionId), { sellerUid: t.data()!.sellerUid, buyerUid: uid, buyerUsername: me.data()!.username, rating, text: clean, itemName: t.data()!.item.name, at: now });
    tx.update(tRef, { reviewed: true });
    tx.set(db().collection('profiles').doc(t.data()!.sellerUid), { reputation: { reviewSum: FieldValue.increment(rating), reviewCount: FieldValue.increment(1) } }, { merge: true });
    return { ok: true };
  });
}

export async function toggleListingFavorite(uid: string, listingId: string, fav: boolean) {
  await rateLimit(`fav:${uid}`, 60, 60);
  const lRef = db().collection('marketListings').doc(listingId);
  const fRef = db().collection('favorites').doc(`${uid}_${listingId}`);
  const res = await db().runTransaction(async (tx) => {
    const [l, f] = await tx.getAll(lRef, fRef);
    if (!l.exists) throw fail(404, 'not_found', 'Listing not found.');
    if (fav === f.exists) return { changed: false, seller: l.data()!.sellerUid as string, name: l.data()!.item.name as string };
    if (fav) tx.set(fRef, { uid, listingId, at: Timestamp.now() });
    else tx.delete(fRef);
    tx.update(lRef, { favorites: FieldValue.increment(fav ? 1 : -1) });
    return { changed: true, seller: l.data()!.sellerUid as string, name: l.data()!.item.name as string };
  });
  if (res.changed && fav && res.seller !== uid) {
    await notifyUser(res.seller, { type: 'listing_favorite', title: 'Listing favorited', body: `Someone favorited your ${res.name} listing.`, link: `/market/listing/${listingId}`, collapseKey: `lfav_${listingId}` });
  }
  return { favorite: fav };
}

export async function setWishlist(uid: string, itemId: string, wanted: boolean) {
  const items = await getItemIndex();
  const it = items.get(itemId);
  if (!it) throw fail(404, 'not_found', 'Unknown collectible.');
  const ref = db().collection('wishlists').doc(`${uid}_${itemId}`);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (wanted === s.exists) return;
    if (wanted) tx.set(ref, { uid, itemId, name: it.name, image: it.image, rarity: it.rarity, packId: it.packId, at: Timestamp.now() });
    else tx.delete(ref);
    tx.set(db().collection('items').doc(itemId), { wanted: FieldValue.increment(wanted ? 1 : -1) }, { merge: true });
  });
  return { wanted };
}

export async function getWishlist(viewer: string | null, username?: string) {
  let uid = viewer;
  if (username) {
    uid = await resolveUser(username);
    if (!uid) throw fail(404, 'user_not_found', 'Player not found.');
    if (uid !== viewer) {
      const p = await db().collection('profiles').doc(uid).get();
      if (p.data()?.privacy?.wishlist === 'private') throw fail(403, 'wishlist_private', 'This wishlist is private.');
    }
  }
  if (!uid) throw fail(401, 'not_signed_in', 'Sign in to continue.');
  const s = await db().collection('wishlists').where('uid', '==', uid).limit(200).get();
  const itemIds = s.docs.map((d) => d.data().itemId as string);
  const counts = itemIds.length ? await db().getAll(...itemIds.map((i) => db().collection('items').doc(i))) : [];
  const listings = await activeListings();
  return s.docs.map((d, i) => ({
    itemId: d.data().itemId, name: d.data().name, image: d.data().image, rarity: d.data().rarity, packId: d.data().packId,
    at: d.data().at.toMillis(), wantedBy: counts[i]?.data()?.wanted ?? 1,
    listings: listings.filter((l) => l.item.itemId === d.data().itemId).length,
  }));
}

let activeCache: { at: number; rows: ReturnType<typeof listingCard>[] } | null = null;
async function activeListings(): Promise<ReturnType<typeof listingCard>[]> {
  if (activeCache && Date.now() - activeCache.at < 5000) return activeCache.rows;
  const s = await db().collection('marketListings').where('status', '==', 'active').orderBy('createdAt', 'desc').limit(500).get();
  const rows = s.docs.map(listingCard);
  activeCache = { at: Date.now(), rows };
  return rows;
}
export function invalidateMarketCache() {
  activeCache = null;
}

export interface MarketQuery {
  q?: string;
  rarity?: string[];
  category?: string;
  packId?: string;
  seller?: string;
  edition?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: 'newest' | 'cheapest' | 'priciest' | 'popular' | 'score' | 'rarity' | 'volume' | 'rising' | 'falling' | 'value';
  page?: number;
}

type Card = ReturnType<typeof listingCard>;
export type MarketCard = Card & { market: { estimate: number | null; change7d: number | null; sales7d: number; lastSale: number | null }; offers: { count: number; highest: number } | null };

/** Adds live market data (estimate, 7-day movement, open offers) to listing cards. */
async function enrich(rows: Card[]): Promise<MarketCard[]> {
  const [table, offers] = await Promise.all([marketTable(), openOfferIndex()]);
  return rows.map((r) => {
    const p = table.get(r.item.itemId);
    return { ...r, market: { estimate: p?.estimate ?? null, change7d: p?.change7d ?? null, sales7d: p?.sales7d ?? 0, lastSale: p?.lastSale ?? null }, offers: offers.get(r.id) ?? null };
  });
}

/** Price table for every collectible, with floors taken from the active listings. */
export async function marketTable() {
  const rows = await activeListings();
  const floors = new Map<string, number>();
  for (const r of rows) if (!floors.has(r.item.itemId) || r.price < floors.get(r.item.itemId)!) floors.set(r.item.itemId, r.price);
  return priceTable(floors);
}

/** Search active listings (in-memory filtering over the newest 500; see README → Known limitations). */
export async function searchListings(viewer: string | null, query: MarketQuery) {
  let rows = await activeListings();
  const bl = viewer ? await (await import('./social')).blockedSet(viewer) : new Set<string>();
  rows = rows.filter((r) => !bl.has(r.sellerUid));
  if (query.q) {
    const terms = query.q.toLowerCase().split(/\s+/).filter(Boolean);
    rows = rows.filter((r) => {
      const hay = `${r.item.name} ${r.item.variant ?? ''} ${r.item.packName} ${r.item.category} ${r.item.rarity} ${r.seller.username} ${(r.tags ?? []).join(' ')}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }
  if (query.rarity?.length) rows = rows.filter((r) => query.rarity!.includes(r.item.rarity));
  if (query.category) rows = rows.filter((r) => r.item.category.toLowerCase() === query.category!.toLowerCase());
  if (query.packId) rows = rows.filter((r) => r.item.packId === query.packId);
  if (query.edition) rows = rows.filter((r) => (r.item.edition ?? 'standard') === query.edition);
  if (query.seller) rows = rows.filter((r) => r.seller.username.toLowerCase() === query.seller!.toLowerCase().replace(/^@/, ''));
  if (query.minPrice !== undefined) rows = rows.filter((r) => r.price >= query.minPrice!);
  if (query.maxPrice !== undefined) rows = rows.filter((r) => r.price <= query.maxPrice!);
  const cards = await enrich(rows);
  const chg = (c: MarketCard) => c.market.change7d;
  const sorters: Record<string, (a: MarketCard, b: MarketCard) => number> = {
    newest: (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0),
    cheapest: (a, b) => a.price - b.price,
    priciest: (a, b) => b.price - a.price,
    popular: (a, b) => b.favorites - a.favorites || b.views - a.views,
    score: (a, b) => b.item.score - a.item.score,
    rarity: (a, b) => (isRarity(b.item.rarity) ? rarityRank(b.item.rarity) : 0) - (isRarity(a.item.rarity) ? rarityRank(a.item.rarity) : 0),
    volume: (a, b) => b.market.sales7d - a.market.sales7d || (b.createdAt ?? 0) - (a.createdAt ?? 0),
    // Items without enough sales data sort last rather than being treated as 0%.
    rising: (a, b) => (chg(b) ?? -Infinity) - (chg(a) ?? -Infinity),
    falling: (a, b) => (chg(a) ?? Infinity) - (chg(b) ?? Infinity),
    value: (a, b) => (b.market.estimate ?? -1) - (a.market.estimate ?? -1) || b.price - a.price,
  };
  const sorted = [...cards].sort(sorters[query.sort ?? 'newest'] ?? sorters.newest);
  const page = Math.max(0, query.page ?? 0);
  return { total: sorted.length, listings: sorted.slice(page * 24, page * 24 + 24), page, pages: Math.ceil(sorted.length / 24) };
}

export async function marketHome(viewer: string | null) {
  const base = await activeListings();
  if (viewer) await recordUniqueEvent(viewer, 'visit_marketplace', dayKey()).catch(() => {});
  const bl = viewer ? await (await import('./social')).blockedSet(viewer) : new Set<string>();
  const rows = await enrich(base.filter((r) => !bl.has(r.sellerUid)));
  const [sold, wantedItems, sellers, wishlist, table] = await Promise.all([
    db().collection('marketListings').where('status', '==', 'sold').orderBy('soldAt', 'desc').limit(8).get(),
    db().collection('items').orderBy('wanted', 'desc').limit(8).get(),
    db().collection('profiles').orderBy('stats.marketSales', 'desc').limit(6).get(),
    viewer ? db().collection('wishlists').where('uid', '==', viewer).limit(50).get() : null,
    marketTable(),
  ]);
  const wantedIds = new Set(wishlist?.docs.map((d) => d.data().itemId) ?? []);
  const byCat = new Map<string, number>();
  for (const r of rows) byCat.set(r.item.category, (byCat.get(r.item.category) ?? 0) + 1);
  const sellerProfiles = sellers.docs.filter((d) => (d.data().stats?.marketSales ?? 0) > 0 && d.data().username !== 'deleted_user');
  // One tile per collectible for the item-level sections (the cheapest listing represents it).
  const cheapestPer = new Map<string, MarketCard>();
  for (const r of rows) if (!cheapestPer.has(r.item.itemId) || r.price < cheapestPer.get(r.item.itemId)!.price) cheapestPer.set(r.item.itemId, r);
  const perItem = [...cheapestPer.values()];
  const movers = perItem.filter((r) => r.market.change7d !== null && r.market.change7d !== 0).sort((a, b) => Math.abs(b.market.change7d!) - Math.abs(a.market.change7d!));
  const traded = [...table.values()].filter((p) => p.sales7d > 0).sort((a, b) => b.sales7d - a.sales7d || b.volume7d - a.volume7d);
  const day = 86_400_000;
  return {
    totals: { active: rows.length, sellers: new Set(rows.map((r) => r.sellerUid)).size, sales7d: traded.reduce((a, p) => a + p.sales7d, 0), volume7d: traded.reduce((a, p) => a + p.volume7d, 0) },
    categories: CATEGORIES.map((c) => ({ name: c, count: byCat.get(c) ?? 0 })),
    featured: [...rows].sort((a, b) => b.favorites - a.favorites || b.item.score - a.item.score).slice(0, 8),
    recent: rows.slice(0, 12),
    newToday: rows.filter((r) => (r.createdAt ?? 0) > Date.now() - day).length,
    trending: [...rows].sort((a, b) => b.views - a.views).slice(0, 8),
    hotOffers: rows.filter((r) => r.offers).sort((a, b) => b.offers!.count - a.offers!.count || b.offers!.highest - a.offers!.highest).slice(0, 8),
    movers: movers.slice(0, 8),
    mostTraded: traded.slice(0, 8).map((p) => ({ ...p, listing: cheapestPer.get(p.itemId) ?? null, ...itemFacts(p.itemId, rows, sold.docs) })).filter((p) => p.name),
    highestValue: perItem.filter((r) => r.market.estimate !== null).sort((a, b) => b.market.estimate! - a.market.estimate!).slice(0, 8),
    recommended: rows.filter((r) => wantedIds.has(r.item.itemId) && r.sellerUid !== viewer).slice(0, 8),
    recentlySold: sold.docs.map(listingCard),
    mostWanted: wantedItems.docs.filter((d) => (d.data().wanted ?? 0) > 0).map((d) => ({ itemId: d.id, name: d.data().name, image: d.data().image, rarity: d.data().rarity, wanted: d.data().wanted, listings: rows.filter((r) => r.item.itemId === d.id).length })),
    popularSellers: sellerProfiles.map((d) => {
      const p = d.data();
      const points = reputationPoints({ tradesCompleted: p.stats?.tradesCompleted ?? 0, marketSales: p.stats?.marketSales ?? 0, marketPurchases: p.stats?.marketPurchases ?? 0, ...(p.reputation ?? {}) });
      return { uid: d.id, username: p.username, avatar: p.avatar ?? null, level: p.level ?? 0, sales: p.stats?.marketSales ?? 0, rating: p.reputation?.reviewCount ? p.reputation.reviewSum / p.reputation.reviewCount : null, badge: reputationBadge(points).label };
    }),
  };
}

function itemFacts(itemId: string, rows: MarketCard[], sold: FirebaseFirestore.QueryDocumentSnapshot[]) {
  const r = rows.find((x) => x.item.itemId === itemId)?.item ?? sold.find((d) => d.data().itemId === itemId)?.data().item;
  return r ? { name: r.name as string, image: r.image as string, rarity: r.rarity as string } : { name: '', image: '', rarity: 'common' };
}

/** Per-item prices for inventory values and tiles. */
export async function marketPrices(itemIds?: string[]) {
  const t = await marketTable();
  const want = itemIds?.length ? new Set(itemIds) : null;
  const out: Record<string, PriceRow> = {};
  for (const [id, p] of t) if (!want || want.has(id)) out[id] = p;
  return out;
}

export async function listingDetail(viewer: string | null, listingId: string) {
  const ref = db().collection('marketListings').doc(listingId);
  const s = await ref.get();
  if (!s.exists || s.data()!.status === 'removed') throw fail(404, 'not_found', 'Listing not found.');
  const x = s.data()!;
  if (viewer && viewer !== x.sellerUid && (await isBlockedEither(viewer, x.sellerUid))) throw fail(404, 'not_found', 'Listing not found.');
  if (viewer && viewer !== x.sellerUid && x.status === 'active') {
    const day = dayKey();
    const viewRef = db().collection('eventDedupe').doc(`${viewer}_view_${listingId}_${day}`);
    const fresh = await db().runTransaction(async (tx) => {
      const v = await tx.get(viewRef);
      if (v.exists) return false;
      tx.set(viewRef, { at: Timestamp.now() });
      tx.update(ref, { views: FieldValue.increment(1) });
      return true;
    });
    if (fresh) await recordUniqueEvent(viewer, 'view_listing', `${listingId}_${day}`, 'listingsViewed').catch(() => {});
  }
  const [profiles, itemDoc, fav, similar, fees, inv] = await Promise.all([
    getProfiles([x.sellerUid]),
    db().collection('items').doc(x.itemId).get(),
    viewer ? db().collection('favorites').doc(`${viewer}_${listingId}`).get() : null,
    activeListings(),
    getFeeConfig(),
    db().collection('inventory').doc(x.inventoryId).get(),
  ]);
  const seller = profiles.get(x.sellerUid);
  const st = seller?.stats;
  const points = st ? reputationPoints({ tradesCompleted: st.tradesCompleted, marketSales: st.marketSales, marketPurchases: st.marketPurchases, ...seller!.reputation }) : 0;
  const wished = viewer ? await db().collection('wishlists').doc(`${viewer}_${x.itemId}`).get() : null;
  return {
    listing: { ...listingCard(s), description: x.description, wanted: x.wanted ?? [], buyer: x.buyer ?? null, transactionId: x.status === 'sold' && (viewer === x.buyerUid || viewer === x.sellerUid) ? x.transactionId : null },
    seller: seller
      ? {
          ...mini(seller)!,
          joined: seller.createdAt,
          sales: st!.marketSales,
          trades: st!.tradesCompleted,
          rating: seller.reputation.reviewCount ? seller.reputation.reviewSum / seller.reputation.reviewCount : null,
          reviews: seller.reputation.reviewCount,
          reputation: points,
          badge: reputationBadge(points).label,
        }
      : null,
    wantedBy: itemDoc.data()?.wanted ?? 0,
    favorited: !!fav?.exists,
    wishlisted: !!wished?.exists,
    isOwner: viewer === x.sellerUid,
    similar: similar.filter((r) => r.id !== listingId && (r.item.itemId === x.itemId || r.item.packId === x.item.packId)).slice(0, 6),
    feePct: fees.salePct,
    fees,
    copy: copyFacts(inv),
    market: (await marketPrices([x.itemId]))[x.itemId] ?? null,
    offers: await listingOffers(viewer, listingId, x.sellerUid),
  };
}

/** Public facts about the listed copy: serial, edition and an anonymous ownership timeline (no usernames). */
function copyFacts(inv: FirebaseFirestore.DocumentSnapshot) {
  if (!inv.exists) return null;
  const x = inv.data()!;
  return {
    serial: x.serial ?? null,
    edition: x.edition ?? 'standard',
    maxSupply: x.maxSupply ?? null,
    history: ownerHistory(x).map((h) => ({ via: h.via, at: h.at, price: h.price ?? null })),
  };
}

export async function myListings(uid: string) {
  const [s, txns, favs, offerData] = await Promise.all([
    db().collection('marketListings').where('sellerUid', '==', uid).orderBy('createdAt', 'desc').limit(200).get(),
    db().collection('marketTransactions').where('participants', 'array-contains', uid).orderBy('at', 'desc').limit(500).get(),
    db().collection('favorites').where('uid', '==', uid).limit(100).get(),
    (await import('./offers')).myOffers(uid),
  ]);
  const favListings = favs.docs.length ? await db().getAll(...favs.docs.map((f) => db().collection('marketListings').doc(f.data().listingId))) : [];
  const transactions = txns.docs.map((d) => {
    const t = d.data();
    const role = t.buyerUid === uid ? 'buyer' : 'seller';
    return {
      id: d.id, role, item: t.item, price: t.price, fee: t.fee, via: (t.via as string) ?? 'buy', serial: t.serial ?? null,
      buyerTotal: t.buyerTotal ?? t.price, proceeds: t.sellerProceeds ?? t.price - t.fee, at: t.at.toMillis(), reviewed: !!t.reviewed, listingId: t.listingId,
    };
  });
  const sales = transactions.filter((t) => t.role === 'seller');
  const buys = transactions.filter((t) => t.role === 'buyer');
  const listings = s.docs.map((d) => ({ ...listingCard(d), description: d.data().description }));
  const sold = listings.filter((l) => l.status === 'sold' && l.soldAt && l.createdAt);
  const active = listings.filter((l) => l.status === 'active');
  const isOpen = (st: string) => st === 'pending' || st === 'countered';
  return {
    listings: await enrich(listings),
    transactions: transactions.slice(0, 100),
    favorites: favListings.filter((d) => d.exists).map(listingCard),
    offers: offerData,
    seller: {
      active: active.length,
      paused: listings.filter((l) => l.status === 'paused').length,
      views: active.reduce((a, l) => a + l.views, 0),
      favorites: active.reduce((a, l) => a + l.favorites, 0),
      sales: sales.length,
      revenue: sales.reduce((a, t) => a + t.proceeds, 0),
      feesPaid: sales.reduce((a, t) => a + t.fee, 0),
      averageSale: sales.length ? Math.round(sales.reduce((a, t) => a + t.price, 0) / sales.length) : null,
      medianHoursToSell: sold.length ? Math.round((median(sold.map((l) => (l.soldAt! - l.createdAt!) / 3600_000)) ?? 0) * 10) / 10 : null,
      offersWaiting: offerData.received.filter((o) => o.status === 'pending' && o.expiresAt > Date.now()).length,
      viaOffers: sales.filter((t) => t.via === 'offer').length,
    },
    buyer: {
      purchases: buys.length,
      spent: buys.reduce((a, t) => a + t.buyerTotal, 0),
      openOffers: offerData.made.filter((o) => isOpen(o.status)).length,
      countersWaiting: offerData.made.filter((o) => o.status === 'countered').length,
      favorites: favs.size,
    },
  };
}

export async function savedSearches(uid: string) {
  const s = await db().collection('savedSearches').where('uid', '==', uid).limit(20).get();
  return s.docs.map((d) => ({ id: d.id, name: d.data().name, query: d.data().query, at: d.data().at.toMillis() }));
}
export async function saveSearch(uid: string, name: string, query: Record<string, unknown>) {
  const existing = await db().collection('savedSearches').where('uid', '==', uid).count().get();
  if (existing.data().count >= 10) throw fail(429, 'too_many', 'You can save up to 10 searches.');
  const m = moderateText(name || 'Saved search', { max: 40 });
  if (!m.ok) throw fail(400, 'bad_name', m.reason);
  const ref = await db().collection('savedSearches').add({ uid, name: m.text, query, at: Timestamp.now() });
  return { id: ref.id };
}
export async function deleteSavedSearch(uid: string, id: string) {
  const ref = db().collection('savedSearches').doc(id);
  const s = await ref.get();
  if (!s.exists || s.data()!.uid !== uid) throw fail(404, 'not_found', 'Not found.');
  await ref.delete();
  return { ok: true };
}
