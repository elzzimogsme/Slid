import 'server-only';
import { Timestamp, type Transaction } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { fail, idempotent, rateLimit, requireP2P } from './http';
import { getActiveQuests } from './catalog';
import { loadActor } from './effects';
import { transferItem } from './market';
import { getProfiles, mini, resolveUser } from './social';
import { moderateText } from '@/lib/moderation';
import { XP } from '@/lib/levels';

const db = () => adminDb();
import { TRADE_MAX_COINS, TRADE_MAX_ITEMS, TRADE_TTL_MS } from '@/lib/limits';
export { TRADE_MAX_COINS, TRADE_MAX_ITEMS, TRADE_TTL_MS };

export type TradeStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired' | 'completed' | 'disputed';

interface SideInput {
  items: string[];
  coins: number;
}

function validateSides(give: SideInput, get: SideInput) {
  for (const s of [give, get]) {
    if (!Array.isArray(s.items) || s.items.length > TRADE_MAX_ITEMS) throw fail(400, 'too_many_items', `Up to ${TRADE_MAX_ITEMS} items per side.`);
    if (new Set(s.items).size !== s.items.length) throw fail(400, 'duplicate_items', 'An item appears twice in the offer.');
    if (!Number.isInteger(s.coins) || s.coins < 0 || s.coins > TRADE_MAX_COINS) throw fail(400, 'bad_coins', `Coins per side must be 0–${TRADE_MAX_COINS.toLocaleString()}.`);
  }
  if (!give.items.length && !get.items.length) throw fail(400, 'empty_trade', 'A trade needs at least one collectible.');
  if (!give.items.length && !give.coins) throw fail(400, 'one_sided', 'Offer at least one collectible or some coins.');
  if (!get.items.length && !get.coins) throw fail(400, 'one_sided', 'Ask for at least one collectible or some coins.');
}

function snap(d: FirebaseFirestore.DocumentSnapshot) {
  const x = d.data()!;
  return { inventoryId: d.id, itemId: x.itemId, name: x.name, variant: x.variant ?? null, image: x.image, rarity: x.rarity, score: x.score, packName: x.packName };
}

/**
 * Reads and validates inventory docs inside a transaction.
 * An item is usable if it belongs to `owner` and is unlocked, or is already locked by this trade.
 */
async function readSide(tx: Transaction, owner: string, ids: string[], tradeId: string | null) {
  const refs = ids.map((id) => db().collection('inventory').doc(id));
  const docs = refs.length ? await tx.getAll(...refs) : [];
  for (const d of docs) {
    if (!d.exists || d.data()!.uid !== owner) throw fail(409, 'item_unavailable', 'One of the collectibles is no longer owned by that player.');
    const lock = d.data()!.lock;
    if (lock && !(lock.type === 'trade' && lock.id === tradeId)) throw fail(409, 'item_locked', `${d.data()!.name} is listed or part of another pending trade.`);
  }
  return docs;
}

function releaseLocks(tx: Transaction, docs: FirebaseFirestore.DocumentSnapshot[], tradeId: string) {
  for (const d of docs) if (d.exists && d.data()!.lock?.id === tradeId) tx.update(d.ref, { lock: null });
}

function event(tx: Transaction, tradeId: string, type: string, by: string, extra: Record<string, unknown> = {}) {
  tx.set(db().collection('tradeEvents').doc(), { tradeId, type, by, at: Timestamp.now(), ...extra });
}

/** Sandbox: validates a proposed trade without creating, locking or transferring anything. Always available. */
export async function previewTrade(uid: string, input: { to: string; give: SideInput; get: SideInput }) {
  validateSides(input.give, input.get);
  const to = await resolveUser(input.to);
  if (!to) throw fail(404, 'user_not_found', 'Player not found.');
  if (to === uid) throw fail(400, 'self', 'You cannot trade with yourself.');
  return db().runTransaction(async (tx) => {
    const mine = await readSide(tx, uid, input.give.items, null);
    const theirs = await readSide(tx, to, input.get.items, null);
    const me = await tx.get(db().collection('users').doc(uid));
    if ((me.data()!.coins ?? 0) < input.give.coins) throw fail(400, 'insufficient_coins', 'You do not have enough coins for this offer.');
    const sum = (d: FirebaseFirestore.DocumentSnapshot[]) => d.reduce((a, x) => a + (x.data()!.score ?? 0), 0);
    return { valid: true, give: { items: mine.map(snap), coins: input.give.coins, score: sum(mine) }, get: { items: theirs.map(snap), coins: input.get.coins, score: sum(theirs) } };
  });
}

export async function createTrade(uid: string, input: { to: string; give: SideInput; get: SideInput; message?: string }, requestId: string) {
  requireP2P();
  await rateLimit(`trade:${uid}`, 15, 3600, 'You have sent a lot of trade offers. Try again later.');
  validateSides(input.give, input.get);
  const to = await resolveUser(input.to);
  if (!to) throw fail(404, 'user_not_found', 'Player not found.');
  if (to === uid) throw fail(400, 'self', 'You cannot trade with yourself.');
  let message = '';
  if (input.message?.trim()) {
    const m = moderateText(input.message, { max: 200 });
    if (!m.ok) throw fail(400, 'message_blocked', m.reason);
    message = m.text;
  }
  const quests = await getActiveQuests();
  return db().runTransaction(async (tx) => {
    const idem = await idempotent<{ id: string }>(tx, uid, requestId, 'trade');
    const ref = db().collection('tradeRequests').doc();
    const [b1, b2] = await tx.getAll(db().collection('blocks').doc(`${uid}_${to}`), db().collection('blocks').doc(`${to}_${uid}`));
    const pending = await tx.get(db().collection('tradeRequests').where('fromUid', '==', uid).where('status', '==', 'pending').limit(21));
    const mine = await readSide(tx, uid, input.give.items, null);
    const theirs = await readSide(tx, to, input.get.items, null);
    const me = await loadActor(tx, uid, quests);
    const them = await loadActor(tx, to, quests);
    if (idem.previous) return idem.previous;
    if (b1.exists || b2.exists) throw fail(403, 'unavailable', 'You can’t trade with this player.');
    if (pending.size >= 20) throw fail(429, 'too_many_trades', 'You have 20 pending offers. Cancel some first.');
    if (me.user.marketRestricted) throw fail(403, 'market_restricted', 'Your trading access is restricted.');
    if (me.coins < input.give.coins) throw fail(400, 'insufficient_coins', 'You do not have enough coins for this offer.');
    const now = Timestamp.now();
    for (const d of mine) tx.update(d.ref, { lock: { type: 'trade', id: ref.id } });
    tx.set(ref, {
      participants: [uid, to],
      fromUid: uid,
      toUid: to,
      from: { uid, username: me.username, avatar: me.profile.avatar ?? null },
      to: { uid: to, username: them.username, avatar: them.profile.avatar ?? null },
      offer: { items: mine.map(snap), coins: input.give.coins },
      request: { items: theirs.map(snap), coins: input.get.coins },
      message,
      status: 'pending',
      revision: 1,
      confirmations: { [uid]: 1 },
      lastActor: uid,
      createdAt: now,
      updatedAt: now,
      expiresAt: Timestamp.fromMillis(now.toMillis() + TRADE_TTL_MS),
    });
    event(tx, ref.id, 'created', uid, { revision: 1 });
    them.notify({ type: 'trade_offer', title: 'New trade offer', body: `${me.username} sent you a trade offer.`, link: `/trades/${ref.id}` });
    them.commit(tx);
    const res = { id: ref.id };
    idem.save(res);
    return res;
  });
}

async function loadTrade(tx: Transaction, tradeId: string, uid: string) {
  const ref = db().collection('tradeRequests').doc(tradeId);
  const s = await tx.get(ref);
  if (!s.exists || !(s.data()!.participants as string[]).includes(uid)) throw fail(404, 'not_found', 'Trade not found.');
  return { ref, t: s.data()! };
}

/** Either participant can change the offer. Changing it resets both confirmations. */
export async function counterTrade(uid: string, tradeId: string, input: { give: SideInput; get: SideInput; revision: number }) {
  requireP2P();
  validateSides(input.give, input.get);
  const quests = await getActiveQuests();
  return db().runTransaction(async (tx) => {
    const { ref, t } = await loadTrade(tx, tradeId, uid);
    if (t.status !== 'pending') throw fail(409, 'trade_closed', `This trade is ${t.status}.`);
    if (t.expiresAt.toMillis() < Date.now()) throw fail(409, 'trade_expired', 'This trade expired.');
    const other = t.fromUid === uid ? t.toUid : t.fromUid;
    const amFrom = t.fromUid === uid;
    const oldIds = [...t.offer.items, ...t.request.items].map((i: { inventoryId: string }) => i.inventoryId);
    const oldDocs = oldIds.length ? await tx.getAll(...oldIds.map((id) => db().collection('inventory').doc(id))) : [];
    const mine = await readSide(tx, uid, input.give.items, tradeId);
    const theirs = await readSide(tx, other, input.get.items, tradeId);
    const me = await loadActor(tx, uid, quests);
    const them = await loadActor(tx, other, quests);
    if (t.revision !== input.revision) throw fail(409, 'trade_changed', 'The offer changed. Review the latest version first.');
    if (me.coins < input.give.coins) throw fail(400, 'insufficient_coins', 'You do not have enough coins for this offer.');
    // Release every lock held by this trade, then lock only the modifier's side (they consent to it).
    releaseLocks(tx, oldDocs, tradeId);
    const now = Timestamp.now();
    for (const d of mine) tx.update(d.ref, { lock: { type: 'trade', id: tradeId } });
    const revision = t.revision + 1;
    const mySide = { items: mine.map(snap), coins: input.give.coins };
    const theirSide = { items: theirs.map(snap), coins: input.get.coins };
    tx.update(ref, {
      offer: amFrom ? mySide : theirSide,
      request: amFrom ? theirSide : mySide,
      revision,
      confirmations: { [uid]: revision },
      lastActor: uid,
      updatedAt: now,
      expiresAt: Timestamp.fromMillis(now.toMillis() + TRADE_TTL_MS),
    });
    event(tx, tradeId, 'modified', uid, { revision });
    them.notify({ type: 'trade_modified', title: 'Trade offer changed', body: `${me.username} changed the trade. Review it before accepting.`, link: `/trades/${tradeId}` });
    them.commit(tx);
    return { revision };
  });
}

/**
 * Confirms the exact revision the user reviewed. When both players have confirmed the same
 * revision, the exchange executes atomically in this same transaction.
 */
export async function acceptTrade(uid: string, tradeId: string, revision: number) {
  requireP2P();
  const quests = await getActiveQuests();
  return db().runTransaction(async (tx) => {
    const { ref, t } = await loadTrade(tx, tradeId, uid);
    if (t.status !== 'pending') throw fail(409, 'trade_closed', `This trade is ${t.status}.`);
    if (t.expiresAt.toMillis() < Date.now()) throw fail(409, 'trade_expired', 'This trade expired.');
    const other = t.fromUid === uid ? t.toUid : t.fromUid;
    const offerIds = t.offer.items.map((i: { inventoryId: string }) => i.inventoryId);
    const requestIds = t.request.items.map((i: { inventoryId: string }) => i.inventoryId);
    const fromDocs = await readSide(tx, t.fromUid, offerIds, tradeId);
    const toDocs = await readSide(tx, t.toUid, requestIds, tradeId);
    const [b1, b2] = await tx.getAll(db().collection('blocks').doc(`${uid}_${other}`), db().collection('blocks').doc(`${other}_${uid}`));
    const fromA = await loadActor(tx, t.fromUid, quests);
    const toA = await loadActor(tx, t.toUid, quests);
    if (t.revision !== revision) throw fail(409, 'trade_changed', 'The offer changed. Review the latest version before accepting.');
    if (b1.exists || b2.exists) throw fail(403, 'unavailable', 'You can’t trade with this player.');
    const confirmations = { ...(t.confirmations ?? {}), [uid]: revision };
    const now = Timestamp.now();
    const bothConfirmed = confirmations[t.fromUid] === revision && confirmations[t.toUid] === revision;
    if (!bothConfirmed) {
      const myDocs = uid === t.fromUid ? fromDocs : toDocs;
      for (const d of myDocs) tx.update(d.ref, { lock: { type: 'trade', id: tradeId } });
      tx.update(ref, { confirmations, updatedAt: now, lastActor: uid });
      event(tx, tradeId, 'confirmed', uid, { revision });
      (uid === t.fromUid ? toA : fromA).notify({ type: 'trade_confirmed', title: 'Trade confirmed', body: `${uid === t.fromUid ? fromA.username : toA.username} confirmed the trade. Your turn.`, link: `/trades/${tradeId}` });
      (uid === t.fromUid ? toA : fromA).commit(tx);
      return { status: 'pending' as TradeStatus, waitingFor: other };
    }
    // ---- Execute: every check above ran inside this transaction, so this is all-or-nothing. ----
    if (fromA.coins < t.offer.coins || toA.coins < t.request.coins) throw fail(409, 'insufficient_coins', 'A player no longer has enough coins for this trade.');
    if (t.offer.coins) {
      fromA.addCoins(-t.offer.coins, 'trade_out', { tradeId });
      toA.addCoins(t.offer.coins, 'trade_in', { tradeId });
    }
    if (t.request.coins) {
      toA.addCoins(-t.request.coins, 'trade_out', { tradeId });
      fromA.addCoins(t.request.coins, 'trade_in', { tradeId });
    }
    for (const d of fromDocs) transferItem(tx, d.ref, d.data()!, fromA, toA, 'trade');
    for (const d of toDocs) transferItem(tx, d.ref, d.data()!, toA, fromA, 'trade');
    tx.update(ref, { status: 'completed', confirmations, completedAt: now, updatedAt: now, lastActor: uid });
    event(tx, tradeId, 'completed', uid, { revision, offer: offerIds, request: requestIds, offerCoins: t.offer.coins, requestCoins: t.request.coins });
    tx.set(db().collection('marketTransactions').doc(), {
      type: 'trade', tradeId, participants: [t.fromUid, t.toUid], fromUid: t.fromUid, toUid: t.toUid, offer: t.offer, request: t.request, at: now,
    });
    for (const [a, b] of [[fromA, toA], [toA, fromA]] as const) {
      a.stat('tradesCompleted');
      a.event('complete_trade');
      a.event('market_transaction');
      a.addXp(XP.tradeCompleted);
      a.notify({ type: 'trade_completed', title: 'Trade completed', body: `Your trade with ${b.username} is complete.`, link: `/trades/${tradeId}` });
      a.post({ type: 'trade', text: `completed a trade with ${b.username}` });
      a.commit(tx);
    }
    return { status: 'completed' as TradeStatus };
  });
}

export async function closeTrade(uid: string, tradeId: string, action: 'decline' | 'cancel') {
  return db().runTransaction(async (tx) => {
    const { ref, t } = await loadTrade(tx, tradeId, uid);
    const ids = [...t.offer.items, ...t.request.items].map((i: { inventoryId: string }) => i.inventoryId);
    const docs = ids.length ? await tx.getAll(...ids.map((id) => db().collection('inventory').doc(id))) : [];
    const other = t.fromUid === uid ? t.toUid : t.fromUid;
    const actorProfile = await tx.get(db().collection('profiles').doc(uid));
    if (t.status !== 'pending') throw fail(409, 'trade_closed', `This trade is already ${t.status}.`);
    if (action === 'decline' && t.toUid !== uid) throw fail(403, 'forbidden', 'Only the recipient can decline. Use cancel instead.');
    const status: TradeStatus = action === 'decline' ? 'declined' : 'cancelled';
    releaseLocks(tx, docs, tradeId);
    tx.update(ref, { status, updatedAt: Timestamp.now(), lastActor: uid });
    event(tx, tradeId, status, uid);
    tx.set(db().collection('notifications').doc(), {
      uid: other, type: `trade_${status}`, title: status === 'declined' ? 'Trade declined' : 'Trade cancelled',
      body: `${actorProfile.data()!.username} ${status} the trade.`, link: `/trades/${tradeId}`, image: null, read: false, at: Timestamp.now(),
    });
    return { status };
  });
}

async function expireOne(ref: FirebaseFirestore.DocumentReference): Promise<boolean> {
  return db().runTransaction(async (tx) => {
    const t = await tx.get(ref);
    if (!t.exists || t.data()!.status !== 'pending' || t.data()!.expiresAt.toMillis() >= Date.now()) return false;
    const ids = [...t.data()!.offer.items, ...t.data()!.request.items].map((i: { inventoryId: string }) => i.inventoryId);
    const docs = ids.length ? await tx.getAll(...ids.map((id: string) => db().collection('inventory').doc(id))) : [];
    releaseLocks(tx, docs, ref.id);
    tx.update(ref, { status: 'expired', updatedAt: Timestamp.now() });
    event(tx, ref.id, 'expired', 'system');
    return true;
  });
}

/** Expires stale pending trades and releases their locks. Runs from the cron route. */
export async function expireTrades(limit = 100) {
  const s = await db().collection('tradeRequests').where('status', '==', 'pending').where('expiresAt', '<', Timestamp.now()).limit(limit).get();
  let n = 0;
  for (const d of s.docs) if (await expireOne(d.ref)) n++;
  return { expired: n };
}

/**
 * On-demand expiry for specific trades (e.g. the ones locking a player's items), so items are
 * released as soon as the owner looks at them instead of waiting for the next cron run.
 */
export async function expireIfDue(tradeIds: string[]) {
  const ids = [...new Set(tradeIds)].slice(0, 50);
  if (!ids.length) return 0;
  const snaps = await db().getAll(...ids.map((id) => db().collection('tradeRequests').doc(id)));
  const due = snaps.filter((d) => d.exists && d.data()!.status === 'pending' && d.data()!.expiresAt.toMillis() < Date.now());
  let n = 0;
  for (const d of due) if (await expireOne(d.ref)) n++;
  return n;
}

export async function disputeTrade(uid: string, tradeId: string, reason: string) {
  const m = moderateText(reason, { max: 1000, min: 10, allowNewlines: true });
  if (!m.ok) throw fail(400, 'bad_reason', m.ok === false ? m.reason : 'Describe the problem.');
  return db().runTransaction(async (tx) => {
    const { ref, t } = await loadTrade(tx, tradeId, uid);
    if (t.status !== 'completed') throw fail(409, 'not_completed', 'Only completed trades can be disputed. Decline or cancel pending trades instead.');
    tx.update(ref, { status: 'disputed', disputedBy: uid, updatedAt: Timestamp.now() });
    tx.set(db().collection('reports').doc(), { reporterUid: uid, targetType: 'trade', targetId: tradeId, reason: 'trade_dispute', details: m.text, status: 'open', priority: 'high', at: Timestamp.now() });
    event(tx, tradeId, 'disputed', uid);
    return { status: 'disputed' };
  });
}

function serializeTrade(d: FirebaseFirestore.DocumentSnapshot, uid: string) {
  const t = d.data()!;
  const expired = t.status === 'pending' && t.expiresAt.toMillis() < Date.now();
  return {
    id: d.id,
    status: (expired ? 'expired' : t.status) as TradeStatus,
    direction: t.fromUid === uid ? 'outgoing' : 'incoming',
    from: t.from,
    to: t.to,
    offer: t.offer,
    request: t.request,
    message: t.message ?? '',
    revision: t.revision,
    confirmations: t.confirmations ?? {},
    lastActor: t.lastActor,
    createdAt: t.createdAt.toMillis(),
    updatedAt: t.updatedAt.toMillis(),
    expiresAt: t.expiresAt.toMillis(),
    completedAt: t.completedAt?.toMillis?.() ?? null,
  };
}
export type TradeView = ReturnType<typeof serializeTrade>;

export async function listTrades(uid: string) {
  const q = () => db().collection('tradeRequests').where('participants', 'array-contains', uid).orderBy('updatedAt', 'desc').limit(100).get();
  let s = await q();
  const stale = s.docs.filter((d) => d.data().status === 'pending' && d.data().expiresAt.toMillis() < Date.now()).map((d) => d.id);
  if (stale.length && (await expireIfDue(stale))) s = await q();
  const all = s.docs.map((d) => serializeTrade(d, uid));
  return {
    incoming: all.filter((t) => t.status === 'pending' && t.direction === 'incoming'),
    outgoing: all.filter((t) => t.status === 'pending' && t.direction === 'outgoing'),
    history: all.filter((t) => t.status !== 'pending'),
  };
}

export async function getTrade(uid: string, tradeId: string) {
  const d = await db().collection('tradeRequests').doc(tradeId).get();
  if (!d.exists || !(d.data()!.participants as string[]).includes(uid)) throw fail(404, 'not_found', 'Trade not found.');
  const events = await db().collection('tradeEvents').where('tradeId', '==', tradeId).orderBy('at', 'asc').limit(100).get();
  const profiles = await getProfiles(d.data()!.participants);
  return {
    trade: serializeTrade(d, uid),
    profiles: Object.fromEntries([...profiles.entries()].map(([k, v]) => [k, mini(v)])),
    events: events.docs.map((e) => ({ type: e.data().type, by: e.data().by, revision: e.data().revision ?? null, at: e.data().at.toMillis() })),
  };
}
