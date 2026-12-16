import 'server-only';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { fail, idempotent, rateLimit, requireP2P } from './http';
import { getActiveQuests, getItemIndex } from './catalog';
import { loadActor, notifyUser, recordUniqueEvent, type Actor } from './effects';
import { getProfiles, isBlockedEither, listingCard, mini, resolveUser } from './social';
import { moderateText } from '@/lib/moderation';
import { XP } from '@/lib/levels';
import { RARITY_META, isRarity, rarityRank } from '@/lib/rarity';
import { CATEGORIES } from '@/lib/catalog';
import { dayKey } from '@/lib/time';
import { reputationBadge, reputationPoints } from '@/lib/progression';

const db = () => adminDb();
export const MARKET_FEE_PCT = 5; // coin sink, shown in the UI
export const MAX_PRICE = 1_000_000;
export const MAX_ACTIVE_LISTINGS = 25;

function cleanTags(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.map((t) => String(t).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20)).filter((t) => t.length >= 2))].slice(0, 6);
}
function cleanWanted(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const allowed = new Set<string>([...Object.keys(RARITY_META), ...CATEGORIES.map((c) => c.toLowerCase()), 'any']);
  return [...new Set(v.map((x) => String(x).toLowerCase()))].filter((x) => allowed.has(x)).slice(0, 8);
}

/** Moves an inventory doc between owners inside a transaction and keeps stats consistent. */
export function transferItem(tx: FirebaseFirestore.Transaction, invRef: FirebaseFirestore.DocumentReference, inv: FirebaseFirestore.DocumentData, from: Actor, to: Actor, via: 'market' | 'trade') {
  const now = Timestamp.now();
  tx.update(invRef, { uid: to.uid, lock: null, favorite: false, acquiredAt: now, acquiredVia: via, previousOwner: from.uid });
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

export async function createListing(
  uid: string,
  input: { inventoryId: string; price: number; description?: string; wanted?: string[]; tags?: string[] },
  requestId: string,
) {
  await rateLimit(`listing:${uid}`, 10, 3600, 'You have created a lot of listings. Try again later.');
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
      item: { itemId: x.itemId, name: x.name, variant: x.variant ?? null, image: x.image, rarity: x.rarity, packId: x.packId, packName: x.packName, category: x.category, score: x.score, units: x.units },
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
    actor.post({ type: 'listing', text: `listed ${x.name}`, image: x.image, rarity: x.rarity, link: `/marketplace/${ref.id}` });
    actor.commit(tx);
    const res = { id: ref.id };
    idem.save(res);
    return res;
  });
  // Wishlist alerts: tell players who want this collectible (sellers only ever see a count).
  void notifyWishlisters(uid, result.id).catch((e) => console.warn('wishlist notify failed', e));
  return result;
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
        notifyUser(u, { type: 'wishlist', title: 'Wishlist item listed', body: `${x.item.name} was just listed for ${x.price.toLocaleString()} coins.`, link: `/marketplace/${listingId}`, image: x.item.image, collapseKey: `wl_${listingId}` }),
      ),
  );
}

export async function updateListing(uid: string, listingId: string, input: { price?: number; description?: string; tags?: string[]; wanted?: string[]; status?: 'active' | 'paused' | 'cancelled' }) {
  const ref = db().collection('marketListings').doc(listingId);
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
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
      }
    }
    tx.update(ref, patch);
    return { id: listingId, ...('status' in patch ? { status: patch.status } : {}) };
  });
}

export async function purchaseListing(buyerUid: string, listingId: string, expectedPrice: number, requestId: string) {
  requireP2P();
  await rateLimit(`buy:${buyerUid}`, 20, 3600);
  const quests = await getActiveQuests();
  const result = await db().runTransaction(async (tx) => {
    const idem = await idempotent<{ transactionId: string; coins: number }>(tx, buyerUid, requestId, 'purchase');
    const lRef = db().collection('marketListings').doc(listingId);
    const l = await tx.get(lRef);
    if (idem.previous) return idem.previous;
    if (!l.exists) throw fail(404, 'not_found', 'Listing not found.');
    const x = l.data()!;
    if (x.status !== 'active') throw fail(409, 'listing_unavailable', 'This listing is no longer available.');
    if (x.sellerUid === buyerUid) throw fail(400, 'own_listing', 'You cannot buy your own listing.');
    // The browser shows a price; the server charges only if it still matches (no silent price changes).
    if (x.price !== expectedPrice) throw fail(409, 'price_changed', 'The price changed. Please review the listing again.');
    const invRef = db().collection('inventory').doc(x.inventoryId);
    const [inv, b1, b2] = await tx.getAll(invRef, db().collection('blocks').doc(`${buyerUid}_${x.sellerUid}`), db().collection('blocks').doc(`${x.sellerUid}_${buyerUid}`));
    if (b1.exists || b2.exists) throw fail(403, 'unavailable', 'You can’t trade with this player.');
    if (!inv.exists || inv.data()!.uid !== x.sellerUid || inv.data()!.lock?.id !== listingId) {
      throw fail(409, 'listing_unavailable', 'This collectible is no longer available.');
    }
    const buyer = await loadActor(tx, buyerUid, quests);
    const seller = await loadActor(tx, x.sellerUid, quests);
    if (buyer.user.marketRestricted) throw fail(403, 'market_restricted', 'Your marketplace access is restricted.');
    const fee = Math.floor((x.price * MARKET_FEE_PCT) / 100);
    const txnRef = db().collection('marketTransactions').doc();
    buyer.addCoins(-x.price, 'market_purchase', { listingId, transactionId: txnRef.id });
    seller.addCoins(x.price - fee, 'market_sale', { listingId, transactionId: txnRef.id, fee });
    transferItem(tx, invRef, inv.data()!, seller, buyer, 'market');
    const now = Timestamp.now();
    tx.update(lRef, { status: 'sold', buyerUid, buyer: { uid: buyerUid, username: buyer.username }, soldAt: now, updatedAt: now, transactionId: txnRef.id });
    tx.set(txnRef, {
      type: 'market', listingId, sellerUid: x.sellerUid, buyerUid, participants: [x.sellerUid, buyerUid], inventoryId: x.inventoryId,
      itemId: x.itemId, item: x.item, price: x.price, fee, at: now, reviewed: false,
    });
    buyer.stat('marketPurchases');
    seller.stat('marketSales');
    for (const a of [buyer, seller]) {
      a.event('market_transaction');
      a.addXp(XP.marketTransaction);
    }
    buyer.notify({ type: 'purchase', title: 'Purchase complete', body: `${x.item.name} is now in your inventory.`, link: '/inventory', image: x.item.image });
    seller.notify({ type: 'sale', title: 'Your listing sold', body: `${buyer.username} bought ${x.item.name} for ${x.price.toLocaleString()} coins (−${fee} fee).`, link: '/marketplace/mine', image: x.item.image });
    buyer.commit(tx);
    seller.commit(tx);
    const res = { transactionId: txnRef.id, coins: buyer.coins };
    idem.save(res);
    return res;
  });
  return result;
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
    await notifyUser(res.seller, { type: 'listing_favorite', title: 'Listing favorited', body: `Someone favorited your ${res.name} listing.`, link: `/marketplace/${listingId}`, collapseKey: `lfav_${listingId}` });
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
  minPrice?: number;
  maxPrice?: number;
  sort?: 'newest' | 'cheapest' | 'priciest' | 'popular' | 'score' | 'rarity';
  page?: number;
}

/** Search active listings (in-memory filtering over the newest 500; see README → Known limitations). */
export async function searchListings(viewer: string | null, query: MarketQuery) {
  let rows = await activeListings();
  const blocked = viewer ? (await import('./social')).blockedSet(viewer) : Promise.resolve(new Set<string>());
  const bl = await blocked;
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
  if (query.seller) rows = rows.filter((r) => r.seller.username.toLowerCase() === query.seller!.toLowerCase().replace(/^@/, ''));
  if (query.minPrice !== undefined) rows = rows.filter((r) => r.price >= query.minPrice!);
  if (query.maxPrice !== undefined) rows = rows.filter((r) => r.price <= query.maxPrice!);
  const sorters: Record<string, (a: typeof rows[0], b: typeof rows[0]) => number> = {
    newest: (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0),
    cheapest: (a, b) => a.price - b.price,
    priciest: (a, b) => b.price - a.price,
    popular: (a, b) => b.favorites - a.favorites || b.views - a.views,
    score: (a, b) => b.item.score - a.item.score,
    rarity: (a, b) => (isRarity(b.item.rarity) ? rarityRank(b.item.rarity) : 0) - (isRarity(a.item.rarity) ? rarityRank(a.item.rarity) : 0),
  };
  rows = [...rows].sort(sorters[query.sort ?? 'newest'] ?? sorters.newest);
  const page = Math.max(0, query.page ?? 0);
  return { total: rows.length, listings: rows.slice(page * 24, page * 24 + 24), page, pages: Math.ceil(rows.length / 24) };
}

export async function marketHome(viewer: string | null) {
  const rows = await activeListings();
  if (viewer) await recordUniqueEvent(viewer, 'visit_marketplace', dayKey()).catch(() => {});
  const [sold, wantedItems, sellers, wishlist] = await Promise.all([
    db().collection('marketListings').where('status', '==', 'sold').orderBy('soldAt', 'desc').limit(8).get(),
    db().collection('items').orderBy('wanted', 'desc').limit(8).get(),
    db().collection('profiles').orderBy('stats.marketSales', 'desc').limit(6).get(),
    viewer ? db().collection('wishlists').where('uid', '==', viewer).limit(50).get() : null,
  ]);
  const wantedIds = new Set(wishlist?.docs.map((d) => d.data().itemId) ?? []);
  const byCat = new Map<string, number>();
  for (const r of rows) byCat.set(r.item.category, (byCat.get(r.item.category) ?? 0) + 1);
  const sellerProfiles = sellers.docs.filter((d) => (d.data().stats?.marketSales ?? 0) > 0 && d.data().username !== 'deleted_user');
  return {
    totals: { active: rows.length, sellers: new Set(rows.map((r) => r.sellerUid)).size },
    categories: CATEGORIES.map((c) => ({ name: c, count: byCat.get(c) ?? 0 })),
    featured: [...rows].sort((a, b) => b.favorites - a.favorites || b.item.score - a.item.score).slice(0, 8),
    recent: rows.slice(0, 12),
    trending: [...rows].sort((a, b) => b.views - a.views).slice(0, 8),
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
  const [profiles, itemDoc, fav, similar] = await Promise.all([
    getProfiles([x.sellerUid]),
    db().collection('items').doc(x.itemId).get(),
    viewer ? db().collection('favorites').doc(`${viewer}_${listingId}`).get() : null,
    activeListings(),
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
    feePct: MARKET_FEE_PCT,
  };
}

export async function myListings(uid: string) {
  const s = await db().collection('marketListings').where('sellerUid', '==', uid).orderBy('createdAt', 'desc').limit(100).get();
  const txns = await db().collection('marketTransactions').where('participants', 'array-contains', uid).orderBy('at', 'desc').limit(50).get();
  const favs = await db().collection('favorites').where('uid', '==', uid).limit(100).get();
  const favListings = favs.docs.length ? await db().getAll(...favs.docs.map((f) => db().collection('marketListings').doc(f.data().listingId))) : [];
  return {
    listings: s.docs.filter((d) => d.data().status !== 'removed' || true).map((d) => ({ ...listingCard(d), description: d.data().description })),
    transactions: txns.docs.map((d) => ({
      id: d.id, role: d.data().buyerUid === uid ? 'buyer' : 'seller', item: d.data().item, price: d.data().price, fee: d.data().fee,
      at: d.data().at.toMillis(), reviewed: !!d.data().reviewed, listingId: d.data().listingId,
    })),
    favorites: favListings.filter((d) => d.exists).map(listingCard),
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
