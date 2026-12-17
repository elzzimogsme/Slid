import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Timestamp } from 'firebase-admin/firestore';
import { call, freshToken, player, rid } from './helpers';
import { adminAuth, adminDb } from '@/lib/server/admin';
import { invalidateCatalog, oddsHash } from '@/lib/server/catalog';
import { initPackSupply } from '@/lib/server/supply';
import { expireOffers } from '@/lib/server/offers';
import { EXCLUDING_FLAGS } from '@/lib/valuation';
import * as open from '@/app/api/packs/[id]/open/route';
import * as listings from '@/app/api/market/listings/route';
import * as listing from '@/app/api/market/listings/[id]/route';
import * as buy from '@/app/api/market/listings/[id]/buy/route';
import * as offers from '@/app/api/market/offers/route';
import * as offer from '@/app/api/market/offers/[id]/route';
import * as fees from '@/app/api/market/fees/route';
import * as adminFees from '@/app/api/admin/market/fees/route';

type P = Awaited<ReturnType<typeof player>>;
const db = () => adminDb();
const coins = async (p: P) => (await db().collection('users').doc(p.uid).get()).data()!.coins as number;
const setCoins = (p: P, n: number) => db().collection('users').doc(p.uid).update({ coins: n });
const inv = async (id: string) => (await db().collection('inventory').doc(id).get()).data()!;
async function ledger(p: P, reason: string) {
  const s = await db().collection('coinLedger').where('uid', '==', p.uid).get();
  return s.docs.filter((d) => d.data().reason === reason).reduce((a, d) => a + d.data().delta, 0);
}
async function openOne(p: P, pack = 'lambo') {
  const r = await call(open.POST, { token: p.idToken, params: { id: pack }, body: { qty: 1, requestId: rid() } });
  expect(r.ok, r.message).toBe(true);
  return r.data.openings[0] as { inventoryId: string; itemId: string; serial: number };
}
async function list(p: P, inventoryId: string, price: number) {
  const r = await call(listings.POST, { token: p.idToken, body: { inventoryId, price, requestId: rid() } });
  expect(r.ok, r.message).toBe(true);
  return r.data.id as string;
}
const act = (p: P, id: string, action: string, body: Record<string, unknown> = {}) => call(offer.POST, { token: p.idToken, params: { id }, body: { action, requestId: rid(), ...body } });

afterEach(() => {
  delete process.env.SLID_ENABLE_P2P_TRANSFERS;
});

describe('editions and serial numbers', () => {
  let a: P;
  const packId = `t-cap-${Date.now().toString(36)}`;
  const items = [
    { id: `${packId}-capped`, name: 'Capped Thing', rarity: 'legendary', units: 500_000, image: '/items/x.svg', category: 'Cars', description: '', score: 10, edition: 'limited', maxSupply: 2 },
    { id: `${packId}-open`, name: 'Open Thing', rarity: 'common', units: 500_000, image: '/items/y.svg', category: 'Cars', description: '', score: 1 },
  ];
  beforeAll(async () => {
    a = await player('serials');
    await setCoins(a, 10_000);
    await db().collection('packs').doc(packId).set({
      id: packId, name: 'Cap Test', description: '', cost: 1, art: '', theme: '#fff', category: 'Cars', collection: 'Cap', tags: [], items, published: true,
      version: 1, oddsHash: oddsHash(items), order: 999, supplyReady: true,
    });
    invalidateCatalog();
  });
  afterAll(async () => {
    await db().collection('packs').doc(packId).delete();
    invalidateCatalog();
  });

  it('every pull gets the next serial for its collectible, recorded on the copy and the supply counter', async () => {
    const pulls = [await openOne(a), await openOne(a), await openOne(a)];
    for (const p of pulls) {
      const x = await inv(p.inventoryId);
      expect(x.serial).toBe(p.serial);
      expect(x.originalOwner).toBe(a.uid);
      expect(x.history).toEqual([expect.objectContaining({ uid: a.uid, via: 'pack' })]);
    }
    const byItem = new Map<string, number[]>();
    for (const p of pulls) byItem.set(p.itemId, [...(byItem.get(p.itemId) ?? []), p.serial]);
    for (const [itemId, serials] of byItem) {
      const sup = (await db().collection('itemSupply').doc(itemId).get()).data()!;
      expect(new Set(serials).size).toBe(serials.length);
      expect(Math.max(...serials)).toBe(sup.issued);
    }
  });

  it('a capped edition never exceeds its supply: the pack refuses before rolling or charging', async () => {
    await db().collection('itemSupply').doc(items[0].id).set({ itemId: items[0].id, issued: 1, maxSupply: 2, edition: 'limited' }, { merge: true });
    const before = await coins(a);
    const many = await call(open.POST, { token: a.idToken, params: { id: packId }, body: { qty: 3, requestId: rid() } });
    expect(many.error).toBe('supply_low');
    await db().collection('itemSupply').doc(items[0].id).set({ issued: 2 }, { merge: true });
    const r = await call(open.POST, { token: a.idToken, params: { id: packId }, body: { qty: 1, requestId: rid() } });
    expect(r.status).toBe(409);
    expect(r.error).toBe('sold_out');
    expect(await coins(a)).toBe(before);
  });

  it('copies pulled before serials existed are numbered once, in pull order, without reusing numbers', async () => {
    const legacyPack = `t-legacy-${Date.now().toString(36)}`;
    const item = { id: `${legacyPack}-x`, name: 'Old Thing', rarity: 'rare', units: 1_000_000, image: '/items/z.svg', category: 'Cars', description: '', score: 3 };
    await db().collection('packs').doc(legacyPack).set({ id: legacyPack, name: 'Legacy', items: [item], published: false, version: 1, oddsHash: oddsHash([item]), order: 998 });
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const ref = db().collection('inventory').doc();
      ids.push(ref.id);
      await ref.set({ uid: a.uid, itemId: item.id, acquiredVia: 'pack', acquiredAt: Timestamp.fromMillis(Date.now() - (3 - i) * 60_000), score: 3, lock: null });
      await db().collection('openings').doc().set({ uid: a.uid, itemId: item.id, inventoryId: ref.id, at: Timestamp.fromMillis(Date.now() - (3 - i) * 60_000) });
    }
    await initPackSupply({ id: legacyPack, items: [item] as never });
    await initPackSupply({ id: legacyPack, items: [item] as never }); // second run is a no-op
    const serials = await Promise.all(ids.map(async (id) => (await inv(id)).serial));
    expect(serials).toEqual([1, 2, 3]);
    expect((await db().collection('itemSupply').doc(item.id).get()).data()!.issued).toBe(3);
    expect((await db().collection('packs').doc(legacyPack).get()).data()!.supplyReady).toBe(true);
    await db().collection('packs').doc(legacyPack).delete();
    invalidateCatalog();
  });
});

describe('Buy Now with live fees and the sales ledger', () => {
  let s: P, b: P, admin: P;
  beforeAll(async () => {
    [s, b, admin] = await Promise.all([player('feeseller'), player('feebuyer'), player('feeadmin')]);
    await Promise.all([setCoins(s, 10_000), setCoins(b, 10_000)]);
    await adminAuth().setCustomUserClaims(admin.uid, { admin: true });
    admin.idToken = await freshToken(admin.sub);
  });
  afterAll(async () => {
    await db().collection('config').doc('marketFees').delete();
  });

  it('only admins can change fees, within limits, and every change is audited', async () => {
    const no = await call(adminFees.POST, { token: b.idToken, body: { salePct: 1, offerPct: 1, minFee: 1, buyerPct: 0 } });
    expect(no.status).toBe(403);
    const bad = await call(adminFees.POST, { token: admin.idToken, body: { salePct: 40, offerPct: 2, minFee: 1, buyerPct: 0 } });
    expect(bad.error).toBe('bad_fees');
    const ok = await call(adminFees.POST, { token: admin.idToken, body: { salePct: 10, offerPct: 2, minFee: 3, buyerPct: 0 } });
    expect(ok.ok).toBe(true);
    const audit = await db().collection('adminAuditLogs').where('action', '==', 'market.fees').get();
    expect(audit.docs.some((d) => d.data().adminUid === admin.uid && d.data().details.after.salePct === 10)).toBe(true);
    const pub = await call(fees.GET);
    expect(pub.ok).toBe(true);
  });

  it('charges exactly the quoted fee, records the sale once, and appends to the copy history', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    const o = await openOne(s);
    const id = await list(s, o.inventoryId, 20);
    const stale = await call(buy.POST, { token: b.idToken, params: { id }, body: { price: 20, total: 25, requestId: rid() } });
    expect(stale.error).toBe('fees_changed');
    const r = await call(buy.POST, { token: b.idToken, params: { id }, body: { price: 20, total: 20, requestId: rid() } });
    expect(r.ok, r.message).toBe(true);
    expect(r.data.fee).toBe(3); // 10% of 20 is 2, raised to the 3-coin minimum
    expect(await ledger(s, 'market_sale')).toBe(17);
    expect(await ledger(b, 'market_purchase')).toBe(-20);
    const t = (await db().collection('marketTransactions').doc(r.data.transactionId).get()).data()!;
    expect(t).toMatchObject({ via: 'buy', price: 20, fee: 3, sellerProceeds: 17, buyerTotal: 20, serial: o.serial });
    expect(t.flags).toContain('new_account'); // signal only, test accounts are minutes old
    // Only integrity flags exclude a sale from valuations (other test files may have sold this item at other prices).
    expect(t.excluded).toBe(t.flags.some((f: string) => (EXCLUDING_FLAGS as readonly string[]).includes(f)));
    const copy = await inv(o.inventoryId);
    expect(copy.uid).toBe(b.uid);
    expect(copy.serial).toBe(o.serial);
    expect(copy.history.map((h: { via: string }) => h.via)).toEqual(['pack', 'market']);
    const m = (await db().collection('itemMarket').doc(o.itemId).get()).data()!;
    expect(m.sales.at(-1)).toMatchObject({ p: 20, t: r.data.transactionId });
    const again = await call(buy.POST, { token: b.idToken, params: { id }, body: { price: 20, total: 20, requestId: rid() } });
    expect(again.error).toBe('listing_unavailable');
  });

  it('flags a round trip back to a recent owner and keeps it out of valuations', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    const o = await openOne(s);
    const first = await list(s, o.inventoryId, 30);
    expect((await call(buy.POST, { token: b.idToken, params: { id: first }, body: { price: 30, requestId: rid() } })).ok).toBe(true);
    const back = await list(b, o.inventoryId, 30);
    const r = await call(buy.POST, { token: s.idToken, params: { id: back }, body: { price: 30, requestId: rid() } });
    expect(r.ok).toBe(true);
    const t = (await db().collection('marketTransactions').doc(r.data.transactionId).get()).data()!;
    expect(t.flags).toContain('round_trip');
    expect(t.excluded).toBe(true);
    const flag = await db().collection('suspiciousActivity').doc(`sale_${r.data.transactionId}`).get();
    expect(flag.data()).toMatchObject({ status: 'open', flags: expect.arrayContaining(['round_trip']) });
    const m = (await db().collection('itemMarket').doc(o.itemId).get()).data()!;
    expect(m.sales.find((x: { t: string }) => x.t === r.data.transactionId).x).toBe(true);
  });
});

describe('offers and counteroffers', () => {
  let s: P, b: P, b2: P, stranger: P;
  beforeAll(async () => {
    [s, b, b2, stranger] = await Promise.all([player('offseller'), player('offbuyer'), player('offbuyer2'), player('offstranger')]);
    await Promise.all([setCoins(s, 10_000), setCoins(b, 10_000), setCoins(b2, 10_000)]);
  });

  it('offers are refused while the transfer feature flag is off', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    const id = await list(s, (await openOne(s)).inventoryId, 1000);
    delete process.env.SLID_ENABLE_P2P_TRANSFERS;
    const r = await call(offers.POST, { token: b.idToken, body: { listingId: id, amount: 500, requestId: rid() } });
    expect(r.error).toBe('feature_disabled');
  });

  it('offer → counter → accept: one transfer at the agreed price with the small offer fee', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    const o = await openOne(s);
    const id = await list(s, o.inventoryId, 1000);
    expect((await call(offers.POST, { token: b.idToken, body: { listingId: id, amount: 200, requestId: rid() } })).error).toBe('bad_amount'); // under 30%
    expect((await call(offers.POST, { token: b.idToken, body: { listingId: id, amount: 1000, requestId: rid() } })).error).toBe('bad_amount'); // use Buy Now
    const made = await call(offers.POST, { token: b.idToken, body: { listingId: id, amount: 500, requestId: rid() } });
    expect(made.ok, made.message).toBe(true);
    const oid = made.data.id as string;
    expect((await call(offers.POST, { token: b.idToken, body: { listingId: id, amount: 600, requestId: rid() } })).error).toBe('offer_exists');
    const note = await db().collection('notifications').doc(`${s.uid}_offer_${oid}`).get();
    expect(note.data()).toMatchObject({ type: 'offer_new' });

    expect((await act(b, oid, 'counter', { amount: 900 })).error).toBe('not_your_listing');
    expect((await act(stranger, oid, 'reject')).error).toBe('not_found');
    expect((await act(s, oid, 'counter', { amount: 1200 })).error).toBe('bad_amount'); // above asking
    const c = await act(s, oid, 'counter', { amount: 800 });
    expect(c.ok, c.message).toBe(true);
    expect((await db().collection('notifications').doc(`${b.uid}_offer_${oid}`).get()).data()).toMatchObject({ type: 'offer_countered' });
    expect((await act(s, oid, 'accept', { amount: 500 })).error).toBe('not_your_turn');
    expect((await act(b, oid, 'accept', { amount: 750 })).error).toBe('offer_changed');

    const done = await act(b, oid, 'accept', { amount: 800, buyerTotal: 800 });
    expect(done.ok, done.message).toBe(true);
    expect(await ledger(b, 'market_offer_purchase')).toBe(-800);
    expect(await ledger(s, 'market_offer_sale')).toBe(784); // 2% offer commission = 16
    expect((await inv(o.inventoryId)).uid).toBe(b.uid);
    const t = (await db().collection('marketTransactions').doc(done.data.transactionId).get()).data()!;
    expect(t).toMatchObject({ via: 'offer', offerId: oid, price: 800, askPrice: 1000, fee: 16 });
    expect((await db().collection('marketListings').doc(id).get()).data()).toMatchObject({ status: 'sold', soldPrice: 800, soldVia: 'offer' });
    expect((await act(b, oid, 'accept', { amount: 800 })).error).toBe('offer_closed');
  });

  it('a seller cannot accept an amount the buyer has since changed', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    const id = await list(s, (await openOne(s)).inventoryId, 1000);
    const oid = (await call(offers.POST, { token: b.idToken, body: { listingId: id, amount: 400, requestId: rid() } })).data.id;
    expect((await act(b, oid, 'raise', { amount: 350 })).error).toBe('bad_amount'); // must go up
    expect((await act(b, oid, 'raise', { amount: 450 })).ok).toBe(true);
    expect((await act(s, oid, 'accept', { amount: 400 })).error).toBe('offer_changed');
    expect((await act(b, oid, 'withdraw')).ok).toBe(true);
    expect((await act(s, oid, 'accept', { amount: 450 })).error).toBe('offer_closed');
  });

  it('an expired offer cannot be accepted, and maintenance expires and notifies', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    const id = await list(s, (await openOne(s)).inventoryId, 1000);
    const oid = (await call(offers.POST, { token: b.idToken, body: { listingId: id, amount: 500, requestId: rid() } })).data.id;
    await db().collection('marketOffers').doc(oid).update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
    const r = await act(s, oid, 'accept', { amount: 500 });
    expect(r.error).toBe('offer_expired');
    expect((await db().collection('marketOffers').doc(oid).get()).data()!.status).toBe('expired');

    const oid2 = (await call(offers.POST, { token: b2.idToken, body: { listingId: id, amount: 500, requestId: rid() } })).data.id;
    await db().collection('marketOffers').doc(oid2).update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
    const res = await expireOffers();
    expect(res.expired).toBeGreaterThanOrEqual(1);
    expect((await db().collection('marketOffers').doc(oid2).get()).data()!.status).toBe('expired');
    expect((await db().collection('notifications').doc(`${b2.uid}_offer_${oid2}`).get()).data()).toMatchObject({ type: 'offer_expired' });
    expect((await inv((await db().collection('marketListings').doc(id).get()).data()!.inventoryId)).uid).toBe(s.uid);
  });

  it('two offers accepted at the same moment: exactly one sale, the other offer closes', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    const o = await openOne(s);
    const id = await list(s, o.inventoryId, 1000);
    const o1 = (await call(offers.POST, { token: b.idToken, body: { listingId: id, amount: 600, requestId: rid() } })).data.id;
    const o2 = (await call(offers.POST, { token: b2.idToken, body: { listingId: id, amount: 650, requestId: rid() } })).data.id;
    const [r1, r2] = await Promise.all([act(s, o1, 'accept', { amount: 600 }), act(s, o2, 'accept', { amount: 650 })]);
    expect([r1.ok, r2.ok].filter(Boolean)).toHaveLength(1);
    const winner = r1.ok ? b : b2;
    expect((await inv(o.inventoryId)).uid).toBe(winner.uid);
    const sales = await db().collection('marketTransactions').where('listingId', '==', id).get();
    expect(sales.size).toBe(1);
    const loser = (await db().collection('marketOffers').doc(r1.ok ? o2 : o1).get()).data()!;
    expect(loser.status).toBe('closed');
  });

  it('Buy Now closes open offers; cancelling a listing closes them too; blocked players cannot offer', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    const id = await list(s, (await openOne(s)).inventoryId, 300);
    const oid = (await call(offers.POST, { token: b.idToken, body: { listingId: id, amount: 200, requestId: rid() } })).data.id;
    expect((await call(buy.POST, { token: b2.idToken, params: { id }, body: { price: 300, requestId: rid() } })).ok).toBe(true);
    expect((await db().collection('marketOffers').doc(oid).get()).data()).toMatchObject({ status: 'closed', closedReason: 'sold' });

    const id2 = await list(s, (await openOne(s)).inventoryId, 300);
    const oid2 = (await call(offers.POST, { token: b.idToken, body: { listingId: id2, amount: 200, requestId: rid() } })).data.id;
    expect((await call(listing.PATCH, { token: s.idToken, params: { id: id2 }, body: { status: 'cancelled' } })).ok).toBe(true);
    expect((await db().collection('marketOffers').doc(oid2).get()).data()).toMatchObject({ status: 'closed', closedReason: 'listing_cancelled' });

    const id3 = await list(s, (await openOne(s)).inventoryId, 300);
    await db().collection('blocks').doc(`${s.uid}_${stranger.uid}`).set({ blocker: s.uid, blocked: stranger.uid, at: Timestamp.now() });
    await setCoins(stranger, 5000);
    const blocked = await call(offers.POST, { token: stranger.idToken, body: { listingId: id3, amount: 200, requestId: rid() } });
    expect(blocked.error).toBe('unavailable');
  });

  it('cannot offer more coins than you have', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    const id = await list(s, (await openOne(s)).inventoryId, 100_000);
    await setCoins(b2, 100);
    const r = await call(offers.POST, { token: b2.idToken, body: { listingId: id, amount: 50_000, requestId: rid() } });
    expect(r.error).toBe('insufficient_coins');
    await setCoins(b2, 10_000);
  });
});
