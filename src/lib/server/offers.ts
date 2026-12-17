import 'server-only';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { ApiError, fail, idempotent, rateLimit, requireP2P } from './http';
import { getActiveQuests } from './catalog';
import { notifyUser } from './effects';
import { executeSale } from './sales';
import { getFeeConfig, feeConfigIn } from './fees';
import { getProfiles, mini } from './social';
import { computeFees } from '@/lib/fees';
import { MAX_OPEN_OFFERS, OFFER_OPEN, OFFER_REMIND_MS, OFFER_TTL_MS, checkCounter, checkOfferAmount, type OfferStatus } from '@/lib/offers';
import { reputationBadge, reputationPoints } from '@/lib/progression';

const db = () => adminDb();
const isOpen = (s: string) => (OFFER_OPEN as readonly string[]).includes(s);
const ms = (v: unknown) => (v as Timestamp | undefined)?.toMillis?.() ?? 0;
const coins = (n: number) => `${n.toLocaleString()} coins`;

type Note = { uid: string; type: string; title: string; body: string; link: string; image?: string; key: string };

async function send(notes: Note[]) {
  await Promise.all(notes.map((n) => notifyUser(n.uid, { type: n.type, title: n.title, body: n.body, link: n.link, image: n.image, collapseKey: n.key }).catch(() => {})));
}

function entry(by: 'buyer' | 'seller' | 'system', action: string, amount?: number) {
  return FieldValue.arrayUnion({ by, action, at: Date.now(), ...(amount !== undefined ? { amount } : {}) });
}

/** Public shape of an offer. Buyers and sellers see each other's username only (never contact details). */
export function serializeOffer(d: FirebaseFirestore.DocumentSnapshot, now = Date.now()) {
  const x = d.data()!;
  const expired = isOpen(x.status) && ms(x.expiresAt) <= now;
  return {
    id: d.id,
    listingId: x.listingId as string,
    item: x.item,
    askPrice: x.askPrice as number,
    amount: x.amount as number,
    counter: (x.counter as number | null) ?? null,
    status: (expired ? 'expired' : x.status) as OfferStatus,
    buyer: x.buyer as { uid: string; username: string; avatar: string | null },
    seller: x.seller as { uid: string; username: string },
    createdAt: ms(x.createdAt),
    updatedAt: ms(x.updatedAt),
    expiresAt: ms(x.expiresAt),
    transactionId: (x.transactionId as string) ?? null,
    closedReason: (x.closedReason as string) ?? null,
    history: ((x.history ?? []) as { by: string; action: string; amount?: number; at: number }[]).slice(-20),
  };
}
export type OfferView = ReturnType<typeof serializeOffer>;

// ---------------------------------------------------------------------------------------------
// Making and raising offers (buyer)
// ---------------------------------------------------------------------------------------------
export async function makeOffer(uid: string, listingId: string, amount: number, requestId: string) {
  requireP2P();
  await rateLimit(`offer:${uid}`, 30, 3600, 'You have made a lot of offers. Try again later.');
  await rateLimit(`offerl:${uid}:${listingId}`, 6, 86400, 'You have made several offers on this listing today. Try again tomorrow.');
  const lRef = db().collection('marketListings').doc(listingId);
  const oRef = db().collection('marketOffers').doc(`${listingId}_${uid}`);
  const r = await db().runTransaction(async (tx) => {
    const idem = await idempotent<{ id: string }>(tx, uid, requestId, 'offer');
    const [l, o, u, p] = await tx.getAll(lRef, oRef, db().collection('users').doc(uid), db().collection('profiles').doc(uid));
    const sellerUid: string = l.data()?.sellerUid ?? '';
    const [b1, b2] = await tx.getAll(db().collection('blocks').doc(`${uid}_${sellerUid}`), db().collection('blocks').doc(`${sellerUid}_${uid}`));
    const mine = await tx.get(db().collection('marketOffers').where('buyerUid', '==', uid).limit(200));
    const cfg = await feeConfigIn(tx);
    if (idem.previous) return { ...idem.previous, note: null };
    if (!l.exists) throw fail(404, 'not_found', 'Listing not found.');
    const x = l.data()!;
    if (x.status !== 'active') throw fail(409, 'listing_unavailable', 'This listing is not taking offers right now.');
    if (x.sellerUid === uid) throw fail(400, 'own_listing', 'You cannot make an offer on your own listing.');
    if (!u.exists || !p.exists) throw fail(403, 'profile_required', 'Finish creating your profile to continue.');
    if (b1.exists || b2.exists) throw fail(403, 'unavailable', 'You can’t trade with this player.');
    if (u.data()!.marketRestricted) throw fail(403, 'market_restricted', 'Your marketplace access is restricted.');
    if (o.exists && isOpen(o.data()!.status) && ms(o.data()!.expiresAt) > Date.now()) {
      throw fail(409, 'offer_exists', 'You already have an open offer on this listing. Raise it or withdraw it instead.');
    }
    const open = mine.docs.filter((d: FirebaseFirestore.QueryDocumentSnapshot) => isOpen(d.data().status) && ms(d.data().expiresAt) > Date.now()).length;
    if (open >= MAX_OPEN_OFFERS) throw fail(429, 'too_many_offers', `You can have up to ${MAX_OPEN_OFFERS} open offers. Withdraw one first.`);
    const err = checkOfferAmount(amount, x.price);
    if (err) throw fail(400, 'bad_amount', err);
    const total = computeFees(amount, { via: 'offer' }, cfg).buyerTotal;
    if ((u.data()!.coins ?? 0) < total) throw fail(400, 'insufficient_coins', `You need ${coins(total)} to make this offer.`);
    const now = Timestamp.now();
    tx.set(oRef, {
      listingId, sellerUid: x.sellerUid, buyerUid: uid, inventoryId: x.inventoryId, itemId: x.itemId, item: x.item, askPrice: x.price,
      amount, counter: null, status: 'pending',
      buyer: { uid, username: p.data()!.username, avatar: p.data()!.avatar ?? null }, seller: { uid: x.sellerUid, username: x.seller?.username ?? '' },
      history: [{ by: 'buyer', action: 'offer', amount, at: now.toMillis() }],
      createdAt: now, updatedAt: now, expiresAt: Timestamp.fromMillis(now.toMillis() + OFFER_TTL_MS), reminded: false, transactionId: null, closedReason: null,
    });
    const res = { id: oRef.id };
    idem.save(res);
    const note: Note = {
      uid: x.sellerUid, type: 'offer_new', title: 'New offer', body: `${p.data()!.username} offered ${coins(amount)} for your ${x.item.name} (asking ${coins(x.price)}).`,
      link: `/market/listing/${listingId}?tab=offers`, image: x.item.image, key: `offer_${oRef.id}`,
    };
    return { ...res, note };
  });
  if (r.note) await send([r.note]);
  return { id: r.id };
}

type Action = 'raise' | 'withdraw' | 'reject' | 'counter' | 'accept';

/**
 * Every change to an existing offer. Only the party whose turn it is may act; amounts are re-checked against the
 * stored offer, so a stale screen can never accept a different price. Expired offers can only be cleared.
 */
export async function actOnOffer(uid: string, offerId: string, action: Action, body: { amount?: number; buyerTotal?: number; requestId: string }) {
  if (action !== 'withdraw' && action !== 'reject') requireP2P();
  await rateLimit(`offeract:${uid}`, 60, 3600);
  const quests = action === 'accept' ? await getActiveQuests() : [];
  const oRef = db().collection('marketOffers').doc(offerId);
  const r = await db().runTransaction(async (tx) => {
    const idem = await idempotent<{ status: OfferStatus; transactionId?: string; coins?: number }>(tx, uid, body.requestId, `offer_${action}`);
    const o = await tx.get(oRef);
    if (idem.previous) return { res: idem.previous, notes: [] as Note[], expired: false, closed: [] as { id: string; buyerUid: string }[] };
    if (!o.exists) throw fail(404, 'not_found', 'Offer not found.');
    const x = o.data()!;
    const isBuyer = x.buyerUid === uid;
    const isSeller = x.sellerUid === uid;
    if (!isBuyer && !isSeller) throw fail(404, 'not_found', 'Offer not found.');
    if (!isOpen(x.status)) throw fail(409, 'offer_closed', `This offer is ${x.status === 'completed' ? 'already completed' : 'no longer open'}.`);
    const now = Timestamp.now();
    const link = `/market/listing/${x.listingId}`;
    const mine = `/market/mine?tab=offers`;
    const key = `offer_${offerId}`;
    if (ms(x.expiresAt) <= now.toMillis() && action !== 'withdraw' && action !== 'reject') {
      tx.update(oRef, { status: 'expired', updatedAt: now, history: entry('system', 'expired') });
      return { res: null, notes: [], expired: true, closed: [] };
    }

    const done = (status: OfferStatus, patch: Record<string, unknown>, notes: Note[], extra: Record<string, unknown> = {}) => {
      tx.update(oRef, { status, updatedAt: now, ...patch });
      const res = { status, ...extra };
      idem.save(res as { status: OfferStatus });
      return { res, notes, expired: false, closed: [] as { id: string; buyerUid: string }[] };
    };

    switch (action) {
      case 'withdraw': {
        if (!isBuyer) throw fail(403, 'not_your_offer', 'Only the buyer can withdraw this offer.');
        return done('cancelled', { history: entry('buyer', 'withdraw') }, [
          { uid: x.sellerUid, type: 'offer_cancelled', title: 'Offer withdrawn', body: `${x.buyer.username} withdrew their offer on ${x.item.name}.`, link, image: x.item.image, key },
        ]);
      }
      case 'reject': {
        if (!isSeller) throw fail(403, 'not_your_listing', 'Only the seller can decline this offer.');
        return done('rejected', { history: entry('seller', 'reject') }, [
          { uid: x.buyerUid, type: 'offer_rejected', title: 'Offer declined', body: `The seller declined your ${coins(x.amount)} offer on ${x.item.name}.`, link, image: x.item.image, key },
        ]);
      }
      case 'raise': {
        if (!isBuyer) throw fail(403, 'not_your_offer', 'Only the buyer can change this offer.');
        const l = await tx.get(db().collection('marketListings').doc(x.listingId));
        const [u] = await tx.getAll(db().collection('users').doc(uid));
        const cfg = await feeConfigIn(tx);
        if (!l.exists || l.data()!.status !== 'active') throw fail(409, 'listing_unavailable', 'This listing is not taking offers right now.');
        const ask = l.data()!.price;
        const amount = body.amount ?? 0;
        const err = checkOfferAmount(amount, ask, { floor: x.amount, ceiling: x.status === 'countered' ? x.counter : undefined });
        if (err) throw fail(400, 'bad_amount', err);
        const total = computeFees(amount, { via: 'offer' }, cfg).buyerTotal;
        if ((u.data()?.coins ?? 0) < total) throw fail(400, 'insufficient_coins', `You need ${coins(total)} for this offer.`);
        const verb = x.status === 'countered' ? 'answered your counteroffer with' : 'raised their offer to';
        return done(
          'pending',
          { amount, counter: null, askPrice: ask, expiresAt: Timestamp.fromMillis(now.toMillis() + OFFER_TTL_MS), reminded: false, history: entry('buyer', x.status === 'countered' ? 'counter' : 'raise', amount) },
          [{ uid: x.sellerUid, type: 'offer_new', title: 'Offer updated', body: `${x.buyer.username} ${verb} ${coins(amount)} for ${x.item.name}.`, link: `${link}?tab=offers`, image: x.item.image, key }],
        );
      }
      case 'counter': {
        if (!isSeller) throw fail(403, 'not_your_listing', 'Only the seller can counter this offer.');
        if (x.status !== 'pending') throw fail(409, 'not_your_turn', 'Wait for the buyer to answer your counteroffer.');
        const l = await tx.get(db().collection('marketListings').doc(x.listingId));
        if (!l.exists || l.data()!.status !== 'active') throw fail(409, 'listing_unavailable', 'This listing is not active.');
        const amount = body.amount ?? 0;
        const err = checkCounter(amount, x.amount, l.data()!.price);
        if (err) throw fail(400, 'bad_amount', err);
        return done(
          'countered',
          { counter: amount, askPrice: l.data()!.price, expiresAt: Timestamp.fromMillis(now.toMillis() + OFFER_TTL_MS), reminded: false, history: entry('seller', 'counter', amount) },
          [{ uid: x.buyerUid, type: 'offer_countered', title: 'Counteroffer received', body: `The seller countered your offer on ${x.item.name}: ${coins(amount)}.`, link, image: x.item.image, key }],
        );
      }
      case 'accept': {
        // The seller accepts the buyer's amount; the buyer accepts the seller's counter. Never anything else.
        const sellerTurn = x.status === 'pending';
        if (sellerTurn && !isSeller) throw fail(409, 'not_your_turn', 'The seller has not answered yet.');
        if (!sellerTurn && !isBuyer) throw fail(409, 'not_your_turn', 'Waiting for the buyer to answer your counteroffer.');
        const price: number = sellerTurn ? x.amount : x.counter;
        if (body.amount !== price) throw fail(409, 'offer_changed', 'This offer changed. Please review it again.');
        let sale;
        try {
          sale = await executeSale(tx, {
            listingId: x.listingId, buyerUid: x.buyerUid, price, via: 'offer', offerId,
            expected: { price: body.amount, buyerTotal: sellerTurn ? undefined : body.buyerTotal }, quests,
          });
        } catch (e) {
          if (sellerTurn && e instanceof ApiError && e.code === 'insufficient_coins') {
            throw fail(409, 'buyer_insufficient', 'The buyer no longer has enough Slid Coins for this offer. You can decline it.');
          }
          throw e;
        }
        const { buyer, seller, fees } = sale;
        buyer.notify({ type: 'offer_accepted', title: sellerTurn ? 'Offer accepted' : 'Purchase complete', body: `${x.item.name} is now in your inventory for ${coins(price)}.`, link: '/inventory', image: x.item.image, collapseKey: key });
        seller.notify({ type: 'offer_completed', title: 'Sold through an offer', body: `${buyer.username} bought ${x.item.name} for ${coins(price)} (−${fees.sellerFee} fee).`, link: '/market/mine?tab=sales', image: x.item.image, collapseKey: key });
        buyer.commit(tx);
        seller.commit(tx);
        tx.update(oRef, { status: 'completed', updatedAt: now, transactionId: sale.transactionId, history: entry(isSeller ? 'seller' : 'buyer', 'accept', price) });
        const res = { status: 'completed' as OfferStatus, transactionId: sale.transactionId, coins: isBuyer ? buyer.coins : seller.coins };
        idem.save(res);
        return { res, notes: [], expired: false, closed: sale.closedOffers, itemName: x.item.name };
      }
    }
  });
  if (r.expired) throw fail(409, 'offer_expired', 'This offer expired.');
  await send(r.notes);
  if (r.closed.length) {
    const { notifyClosedOffers } = await import('./market');
    await notifyClosedOffers(r.closed, (r as { itemName?: string }).itemName ?? 'The collectible');
  }
  return r.res!;
}

// ---------------------------------------------------------------------------------------------
// Reading offers
// ---------------------------------------------------------------------------------------------

/** What a listing page shows: all open offers for its seller, the viewer's own offer, and a public summary. */
export async function listingOffers(viewer: string | null, listingId: string, sellerUid: string) {
  const s = await db().collection('marketOffers').where('listingId', '==', listingId).limit(200).get();
  const now = Date.now();
  const all = s.docs.map((d) => serializeOffer(d, now));
  const open = all.filter((o) => isOpen(o.status)).sort((a, b) => b.amount - a.amount);
  const summary = { open: open.length, highest: open[0]?.amount ?? null };
  if (viewer && viewer === sellerUid) {
    const profiles = await getProfiles(open.map((o) => o.buyer.uid));
    return {
      summary,
      mine: null,
      received: open.map((o) => {
        const p = profiles.get(o.buyer.uid);
        const st = p?.stats;
        const points = st ? reputationPoints({ tradesCompleted: st.tradesCompleted, marketSales: st.marketSales, marketPurchases: st.marketPurchases, ...p!.reputation }) : 0;
        return {
          ...o,
          buyerProfile: p
            ? { ...mini(p)!, purchases: st?.marketPurchases ?? 0, trades: st?.tradesCompleted ?? 0, rating: p.reputation.reviewCount ? p.reputation.reviewSum / p.reputation.reviewCount : null, badge: reputationBadge(points).label, joined: p.createdAt }
            : null,
        };
      }),
    };
  }
  const mine = viewer ? all.find((o) => o.buyer.uid === viewer) ?? null : null;
  return { summary, mine, received: null };
}

export async function myOffers(uid: string) {
  const [made, received] = await Promise.all([
    db().collection('marketOffers').where('buyerUid', '==', uid).limit(200).get(),
    db().collection('marketOffers').where('sellerUid', '==', uid).limit(200).get(),
  ]);
  const now = Date.now();
  const sort = (a: OfferView, b: OfferView) => Number(isOpen(b.status)) - Number(isOpen(a.status)) || b.updatedAt - a.updatedAt;
  return {
    made: made.docs.map((d) => serializeOffer(d, now)).sort(sort).slice(0, 100),
    received: received.docs.map((d) => serializeOffer(d, now)).sort(sort).slice(0, 100),
    fees: await getFeeConfig(),
  };
}

let openCache: { at: number; byListing: Map<string, { count: number; highest: number }> } | null = null;
/** Open offers per active listing (for "Hot offers" and listing tiles). Cached briefly. */
export async function openOfferIndex() {
  if (openCache && Date.now() - openCache.at < 20_000) return openCache.byListing;
  const s = await db().collection('marketOffers').where('status', 'in', [...OFFER_OPEN]).limit(1000).get();
  const now = Date.now();
  const byListing = new Map<string, { count: number; highest: number }>();
  for (const d of s.docs) {
    if (ms(d.data().expiresAt) <= now) continue;
    const id = d.data().listingId as string;
    const cur = byListing.get(id) ?? { count: 0, highest: 0 };
    byListing.set(id, { count: cur.count + 1, highest: Math.max(cur.highest, d.data().amount) });
  }
  openCache = { at: now, byListing };
  return byListing;
}
export function invalidateOfferCache() {
  openCache = null;
}

/** Closes every open offer on a listing (cancelled, removed). Call with offers read earlier in the same transaction. */
export function closeOffersIn(tx: FirebaseFirestore.Transaction, offers: { docs: FirebaseFirestore.QueryDocumentSnapshot[] }, reason: string) {
  const closed: { id: string; buyerUid: string }[] = [];
  for (const o of offers.docs) {
    if (!isOpen(o.data().status)) continue;
    tx.update(o.ref, { status: 'closed', closedReason: reason, updatedAt: Timestamp.now(), history: entry('system', 'closed') });
    closed.push({ id: o.id, buyerUid: o.data().buyerUid });
  }
  return closed;
}

// ---------------------------------------------------------------------------------------------
// Maintenance (hourly trigger): expire stale offers and remind whoever needs to answer.
// ---------------------------------------------------------------------------------------------
export async function expireOffers() {
  const s = await db().collection('marketOffers').where('status', 'in', [...OFFER_OPEN]).limit(500).get();
  const now = Date.now();
  let expired = 0;
  let reminded = 0;
  for (const d of s.docs) {
    const x = d.data();
    const exp = ms(x.expiresAt);
    if (exp <= now) {
      const changed = await db().runTransaction(async (tx) => {
        const cur = await tx.get(d.ref);
        if (!cur.exists || !isOpen(cur.data()!.status) || ms(cur.data()!.expiresAt) > Date.now()) return false;
        tx.update(d.ref, { status: 'expired', updatedAt: Timestamp.now(), history: entry('system', 'expired') });
        return true;
      });
      if (changed) {
        expired++;
        const link = `/market/listing/${x.listingId}`;
        await send([
          { uid: x.buyerUid, type: 'offer_expired', title: 'Offer expired', body: `Your offer on ${x.item.name} expired. No coins were taken.`, link, key: `offer_${d.id}` },
          { uid: x.sellerUid, type: 'offer_expired', title: 'Offer expired', body: `${x.buyer.username}’s offer on ${x.item.name} expired.`, link, key: `offer_${d.id}` },
        ]);
      }
    } else if (!x.reminded && exp - now <= OFFER_REMIND_MS) {
      await d.ref.update({ reminded: true });
      reminded++;
      const sellerTurn = x.status === 'pending';
      await send([
        {
          uid: sellerTurn ? x.sellerUid : x.buyerUid,
          type: 'offer_expiring',
          title: 'Offer expiring soon',
          body: sellerTurn ? `${x.buyer.username}’s ${coins(x.amount)} offer on ${x.item.name} expires in a few hours.` : `The ${coins(x.counter)} counteroffer on ${x.item.name} expires in a few hours.`,
          link: `/market/listing/${x.listingId}${sellerTurn ? '?tab=offers' : ''}`,
          key: `offer_${d.id}`,
        },
      ]);
    }
  }
  if (expired) invalidateOfferCache();
  return { expired, reminded };
}
