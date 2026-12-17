import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { call, player, rid } from './helpers';
import { adminDb } from '@/lib/server/admin';
import * as friends from '@/app/api/friends/route';
import * as messages from '@/app/api/messages/route';
import * as notifications from '@/app/api/notifications/route';
import * as open from '@/app/api/packs/[id]/open/route';
import * as inventory from '@/app/api/inventory/route';
import * as listings from '@/app/api/market/listings/route';
import * as listing from '@/app/api/market/listings/[id]/route';
import * as buy from '@/app/api/market/listings/[id]/buy/route';
import * as trades from '@/app/api/trades/route';
import * as trade from '@/app/api/trades/[id]/route';
import * as preview from '@/app/api/trades/preview/route';
import * as feed from '@/app/api/feed/route';
import * as reports from '@/app/api/reports/route';

type P = Awaited<ReturnType<typeof player>>;

async function itemsOf(p: P) {
  const r = await call(inventory.GET, { token: p.idToken });
  return r.data.items as { id: string; itemId: string; lock: unknown }[];
}
async function openSome(p: P, qty = 2) {
  const r = await call(open.POST, { token: p.idToken, params: { id: 'lambo' }, body: { qty, requestId: rid() } });
  expect(r.ok).toBe(true);
  return r.data.openings as { inventoryId: string }[];
}
const coins = async (p: P) => (await adminDb().collection('users').doc(p.uid).get()).data()!.coins as number;

describe('friends, blocking and messaging', () => {
  let a: P, b: P, c: P;
  beforeAll(async () => {
    [a, b, c] = await Promise.all([player('alice'), player('bob'), player('carol')]);
  });

  it('two accounts can add each other (by SLID ID) and duplicates are rejected', async () => {
    const r = await call(friends.POST, { token: a.idToken, body: { action: 'request', target: b.slidId } });
    expect(r.data.status).toBe('pending');
    const dup = await call(friends.POST, { token: a.idToken, body: { action: 'request', target: b.username } });
    expect(dup.error).toBe('already_requested');
    const incoming = await call(friends.GET, { token: b.idToken });
    expect(incoming.data.incoming.map((x: { profile: { uid: string } }) => x.profile.uid)).toContain(a.uid);
    const acc = await call(friends.POST, { token: b.idToken, body: { action: 'accept', target: a.uid } });
    expect(acc.data.status).toBe('accepted');
    const list = await call(friends.GET, { token: a.idToken });
    expect(list.data.friends.map((f: { uid: string }) => f.uid)).toContain(b.uid);
  });

  it('declining works and non-friends cannot message', async () => {
    await call(friends.POST, { token: c.idToken, body: { action: 'request', target: a.username } });
    const d = await call(friends.POST, { token: a.idToken, body: { action: 'decline', target: c.uid } });
    expect(d.data.status).toBe('declined');
    const m = await call(messages.POST, { token: c.idToken, body: { to: a.uid, text: 'hi' } });
    expect(m.error).toBe('not_friends');
  });

  it('friends can message; recipient gets a notification and unread count', async () => {
    const m = await call(messages.POST, { token: a.idToken, body: { to: b.uid, text: 'gg on that pull' } });
    expect(m.ok).toBe(true);
    const conv = await adminDb().collection('conversations').doc(m.data.conversationId).get();
    expect(conv.data()!.unread[b.uid]).toBeGreaterThanOrEqual(1);
    const msgs = await conv.ref.collection('messages').get();
    expect(msgs.docs.map((d) => d.data().text)).toContain('gg on that pull');
    const n = await call(notifications.GET, { token: b.idToken });
    expect(n.data.notifications.some((x: { type: string }) => x.type === 'message')).toBe(true);
  });

  it('blocks off-platform cash offers in messages', async () => {
    const m = await call(messages.POST, { token: a.idToken, body: { to: b.uid, text: 'I will pay you $20 on paypal for it' } });
    expect(m.error).toBe('message_blocked');
  });

  it('blocked users can no longer contact you', async () => {
    const r = await call(friends.POST, { token: b.idToken, body: { action: 'block', target: a.uid } });
    expect(r.data.blocked).toBe(true);
    const m = await call(messages.POST, { token: a.idToken, body: { to: b.uid, text: 'hello?' } });
    expect(m.error).toBe('blocked');
    const fr = await call(friends.POST, { token: a.idToken, body: { action: 'request', target: b.username } });
    expect(fr.error).toBe('unavailable');
  });

  it('community posts are moderated and reportable', async () => {
    const bad = await call(feed.POST, { token: c.idToken, body: { text: 'selling my lambo for $50 cashapp', visibility: 'public' } });
    expect(bad.error).toBe('post_blocked');
    const ok = await call(feed.POST, { token: c.idToken, body: { text: 'First pull of the day!', visibility: 'public' } });
    expect(ok.ok).toBe(true);
    const rep = await call(reports.POST, { token: a.idToken, body: { targetType: 'post', targetId: ok.data.id, reason: 'spam' } });
    expect(rep.ok).toBe(true);
  });
});

describe('marketplace', () => {
  let s: P, b: P, b2: P;
  beforeAll(async () => {
    [s, b, b2] = await Promise.all([player('seller'), player('buyer'), player('buyer2')]);
  });
  afterEach(() => {
    delete process.env.SLID_ENABLE_P2P_TRANSFERS;
  });

  it('lists only owned, unlocked items, never twice', async () => {
    const [o] = await openSome(s, 1);
    const notMine = await call(listings.POST, { token: b.idToken, body: { inventoryId: o.inventoryId, price: 300, requestId: rid() } });
    expect(notMine.error).toBe('not_owner');
    const l = await call(listings.POST, { token: s.idToken, body: { inventoryId: o.inventoryId, price: 300, description: 'Clean copy', requestId: rid() } });
    expect(l.ok).toBe(true);
    const twice = await call(listings.POST, { token: s.idToken, body: { inventoryId: o.inventoryId, price: 200, requestId: rid() } });
    expect(twice.error).toBe('item_locked');
    const edit = await call(listing.PATCH, { token: s.idToken, params: { id: l.data.id }, body: { price: 250 } });
    expect(edit.ok).toBe(true);
    const otherEdit = await call(listing.PATCH, { token: b.idToken, params: { id: l.data.id }, body: { price: 1 } });
    expect(otherEdit.error).toBe('not_found');
  });

  it('purchases are refused while the transfer feature flag is off', async () => {
    const [o] = await openSome(s, 1);
    const l = await call(listings.POST, { token: s.idToken, body: { inventoryId: o.inventoryId, price: 120, requestId: rid() } });
    const r = await call(buy.POST, { token: b.idToken, params: { id: l.data.id }, body: { price: 120, requestId: rid() } });
    expect(r.status).toBe(403);
    expect(r.error).toBe('feature_disabled');
  });

  it('with the flag on: atomic purchase moves the item and coins (5% fee), and two buyers cannot both win', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    const [o] = await openSome(s, 1);
    const l = await call(listings.POST, { token: s.idToken, body: { inventoryId: o.inventoryId, price: 200, requestId: rid() } });
    const [sellerBefore, b1Before, b2Before] = await Promise.all([coins(s), coins(b), coins(b2)]);
    const changed = await call(buy.POST, { token: b.idToken, params: { id: l.data.id }, body: { price: 150, requestId: rid() } });
    expect(changed.error).toBe('price_changed');
    const results = await Promise.all([
      call(buy.POST, { token: b.idToken, params: { id: l.data.id }, body: { price: 200, requestId: rid() } }),
      call(buy.POST, { token: b2.idToken, params: { id: l.data.id }, body: { price: 200, requestId: rid() } }),
    ]);
    const winners = results.filter((r) => r.ok);
    expect(winners).toHaveLength(1);
    expect(results.find((r) => !r.ok)!.error).toBe('listing_unavailable');
    const winner = results[0].ok ? b : b2;
    const loserBefore = results[0].ok ? b2Before : b1Before;
    const winnerBefore = results[0].ok ? b1Before : b2Before;
    const inv = await adminDb().collection('inventory').doc(o.inventoryId).get();
    expect(inv.data()!.uid).toBe(winner.uid);
    expect(inv.data()!.lock).toBeNull();
    expect(await coins(winner)).toBe(winnerBefore - 200);
    expect(await coins(results[0].ok ? b2 : b)).toBe(loserBefore);
    expect(await coins(s)).toBe(sellerBefore + 190 + 200); // price − 5% fee + First Sale achievement
    const doc = await adminDb().collection('marketListings').doc(l.data.id).get();
    expect(doc.data()!.status).toBe('sold');
  });

  it('cannot buy without enough coins', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    const [o] = await openSome(s, 1);
    const l = await call(listings.POST, { token: s.idToken, body: { inventoryId: o.inventoryId, price: 999_999, requestId: rid() } });
    const r = await call(buy.POST, { token: b.idToken, params: { id: l.data.id }, body: { price: 999_999, requestId: rid() } });
    expect(r.error).toBe('insufficient_coins');
  });
});

describe('player-to-player trading', () => {
  let a: P, b: P;
  afterEach(() => {
    delete process.env.SLID_ENABLE_P2P_TRANSFERS;
  });
  beforeAll(async () => {
    [a, b] = await Promise.all([player('trader_a'), player('trader_b')]);
    await openSome(a, 2);
    await openSome(b, 2);
  });

  it('is disabled by default, but the sandbox preview validates ownership', async () => {
    const [ai, bi] = [await itemsOf(a), await itemsOf(b)];
    const r = await call(trades.POST, { token: a.idToken, body: { to: b.username, give: { items: [ai[0].id], coins: 0 }, get: { items: [bi[0].id], coins: 0 }, requestId: rid() } });
    expect(r.error).toBe('feature_disabled');
    const p = await call(preview.POST, { token: a.idToken, body: { to: b.username, give: { items: [ai[0].id], coins: 0 }, get: { items: [bi[0].id], coins: 0 } } });
    expect(p.ok).toBe(true);
    const wrong = await call(preview.POST, { token: a.idToken, body: { to: b.username, give: { items: [bi[0].id], coins: 0 }, get: { items: [ai[0].id], coins: 0 } } });
    expect(wrong.error).toBe('item_unavailable');
  });

  it('both users must confirm the same revision; changes reset confirmation; execution is atomic', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    const [ai, bi] = [await itemsOf(a), await itemsOf(b)];
    const created = await call(trades.POST, {
      token: a.idToken,
      body: { to: b.username, give: { items: [ai[0].id], coins: 50 }, get: { items: [bi[0].id], coins: 0 }, message: 'fair swap?', requestId: rid() },
    });
    expect(created.ok).toBe(true);
    const id = created.data.id;
    // Offered item is now locked: it cannot be listed elsewhere.
    const listAttempt = await call(listings.POST, { token: a.idToken, body: { inventoryId: ai[0].id, price: 10, requestId: rid() } });
    expect(listAttempt.error).toBe('item_locked');
    // B counters (adds a second item from A). Revision bumps; A's earlier confirmation no longer counts.
    const counter = await call(trade.POST, { token: b.idToken, params: { id }, body: { action: 'counter', revision: 1, give: { items: [bi[0].id], coins: 0 }, get: { items: [ai[0].id, ai[1].id], coins: 50 } } });
    expect(counter.data.revision).toBe(2);
    // A tries to accept the old revision → rejected (cannot accept a modified offer without seeing it).
    const stale = await call(trade.POST, { token: a.idToken, params: { id }, body: { action: 'accept', revision: 1 } });
    expect(stale.error).toBe('trade_changed');
    const [aBefore, bBefore] = [await coins(a), await coins(b)];
    const done = await call(trade.POST, { token: a.idToken, params: { id }, body: { action: 'accept', revision: 2 } });
    expect(done.data.status).toBe('completed');
    const moved = await adminDb().getAll(...[ai[0].id, ai[1].id, bi[0].id].map((x) => adminDb().collection('inventory').doc(x)));
    expect(moved.map((d) => d.data()!.uid)).toEqual([b.uid, b.uid, a.uid]);
    expect(moved.every((d) => d.data()!.lock === null)).toBe(true);
    expect(await coins(a)).toBe(aBefore - 50 + 200); // + Handshake achievement
    expect(await coins(b)).toBe(bBefore + 50 + 200);
    // A completed trade can never be executed again.
    const again = await call(trade.POST, { token: b.idToken, params: { id }, body: { action: 'accept', revision: 2 } });
    expect(again.error).toBe('trade_closed');
    const events = await adminDb().collection('tradeEvents').where('tradeId', '==', id).get();
    expect(events.docs.map((d) => d.data().type).sort()).toEqual(['completed', 'created', 'modified']);
  });

  it('an item cannot be traded away twice by racing two trades', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    const c = await player('trader_c');
    await openSome(c, 1);
    const [ai, ci] = [await itemsOf(a), await itemsOf(c)];
    const free = ai.find((x) => !x.lock)!;
    const t1 = await call(trades.POST, { token: a.idToken, body: { to: b.username, give: { items: [free.id], coins: 0 }, get: { items: [], coins: 10 }, requestId: rid() } });
    expect(t1.ok).toBe(true);
    const t2 = await call(trades.POST, { token: a.idToken, body: { to: c.username, give: { items: [free.id], coins: 0 }, get: { items: [ci[0].id], coins: 0 }, requestId: rid() } });
    expect(t2.error).toBe('item_locked');
    const cancel = await call(trade.POST, { token: a.idToken, params: { id: t1.data.id }, body: { action: 'cancel' } });
    expect(cancel.data.status).toBe('cancelled');
    const inv = await adminDb().collection('inventory').doc(free.id).get();
    expect(inv.data()!.lock).toBeNull();
  });

  it('an expired trade releases its items as soon as the owner views inventory or trades', async () => {
    process.env.SLID_ENABLE_P2P_TRANSFERS = 'true';
    const ai = await itemsOf(a);
    const free = ai.find((x) => !x.lock)!;
    const t = await call(trades.POST, { token: a.idToken, body: { to: b.username, give: { items: [free.id], coins: 0 }, get: { items: [], coins: 5 }, requestId: rid() } });
    expect(t.ok).toBe(true);
    // Simulate 72h passing without the cron job running.
    await adminDb().collection('tradeRequests').doc(t.data.id).update({ expiresAt: new Date(Date.now() - 1000) });
    const inv = await call(inventory.GET, { token: a.idToken });
    expect(inv.data.items.find((x: { id: string }) => x.id === free.id).lock).toBeNull();
    const doc = await adminDb().collection('tradeRequests').doc(t.data.id).get();
    expect(doc.data()!.status).toBe('expired');
    // Accepting an expired trade is refused.
    const late = await call(trade.POST, { token: b.idToken, params: { id: t.data.id }, body: { action: 'accept', revision: 1 } });
    expect(late.error).toBe('trade_closed');
  });
});
