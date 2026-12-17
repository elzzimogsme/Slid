import 'server-only';
import { CAPPED, isEdition } from '@/lib/editions';
import { closeOffersIn } from './offers';
import { FLAG_LABEL, type SaleFlag } from '@/lib/valuation';
import { AggregateField, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { fail, p2pEnabled } from './http';
import { getAllPacks, getAllQuests, invalidateCatalog, oddsHash, type PackDoc } from './catalog';
import { revokeSessions, serializeProfile } from './account';
import { resolveUser } from './social';
import { serializeInv } from './progression';
import { CATEGORIES, scoreForUnits, validatePackOdds, type CatalogItem } from '@/lib/catalog';
import { isRarity } from '@/lib/rarity';
import { QUEST_EVENTS, type QuestDef } from '@/lib/progression';

const db = () => adminDb();

export async function audit(adminUid: string, action: string, target: string, details: Record<string, unknown> = {}) {
  await db().collection('adminAuditLogs').add({ adminUid, action, target, details, at: Timestamp.now() });
}

export async function overview() {
  const d = db();
  const dayAgo = Timestamp.fromMillis(Date.now() - 864e5);
  const weekAgo = Timestamp.fromMillis(Date.now() - 7 * 864e5);
  const [users, active24, active7, openings, openings24, reports, listings, trades, disputes, coins, errors, packs] = await Promise.all([
    d.collection('users').where('status', '==', 'active').count().get(),
    d.collection('profiles').where('lastSeen', '>=', dayAgo).count().get(),
    d.collection('profiles').where('lastSeen', '>=', weekAgo).count().get(),
    d.collection('openings').count().get(),
    d.collection('openings').where('at', '>=', dayAgo).count().get(),
    d.collection('reports').where('status', '==', 'open').count().get(),
    d.collection('marketListings').where('status', '==', 'active').count().get(),
    d.collection('tradeRequests').where('status', '==', 'completed').count().get(),
    d.collection('tradeRequests').where('status', '==', 'disputed').count().get(),
    d.collection('users').aggregate({ total: AggregateField.sum('coins') }).get(),
    d.collection('errorLogs').orderBy('at', 'desc').limit(10).get(),
    getAllPacks(),
  ]);
  const questClaims = await d.collection('userQuests').where('claimed', '==', true).where('updatedAt', '>=', dayAgo).count().get();
  return {
    users: users.data().count,
    active24h: active24.data().count,
    active7d: active7.data().count,
    openings: openings.data().count,
    openings24h: openings24.data().count,
    openReports: reports.data().count,
    activeListings: listings.data().count,
    completedTrades: trades.data().count,
    disputedTrades: disputes.data().count,
    coinsInCirculation: coins.data().total ?? 0,
    questClaims24h: questClaims.data().count,
    popularPacks: packs.map((p) => ({ id: p.id, name: p.name, opens: p.opens ?? 0, published: p.published })).sort((a, b) => b.opens - a.opens),
    errors: errors.docs.map((e) => ({ id: e.id, message: e.data().message, path: e.data().path ?? null, at: e.data().at.toMillis() })),
    flags: { p2pTransfers: p2pEnabled() },
  };
}

export async function searchUsersAdmin(q: string) {
  const query = q.trim();
  let uids: string[] = [];
  if (query.length >= 20 && /^[A-Za-z0-9]+$/.test(query)) uids = [query];
  const resolved = await resolveUser(query);
  if (resolved) uids.push(resolved);
  const lower = query.toLowerCase();
  const prefix = await db().collection('profiles').where('usernameLower', '>=', lower).where('usernameLower', '<', lower + '\uf8ff').limit(20).get();
  uids.push(...prefix.docs.map((d) => d.id));
  uids = [...new Set(uids)];
  const docs = uids.length ? await db().getAll(...uids.map((u) => db().collection('users').doc(u))) : [];
  const profiles = uids.length ? await db().getAll(...uids.map((u) => db().collection('profiles').doc(u))) : [];
  return docs
    .map((u, i) => (u.exists && profiles[i].exists ? { uid: u.id, username: profiles[i].data()!.username, slidId: profiles[i].data()!.slidId, status: u.data()!.status, coins: u.data()!.coins, marketRestricted: !!u.data()!.marketRestricted, createdAt: u.data()!.createdAt.toMillis() } : null))
    .filter(Boolean);
}

export async function userDetail(uid: string) {
  const d = db();
  const [u, p] = await d.getAll(d.collection('users').doc(uid), d.collection('profiles').doc(uid));
  if (!u.exists) throw fail(404, 'not_found', 'User not found.');
  const [inv, ledger, openings, security, reportsAgainst, reportsBy] = await Promise.all([
    d.collection('inventory').where('uid', '==', uid).limit(300).get(),
    d.collection('coinLedger').where('uid', '==', uid).orderBy('at', 'desc').limit(50).get(),
    d.collection('openings').where('uid', '==', uid).orderBy('at', 'desc').limit(30).get(),
    d.collection('securityEvents').where('uid', '==', uid).orderBy('at', 'desc').limit(20).get(),
    d.collection('reports').where('targetUid', '==', uid).orderBy('at', 'desc').limit(20).get(),
    d.collection('reports').where('reporterUid', '==', uid).orderBy('at', 'desc').limit(20).get(),
  ]);
  const ts = (x: FirebaseFirestore.DocumentData) => ({ ...x, at: x.at?.toMillis?.() ?? null });
  const user = u.data()!;
  return {
    // Email is shown masked; phone numbers are never stored by slid.
    user: { uid, status: user.status, coins: user.coins, marketRestricted: !!user.marketRestricted, createdAt: user.createdAt.toMillis(), email: user.email ? user.email.replace(/^(.{2}).*(@.*)$/, '$1•••$2') : null },
    profile: p.exists ? serializeProfile(p.data()!, true) : null,
    inventory: inv.docs.map(serializeInv),
    ledger: ledger.docs.map((x) => ({ id: x.id, ...ts(x.data()) })),
    openings: openings.docs.map((x) => ({ id: x.id, ...ts(x.data()) })),
    security: security.docs.map((x) => ({ id: x.id, ...ts(x.data()) })),
    reportsAgainst: reportsAgainst.docs.map((x) => ({ id: x.id, ...ts(x.data()) })),
    reportsBy: reportsBy.docs.map((x) => ({ id: x.id, ...ts(x.data()) })),
  };
}

export async function setUserStatus(adminUid: string, uid: string, action: 'suspend' | 'reinstate' | 'restrict_market' | 'unrestrict_market', reason: string) {
  const ref = db().collection('users').doc(uid);
  const s = await ref.get();
  if (!s.exists) throw fail(404, 'not_found', 'User not found.');
  if (action === 'suspend') {
    await ref.update({ status: 'suspended', suspendedAt: Timestamp.now(), suspendReason: reason });
    await revokeSessions(uid, 'admin');
    const listings = await db().collection('marketListings').where('sellerUid', '==', uid).where('status', '==', 'active').get();
    await Promise.all(listings.docs.map((l) => l.ref.update({ status: 'paused', updatedAt: Timestamp.now() })));
  } else if (action === 'reinstate') await ref.update({ status: 'active', suspendedAt: null, suspendReason: null });
  else await ref.update({ marketRestricted: action === 'restrict_market' });
  await audit(adminUid, `user.${action}`, uid, { reason });
  return { ok: true };
}

export async function listReports(status: string) {
  const s = await db().collection('reports').where('status', '==', status).orderBy('at', 'desc').limit(100).get();
  return s.docs.map((d) => ({ id: d.id, ...d.data(), at: d.data().at.toMillis(), resolvedAt: d.data().resolvedAt?.toMillis?.() ?? null }));
}

export async function resolveReport(adminUid: string, reportId: string, input: { resolution: 'actioned' | 'dismissed'; note: string; removeContent?: boolean }) {
  const ref = db().collection('reports').doc(reportId);
  const s = await ref.get();
  if (!s.exists) throw fail(404, 'not_found', 'Report not found.');
  const r = s.data()!;
  if (input.removeContent) await removeContent(adminUid, r.targetType, r.targetId, r.snapshot?.conversationId);
  await ref.update({ status: input.resolution, resolvedBy: adminUid, resolvedAt: Timestamp.now(), note: input.note.slice(0, 500) });
  if (input.resolution === 'actioned' && r.targetUid) {
    await db().collection('profiles').doc(r.targetUid).set({ reputation: { reportsUpheld: FieldValue.increment(1) } }, { merge: true });
  }
  await audit(adminUid, `report.${input.resolution}`, reportId, { targetType: r.targetType, targetId: r.targetId, removeContent: !!input.removeContent, note: input.note });
  return { ok: true };
}

export async function removeContent(adminUid: string, type: string, id: string, conversationId?: string) {
  const now = Timestamp.now();
  if (type === 'listing') {
    await db().runTransaction(async (tx) => {
      const l = await tx.get(db().collection('marketListings').doc(id));
      if (!l.exists) return;
      const invRef = db().collection('inventory').doc(l.data()!.inventoryId);
      const inv = await tx.get(invRef);
      const offers = await tx.get(db().collection('marketOffers').where('listingId', '==', id).limit(200));
      if (inv.exists && inv.data()!.lock?.id === id) tx.update(invRef, { lock: null });
      if (l.data()!.status === 'active' || l.data()!.status === 'paused') tx.update(l.ref, { status: 'removed', removedBy: adminUid, updatedAt: now });
      closeOffersIn(tx, offers, 'listing_removed');
    });
  } else if (type === 'post') await db().collection('posts').doc(id).update({ removed: true, removedBy: adminUid, removedAt: now });
  else if (type === 'comment') await db().collection('comments').doc(id).update({ removed: true, removedBy: adminUid });
  else if (type === 'message' && conversationId) await db().collection('conversations').doc(conversationId).collection('messages').doc(id).update({ deleted: true, text: '', attachment: null, removedBy: 'moderator' });
  else throw fail(400, 'bad_target', 'This content type cannot be removed.');
  await audit(adminUid, 'content.remove', `${type}/${id}`);
}

// ---------------------------------------------------------------------------------------------
// Packs — every change that affects odds or cost creates a new immutable version.
// Historical openings keep their packVersion + oddsHash and are never rewritten.
// ---------------------------------------------------------------------------------------------
/** Edition and supply cap for one pack item. Limited and numbered editions must declare a cap. */
function editionFields(i: Partial<CatalogItem>): Pick<CatalogItem, 'edition' | 'maxSupply'> {
  const edition = i.edition ?? 'standard';
  if (!isEdition(edition)) throw fail(400, 'bad_item', `Invalid edition for ${i.id}.`);
  const max = i.maxSupply ?? undefined;
  if (max !== undefined && max !== null && (!Number.isInteger(max) || max < 1 || max > 10_000_000)) throw fail(400, 'bad_item', `Max supply for ${i.id} must be 1–10,000,000.`);
  if (CAPPED.includes(edition) && !max) throw fail(400, 'bad_item', `${i.name ?? i.id}: limited and numbered editions need a max supply.`);
  return { ...(edition !== 'standard' ? { edition } : {}), ...(max ? { maxSupply: max } : {}) };
}

export async function savePack(adminUid: string, input: Partial<PackDoc> & { id: string }) {
  if (!/^[a-z0-9-]{2,40}$/.test(input.id)) throw fail(400, 'bad_id', 'Pack ids are 2–40 lowercase letters, numbers or dashes.');
  const ref = db().collection('packs').doc(input.id);
  const items: CatalogItem[] = (input.items ?? []).map((i) => {
    if (!/^[a-z0-9-]{2,40}$/.test(i.id)) throw fail(400, 'bad_item', `Invalid item id "${i.id}".`);
    if (!isRarity(i.rarity)) throw fail(400, 'bad_item', `Invalid rarity for ${i.id}.`);
    if (!(CATEGORIES as readonly string[]).includes(i.category)) throw fail(400, 'bad_item', `Invalid category for ${i.id}.`);
    if (!Number.isInteger(i.units) || i.units <= 0) throw fail(400, 'bad_item', `Odds for ${i.id} must be a positive whole number of units.`);
    return {
      id: i.id, name: String(i.name).slice(0, 80), variant: i.variant ? String(i.variant).slice(0, 30) : undefined, rarity: i.rarity, units: i.units,
      image: String(i.image), category: i.category, description: String(i.description ?? '').slice(0, 300), score: Number.isInteger(i.score) && i.score > 0 ? i.score : scoreForUnits(i.units),
      ...editionFields(i),
    };
  });
  if (new Set(items.map((i) => i.id)).size !== items.length) throw fail(400, 'duplicate_items', 'Item ids must be unique.');
  const odds = validatePackOdds(items);
  if (!items.length || !odds.ok) throw fail(400, 'bad_odds', `Odds must total exactly 1,000,000 units (100%). Current total: ${odds.total.toLocaleString()}.`);
  if (!Number.isInteger(input.cost) || input.cost! < 1 || input.cost! > 100_000) throw fail(400, 'bad_cost', 'Cost must be 1–100,000 coins.');
  // Item ids are global (inventory references them); they may not move between packs.
  const all = await getAllPacks();
  for (const p of all) if (p.id !== input.id) for (const i of items) if (p.items.some((x) => x.id === i.id)) throw fail(409, 'item_in_other_pack', `Item id ${i.id} belongs to ${p.name}.`);
  const result = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const capped = items.filter((i) => i.maxSupply);
    const supplies = capped.length ? await tx.getAll(...capped.map((i) => db().collection('itemSupply').doc(i.id))) : [];
    supplies.forEach((sp, k) => {
      const issued = sp.data()?.issued ?? 0;
      if (capped[k].maxSupply! < issued) throw fail(400, 'bad_supply', `${capped[k].name}: max supply cannot be below the ${issued.toLocaleString()} copies already issued.`);
    });
    const cur = s.data() as PackDoc | undefined;
    const hash = oddsHash(items);
    const versionChange = !cur || cur.oddsHash !== hash || cur.cost !== input.cost || JSON.stringify(cur.items.map((i) => [i.id, i.rarity])) !== JSON.stringify(items.map((i) => [i.id, i.rarity]));
    const version = cur ? (versionChange ? cur.version + 1 : cur.version) : 1;
    const now = Timestamp.now();
    const doc = {
      id: input.id, name: String(input.name ?? cur?.name ?? input.id).slice(0, 60), description: String(input.description ?? cur?.description ?? '').slice(0, 400),
      cost: input.cost!, art: String(input.art ?? cur?.art ?? ''), theme: String(input.theme ?? cur?.theme ?? '#4C9BFF'),
      category: (CATEGORIES as readonly string[]).includes(input.category as string) ? input.category : cur?.category ?? 'Other',
      collection: String(input.collection ?? cur?.collection ?? `${input.name} Collection`).slice(0, 60),
      tags: Array.isArray(input.tags) ? input.tags.filter((t) => ['featured', 'new', 'popular', 'limited'].includes(t)) : cur?.tags ?? [],
      published: typeof input.published === 'boolean' ? input.published : cur?.published ?? false,
      items, version, oddsHash: hash, order: cur?.order ?? all.length, updatedAt: now, ...(cur ? {} : { createdAt: now, supplyReady: true }),
    };
    tx.set(ref, doc, { merge: true });
    if (versionChange) tx.set(db().collection('packVersions').doc(`${input.id}_${version}`), { packId: input.id, version, items, cost: input.cost, oddsHash: hash, at: now, by: adminUid });
    for (const it of items) tx.set(db().collection('items').doc(it.id), { ...it, packId: input.id, packName: doc.name }, { merge: true });
    return { version, versionChange };
  });
  invalidateCatalog();
  await audit(adminUid, 'pack.save', input.id, { version: result.version, newVersion: result.versionChange, published: input.published });
  return result;
}

export async function setPackPublished(adminUid: string, packId: string, published: boolean) {
  const ref = db().collection('packs').doc(packId);
  if (!(await ref.get()).exists) throw fail(404, 'not_found', 'Pack not found.');
  await ref.update({ published, updatedAt: Timestamp.now() });
  invalidateCatalog();
  await audit(adminUid, published ? 'pack.publish' : 'pack.unpublish', packId);
  return { published };
}

export async function saveQuest(adminUid: string, q: QuestDef) {
  if (!/^[a-z0-9-]{2,40}$/.test(q.id)) throw fail(400, 'bad_id', 'Quest ids are lowercase letters, numbers or dashes.');
  if (!['daily', 'weekly'].includes(q.period)) throw fail(400, 'bad_period', 'Period must be daily or weekly.');
  if (!QUEST_EVENTS.includes(q.event)) throw fail(400, 'bad_event', 'Unknown quest event.');
  if (!Number.isInteger(q.target) || q.target < 1 || q.target > 10_000) throw fail(400, 'bad_target', 'Target must be 1–10,000.');
  if (!Number.isInteger(q.reward?.coins) || q.reward.coins < 0 || q.reward.coins > 50_000) throw fail(400, 'bad_reward', 'Coin reward must be 0–50,000.');
  if (!Number.isInteger(q.reward?.xp) || q.reward.xp < 0 || q.reward.xp > 10_000) throw fail(400, 'bad_reward', 'XP reward must be 0–10,000.');
  const doc: QuestDef = {
    id: q.id, period: q.period, title: String(q.title).slice(0, 40), description: String(q.description).slice(0, 140), event: q.event, target: q.target,
    reward: { coins: q.reward.coins, xp: q.reward.xp, ...(q.reward.badge ? { badge: String(q.reward.badge) } : {}), ...(q.reward.title ? { title: String(q.reward.title).slice(0, 30) } : {}) },
    active: !!q.active, order: Number.isInteger(q.order) ? q.order : 99,
  };
  await db().collection('quests').doc(q.id).set(doc);
  invalidateCatalog();
  await audit(adminUid, 'quest.save', q.id, { active: doc.active, reward: doc.reward, target: doc.target });
  return doc;
}

export async function economy() {
  const d = db();
  const [total, recent] = await Promise.all([
    d.collection('users').aggregate({ total: AggregateField.sum('coins'), avg: AggregateField.average('coins') }).get(),
    d.collection('coinLedger').orderBy('at', 'desc').limit(2000).get(),
  ]);
  const byReason = new Map<string, { created: number; destroyed: number; count: number }>();
  let created = 0;
  let sunk = 0;
  let transferred = 0;
  for (const doc of recent.docs) {
    const { delta, reason } = doc.data();
    const key = String(reason).split(':')[0];
    const row = byReason.get(key) ?? { created: 0, destroyed: 0, count: 0 };
    row.count++;
    if (['trade_in', 'trade_out', 'market_purchase', 'market_sale'].includes(key)) transferred += Math.abs(delta) / 2;
    if (delta > 0) row.created += delta;
    else row.destroyed += -delta;
    byReason.set(key, row);
  }
  for (const [k, v] of byReason) {
    if (['trade_in', 'trade_out', 'market_purchase', 'market_sale'].includes(k)) continue;
    created += v.created;
    sunk += v.destroyed;
  }
  // Marketplace fee is the difference between what buyers paid and sellers received.
  const purchases = byReason.get('market_purchase')?.destroyed ?? 0;
  const sales = byReason.get('market_sale')?.created ?? 0;
  sunk += purchases - sales;
  // Watchlist: large single movements and players whose earnings in this sample come mostly from other players
  // (marketplace sales and trades). These are signals for a human to review, never automatic penalties.
  const perUser = new Map<string, { earned: number; fromPlayers: number; entries: number }>();
  for (const doc of recent.docs) {
    const { uid, delta, reason } = doc.data();
    if (!uid || delta <= 0) continue;
    const key = String(reason).split(':')[0];
    const u = perUser.get(uid) ?? { earned: 0, fromPlayers: 0, entries: 0 };
    u.earned += delta;
    u.entries++;
    if (key === 'market_sale' || key === 'trade_in') u.fromPlayers += delta;
    perUser.set(uid, u);
  }
  const LARGE = 5000;
  const large = recent.docs.filter((doc) => Math.abs(doc.data().delta) >= LARGE).slice(0, 15);
  const earners = [...perUser.entries()].filter(([, v]) => v.fromPlayers > 0).sort((a, b) => b[1].fromPlayers - a[1].fromPlayers).slice(0, 10);
  const watchUids = [...new Set([...large.map((x) => x.data().uid as string), ...earners.map(([uid]) => uid)])].filter(Boolean);
  const names = new Map<string, string>();
  if (watchUids.length) {
    const profs = await d.getAll(...watchUids.map((uid) => d.collection('profiles').doc(uid)));
    for (const p of profs) names.set(p.id, p.exists ? (p.data()!.username as string) : p.id);
  }
  const watch = {
    threshold: LARGE,
    large: large.map((x) => ({ id: x.id, uid: x.data().uid as string, username: names.get(x.data().uid) ?? x.data().uid, delta: x.data().delta as number, reason: String(x.data().reason), at: x.data().at.toMillis() as number })),
    topPlayerEarners: earners.map(([uid, v]) => ({ uid, username: names.get(uid) ?? uid, fromPlayers: v.fromPlayers, earned: v.earned, entries: v.entries, share: v.earned ? Math.round((v.fromPlayers / v.earned) * 100) : 0 })),
  };
  const buckets = [0, 100, 500, 1000, 5000, 20000, Infinity];
  const dist = await Promise.all(
    buckets.slice(0, -1).map(async (lo, i) => {
      const hi = buckets[i + 1];
      let q = d.collection('users').where('coins', '>=', lo);
      if (hi !== Infinity) q = q.where('coins', '<', hi);
      return { range: hi === Infinity ? `${lo.toLocaleString()}+` : `${lo.toLocaleString()}–${(hi - 1).toLocaleString()}`, users: (await q.count().get()).data().count };
    }),
  );
  return {
    inCirculation: total.data().total ?? 0,
    averageBalance: Math.round(total.data().avg ?? 0),
    sample: recent.size,
    created,
    sunk,
    transferred: Math.round(transferred),
    byReason: [...byReason.entries()].map(([reason, v]) => ({ reason, ...v })).sort((a, b) => b.created + b.destroyed - (a.created + a.destroyed)),
    distribution: dist,
    watch,
    rewardConfig: { startCoins: (await import('@/lib/catalog')).START_COINS, quests: (await getAllQuests()).filter((q) => q.active).length },
  };
}

export async function marketAdmin() {
  const d = db();
  const [listings, txns, disputes] = await Promise.all([
    d.collection('marketListings').where('status', '==', 'active').orderBy('createdAt', 'desc').limit(100).get(),
    d.collection('marketTransactions').orderBy('at', 'desc').limit(50).get(),
    d.collection('tradeRequests').where('status', '==', 'disputed').orderBy('updatedAt', 'desc').limit(50).get(),
  ]);
  // Suspicious activity heuristics: same pair transacting repeatedly, or prices far from the item's median.
  const pairCounts = new Map<string, number>();
  for (const t of txns.docs) {
    const k = [...(t.data().participants as string[])].sort().join('_');
    pairCounts.set(k, (pairCounts.get(k) ?? 0) + 1);
  }
  return {
    listings: listings.docs.map((l) => ({ id: l.id, item: l.data().item, price: l.data().price, seller: l.data().seller, createdAt: l.data().createdAt.toMillis(), favorites: l.data().favorites, views: l.data().views })),
    transactions: txns.docs.map((t) => ({
      id: t.id, type: t.data().type, participants: t.data().participants, item: t.data().item ?? null, price: t.data().price ?? null, at: t.data().at.toMillis(),
      suspicious: (pairCounts.get([...(t.data().participants as string[])].sort().join('_')) ?? 0) >= 3,
    })),
    disputes: disputes.docs.map((t) => ({ id: t.id, from: t.data().from, to: t.data().to, offer: t.data().offer, request: t.data().request, disputedBy: t.data().disputedBy, updatedAt: t.data().updatedAt.toMillis() })),
  };
}

// ---------------------------------------------------------------------------------------------
// Marketplace economy: overview, fees collected, and the review queue for flagged sales.
// Flags are signals for a human to look at, never automatic verdicts or penalties.
// ---------------------------------------------------------------------------------------------
export async function marketOverview() {
  const d = db();
  const now = Date.now();
  const since = Timestamp.fromMillis(now - 30 * 864e5);
  const [txns, active, openOffers, flagsOpen] = await Promise.all([
    d.collection('marketTransactions').where('at', '>=', since).orderBy('at', 'desc').limit(2000).get(),
    d.collection('marketListings').where('status', '==', 'active').count().get(),
    d.collection('marketOffers').where('status', 'in', ['pending', 'countered']).limit(1000).get(),
    d.collection('suspiciousActivity').where('status', '==', 'open').count().get(),
  ]);
  const win = (days: number) => txns.docs.filter((t) => t.data().at.toMillis() > now - days * 864e5).map((t) => t.data());
  const sum = (rows: FirebaseFirestore.DocumentData[], f: (x: FirebaseFirestore.DocumentData) => number) => rows.reduce((a, x) => a + (f(x) || 0), 0);
  const period = (days: number) => {
    const rows = win(days);
    return {
      sales: rows.length,
      viaOffers: rows.filter((x) => x.via === 'offer').length,
      volume: sum(rows, (x) => x.price),
      fees: sum(rows, (x) => (x.fee ?? 0) + (x.buyerFee ?? 0)),
      flagged: rows.filter((x) => (x.flags ?? []).length > 0).length,
      excluded: rows.filter((x) => x.excluded).length,
    };
  };
  return {
    day: period(1),
    week: period(7),
    month: period(30),
    activeListings: active.data().count,
    openOffers: openOffers.docs.filter((o) => o.data().expiresAt.toMillis() > now).length,
    openFlags: flagsOpen.data().count,
    monthCapped: txns.size >= 2000,
  };
}

export async function suspiciousQueue(status: 'open' | 'reviewed' | 'dismissed' | 'escalated' = 'open') {
  const s = await db().collection('suspiciousActivity').where('status', '==', status).limit(200).get();
  return s.docs
    .map((d) => {
      const x = d.data();
      return {
        id: d.id, kind: x.kind, transactionId: x.transactionId, listingId: x.listingId, itemId: x.itemId, itemName: x.itemName, seller: x.seller, buyer: x.buyer,
        sellerUid: x.sellerUid, buyerUid: x.buyerUid, price: x.price, estimate: x.estimate ?? null, excluded: !!x.excluded, status: x.status,
        flags: ((x.flags ?? []) as SaleFlag[]).map((f) => ({ id: f, label: FLAG_LABEL[f] ?? f })), note: x.note ?? null, at: x.at.toMillis(), reviewedAt: x.reviewedAt?.toMillis?.() ?? null,
      };
    })
    .sort((a, b) => b.at - a.at);
}

/**
 * Records an admin's review of a flagged sale. `includeInValuation` lets an admin put a sale that was flagged but
 * turned out to be fine back into the item's market estimate (or take one out). Nothing here moves coins or items.
 */
export async function reviewSuspicious(adminUid: string, id: string, input: { status: 'reviewed' | 'dismissed' | 'escalated'; note: string; includeInValuation?: boolean }) {
  if (!['reviewed', 'dismissed', 'escalated'].includes(input.status)) throw fail(400, 'bad_status', 'Unknown review status.');
  const note = input.note.trim().slice(0, 500);
  if (note.length < 3) throw fail(400, 'note_required', 'Add a short note explaining the decision.');
  const ref = db().collection('suspiciousActivity').doc(id);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw fail(404, 'not_found', 'Flag not found.');
    const x = s.data()!;
    const market = x.itemId ? await tx.get(db().collection('itemMarket').doc(x.itemId)) : null;
    tx.update(ref, { status: input.status, note, reviewedBy: adminUid, reviewedAt: Timestamp.now() });
    if (input.includeInValuation !== undefined && market?.exists && x.transactionId) {
      const sales = ((market.data()!.sales ?? []) as { t?: string; x?: boolean }[]).map((p) => (p.t === x.transactionId ? { ...p, x: !input.includeInValuation } : p));
      tx.update(market.ref, { sales });
      tx.update(db().collection('marketTransactions').doc(x.transactionId), { excluded: !input.includeInValuation });
    }
  });
  await audit(adminUid, `market.flag.${input.status}`, id, { note, includeInValuation: input.includeInValuation });
  return { ok: true };
}

export async function resolveDispute(adminUid: string, tradeId: string, note: string) {
  const ref = db().collection('tradeRequests').doc(tradeId);
  const s = await ref.get();
  if (!s.exists || s.data()!.status !== 'disputed') throw fail(404, 'not_found', 'Disputed trade not found.');
  await ref.update({ status: 'completed', disputeResolvedBy: adminUid, disputeNote: note.slice(0, 500), updatedAt: Timestamp.now() });
  await db().collection('tradeEvents').add({ tradeId, type: 'dispute_resolved', by: adminUid, at: Timestamp.now() });
  await audit(adminUid, 'trade.resolve_dispute', tradeId, { note });
  return { ok: true };
}

export async function auditLog() {
  const s = await db().collection('adminAuditLogs').orderBy('at', 'desc').limit(100).get();
  return s.docs.map((d) => ({ id: d.id, ...d.data(), at: d.data().at.toMillis() }));
}
