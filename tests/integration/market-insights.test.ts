import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Timestamp } from 'firebase-admin/firestore';
import { call, freshToken, player, rid } from './helpers';
import { adminAuth, adminDb } from '@/lib/server/admin';
import { invalidateCatalog, oddsHash } from '@/lib/server/catalog';
import { ALERT_COOLDOWN_MS } from '@/lib/server/alerts';
import * as open from '@/app/api/packs/[id]/open/route';
import * as listings from '@/app/api/market/listings/route';
import * as buy from '@/app/api/market/listings/[id]/buy/route';
import * as alerts from '@/app/api/market/alerts/route';
import * as prices from '@/app/api/market/prices/route';
import * as mine from '@/app/api/market/mine/route';
import * as home from '@/app/api/market/route';
import * as flags from '@/app/api/admin/market/flags/route';
import * as flag from '@/app/api/admin/market/flags/[id]/route';
import * as overview from '@/app/api/admin/market/overview/route';
import * as offers from '@/app/api/market/offers/route';

type P = Awaited<ReturnType<typeof player>>;
const db = () => adminDb();
const setCoins = (p: P, n: number) => db().collection('users').doc(p.uid).update({ coins: n });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// One single-item pack, so every pull is the same collectible and its price history belongs to this file alone.
const packId = `t-ins-${Date.now().toString(36)}`;
const itemId = `${packId}-thing`;
const items = [{ id: itemId, name: 'Insight Thing', rarity: 'epic', units: 1_000_000, image: '/items/x.svg', category: 'Cars', description: '', score: 5 }];

async function openOne(p: P) {
  const r = await call(open.POST, { token: p.idToken, params: { id: packId }, body: { qty: 1, requestId: rid() } });
  expect(r.ok, r.message).toBe(true);
  return r.data.openings[0] as { inventoryId: string; itemId: string; serial: number };
}
async function list(p: P, inventoryId: string, price: number) {
  const r = await call(listings.POST, { token: p.idToken, body: { inventoryId, price, requestId: rid() } });
  expect(r.ok, r.message).toBe(true);
  return r.data.id as string;
}
async function sell(s: P, b: P, price: number) {
  const id = await list(s, (await openOne(s)).inventoryId, price);
  const r = await call(buy.POST, { token: b.idToken, params: { id }, body: { price, requestId: rid() } });
  expect(r.ok, r.message).toBe(true);
  return r.data as { transactionId: string; fee: number };
}
const priceRow = async () => (await call(prices.GET, { url: `http://localhost/api/market/prices?ids=${itemId}` })).data.prices[itemId] ?? null;
const alertNote = (p: P) => db().collection('notifications').doc(`${p.uid}_alert_${itemId}`).get();
async function waitFor<T>(f: () => Promise<T>, ok: (v: T) => boolean, ms = 5000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await f();
    if (ok(v) || Date.now() > end) return v;
    await sleep(150);
  }
}

let seller: P, b1: P, b2: P, b3: P, watcher: P, admin: P;
beforeAll(async () => {
  [seller, b1, b2, b3, watcher, admin] = await Promise.all(['insseller', 'insbuy1', 'insbuy2', 'insbuy3', 'inswatch', 'insadmin'].map((t) => player(t)));
  await Promise.all([seller, b1, b2, b3, watcher].map((p) => setCoins(p, 10_000)));
  await adminAuth().setCustomUserClaims(admin.uid, { admin: true });
  admin.idToken = await freshToken(admin.sub);
  await db().collection('packs').doc(packId).set({
    id: packId, name: 'Insight Test', description: '', cost: 1, art: '', theme: '#fff', category: 'Cars', collection: 'Insight', tags: [], items, published: true,
    version: 1, oddsHash: oddsHash(items), order: 999, supplyReady: true,
  });
  invalidateCatalog();
});
afterAll(async () => {
  await db().collection('packs').doc(packId).delete();
  invalidateCatalog();
});
afterEach(() => {
  delete process.env.SLID_ENABLE_P2P_TRANSFERS;
});

describe('price alerts', () => {
  it('validates the target and lists the alert', async () => {
    expect((await call(alerts.POST, { token: watcher.idToken, body: { itemId, below: 0 } })).error).toBe('bad_price');
    expect((await call(alerts.POST, { token: watcher.idToken, body: { itemId: 'no-such-item', below: 50 } })).status).toBe(404);
    const r = await call(alerts.POST, { token: watcher.idToken, body: { itemId, below: 500 } });
    expect(r.ok, r.message).toBe(true);
    const got = await call(alerts.GET, { token: watcher.idToken });
    expect(got.data.alerts).toEqual([expect.objectContaining({ itemId, below: 500, name: 'Insight Thing', lastFiredAt: null })]);
  });

  it('fires once when a listing meets the target, never for the seller, then stays quiet during the cooldown', async () => {
    // The seller's own alert must not fire on their own listing.
    expect((await call(alerts.POST, { token: seller.idToken, body: { itemId, below: 10_000 } })).ok).toBe(true);
    // Above the target: nothing.
    await list(seller, (await openOne(seller)).inventoryId, 900);
    await sleep(600);
    expect((await alertNote(watcher)).exists).toBe(false);
    // At or below the target: one notification.
    await list(seller, (await openOne(seller)).inventoryId, 450);
    const n = await waitFor(() => alertNote(watcher), (s) => s.exists);
    expect(n.data()).toMatchObject({ type: 'price_alert', uid: watcher.uid, read: false });
    const fired = (await db().collection('priceAlerts').doc(`${watcher.uid}_${itemId}`).get()).data()!.lastFiredAt.toMillis();
    // A second cheap listing inside the cooldown does not fire again.
    await list(seller, (await openOne(seller)).inventoryId, 400);
    await sleep(800);
    expect((await db().collection('priceAlerts').doc(`${watcher.uid}_${itemId}`).get()).data()!.lastFiredAt.toMillis()).toBe(fired);
    expect((await alertNote(seller)).exists).toBe(false);
    // After the cooldown it can fire again.
    await db().collection('priceAlerts').doc(`${watcher.uid}_${itemId}`).update({ lastFiredAt: Timestamp.fromMillis(Date.now() - ALERT_COOLDOWN_MS - 1000) });
    await list(seller, (await openOne(seller)).inventoryId, 300);
    const again = await waitFor(
      () => db().collection('priceAlerts').doc(`${watcher.uid}_${itemId}`).get(),
      (s) => s.data()!.lastFiredAt.toMillis() > fired,
    );
    expect(again.data()!.lastFiredAt.toMillis()).toBeGreaterThan(fired);
  });

  it('removes an alert', async () => {
    expect((await call(alerts.POST, { token: watcher.idToken, body: { itemId, below: null } })).ok).toBe(true);
    expect((await call(alerts.GET, { token: watcher.idToken })).data.alerts).toEqual([]);
  });
});

describe('market estimates, dashboards and the admin flag queue', () => {
  const sales: { transactionId: string; fee: number; price: number }[] = [];

  it('shows no estimate until three completed sales, then estimates from sales only', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    // Active listings alone never produce an estimate.
    expect((await priceRow())?.estimate ?? null).toBeNull();
    for (const [b, price] of [[b1, 100], [b2, 110]] as const) sales.push({ ...(await sell(seller, b, price)), price });
    const two = await priceRow();
    expect(two.totalSales).toBe(2);
    expect(two.estimate).toBeNull(); // "Insufficient market data"
    sales.push({ ...(await sell(seller, b3, 120)), price: 120 });
    const three = await priceRow();
    expect(three.totalSales).toBe(3);
    expect(three.lastSale).toBe(120);
    expect(three.estimate).toBeGreaterThanOrEqual(100);
    expect(three.estimate).toBeLessThanOrEqual(120);
    expect(three.sales7d).toBe(3);
    expect(three.volume7d).toBe(330);
  });

  it('reports seller and buyer stats on the dashboards', async () => {
    const s = (await call(mine.GET, { token: seller.idToken })).data;
    expect(s.seller.sales).toBe(3);
    expect(s.seller.feesPaid).toBe(sales.reduce((a, x) => a + x.fee, 0));
    expect(s.seller.revenue).toBe(sales.reduce((a, x) => a + x.price - x.fee, 0));
    expect(s.seller.averageSale).toBe(110);
    expect(s.seller.active).toBeGreaterThanOrEqual(3); // the listings from the alert tests
    const b = (await call(mine.GET, { token: b2.idToken })).data;
    expect(b.buyer).toMatchObject({ purchases: 1, spent: 110 });
    expect(b.transactions[0]).toMatchObject({ role: 'buyer', price: 110, via: 'buy' });
  });

  it('includes the collectible in the market home sections', async () => {
    const h = (await call(home.GET, {})).data;
    for (const k of ['totals', 'hotOffers', 'movers', 'mostTraded', 'highestValue', 'recentlySold']) expect(h).toHaveProperty(k);
    expect(h.mostTraded.some((p: { itemId: string }) => p.itemId === itemId)).toBe(true);
    expect(h.totals.sales7d).toBeGreaterThanOrEqual(3);
  });

  it('blocks buying or making an offer on your own listing, with no coins or items moved', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    const o = await openOne(seller);
    const id = await list(seller, o.inventoryId, 200);
    const before = (await db().collection('users').doc(seller.uid).get()).data()!.coins;
    expect((await call(buy.POST, { token: seller.idToken, params: { id }, body: { price: 200, requestId: rid() } })).error).toBe('own_listing');
    expect((await call(offers.POST, { token: seller.idToken, body: { listingId: id, amount: 150, requestId: rid() } })).error).toBe('own_listing');
    expect((await db().collection('users').doc(seller.uid).get()).data()!.coins).toBe(before);
    expect((await db().collection('marketListings').doc(id).get()).data()!.status).toBe('active');
    expect((await db().collection('inventory').doc(o.inventoryId).get()).data()!.uid).toBe(seller.uid);
  });

  it('lets only admins review a flagged sale, with a note, and put it back into the estimate', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    // Round trip: b1 sells the copy they bought straight back to the seller.
    const copy = (await db().collection('marketTransactions').doc(sales[0].transactionId).get()).data()!.inventoryId as string;
    const id = await list(b1, copy, 105);
    const r = await call(buy.POST, { token: seller.idToken, params: { id }, body: { price: 105, requestId: rid() } });
    expect(r.ok, r.message).toBe(true);
    const flagId = `sale_${r.data.transactionId}`;

    expect((await call(flags.GET, { token: seller.idToken })).status).toBe(403);
    const queue = (await call(flags.GET, { token: admin.idToken })).data.flags;
    expect(queue.find((f: { id: string }) => f.id === flagId)).toMatchObject({ excluded: true, flags: expect.arrayContaining([expect.objectContaining({ id: 'round_trip' })]) });
    expect((await call(overview.GET, { token: admin.idToken })).data.openFlags).toBeGreaterThanOrEqual(1);

    expect((await call(flag.POST, { token: seller.idToken, params: { id: flagId }, body: { status: 'reviewed', note: 'fine' } })).status).toBe(403);
    expect((await call(flag.POST, { token: admin.idToken, params: { id: flagId }, body: { status: 'reviewed', note: 'ok' } })).error).toBe('note_required');
    const ok = await call(flag.POST, { token: admin.idToken, params: { id: flagId }, body: { status: 'reviewed', note: 'Friends swapping back, checked', includeInValuation: true } });
    expect(ok.ok, ok.message).toBe(true);

    const f = (await db().collection('suspiciousActivity').doc(flagId).get()).data()!;
    expect(f).toMatchObject({ status: 'reviewed', reviewedBy: admin.uid, note: 'Friends swapping back, checked' });
    expect((await db().collection('marketTransactions').doc(r.data.transactionId).get()).data()!.excluded).toBe(false);
    const m = (await db().collection('itemMarket').doc(itemId).get()).data()!;
    expect(m.sales.find((x: { t: string }) => x.t === r.data.transactionId).x).toBe(false);
    expect((await priceRow()).totalSales).toBe(4);
    const log = await db().collection('adminAuditLogs').where('target', '==', flagId).get();
    expect(log.docs.map((d) => d.data().action)).toContain('market.flag.reviewed');
    expect((await call(flags.GET, { token: admin.idToken, url: 'http://localhost/api/admin/market/flags?status=reviewed' })).data.flags.some((x: { id: string }) => x.id === flagId)).toBe(true);
  });
});
