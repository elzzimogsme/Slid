import 'server-only';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { fail, rateLimit } from './http';
import { moderateText } from '@/lib/moderation';
import { NOTIFICATION_CATEGORIES } from './effects';

const db = () => adminDb();

// ---------------------------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------------------------
export const REPORT_TARGETS = ['user', 'listing', 'message', 'post', 'comment', 'trade'] as const;
export const REPORT_REASONS = ['scam', 'cash_trading', 'harassment', 'spam', 'inappropriate', 'impersonation', 'other'] as const;

export async function createReport(
  uid: string,
  input: { targetType: (typeof REPORT_TARGETS)[number]; targetId: string; reason: (typeof REPORT_REASONS)[number]; details?: string; conversationId?: string },
) {
  await rateLimit(`report:${uid}`, 10, 3600, 'You have filed many reports recently. Our team is reviewing them.');
  let details = '';
  if (input.details?.trim()) {
    // Reports may legitimately quote scam text, so only length/control characters are enforced here.
    details = input.details.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, 1000);
  }
  let snapshot: Record<string, unknown> | null = null;
  let targetUid: string | null = null;
  const { targetType: type, targetId: id } = input;
  if (type === 'user') {
    const p = await db().collection('profiles').doc(id).get();
    if (!p.exists) throw fail(404, 'not_found', 'Player not found.');
    targetUid = id;
    snapshot = { username: p.data()!.username, bio: p.data()!.bio };
  } else if (type === 'listing') {
    const l = await db().collection('marketListings').doc(id).get();
    if (!l.exists) throw fail(404, 'not_found', 'Listing not found.');
    targetUid = l.data()!.sellerUid;
    snapshot = { item: l.data()!.item.name, description: l.data()!.description, price: l.data()!.price, seller: l.data()!.seller.username };
  } else if (type === 'message') {
    // Only the reported message is shared with moderators — never the rest of the conversation.
    if (!input.conversationId) throw fail(400, 'bad_input', 'conversationId is required.');
    const conv = await db().collection('conversations').doc(input.conversationId).get();
    if (!conv.exists || !(conv.data()!.participants as string[]).includes(uid)) throw fail(404, 'not_found', 'Message not found.');
    const m = await conv.ref.collection('messages').doc(id).get();
    if (!m.exists) throw fail(404, 'not_found', 'Message not found.');
    if (m.data()!.from === uid) throw fail(400, 'own_message', 'You cannot report your own message.');
    targetUid = m.data()!.from;
    snapshot = { text: m.data()!.text, attachment: m.data()!.attachment ?? null, at: m.data()!.at.toMillis(), conversationId: input.conversationId };
  } else if (type === 'post' || type === 'comment') {
    const d = await db().collection(type === 'post' ? 'posts' : 'comments').doc(id).get();
    if (!d.exists) throw fail(404, 'not_found', 'Content not found.');
    targetUid = d.data()!.uid;
    snapshot = { text: d.data()!.text, image: d.data()!.image ?? null, username: d.data()!.username };
  } else if (type === 'trade') {
    const t = await db().collection('tradeRequests').doc(id).get();
    if (!t.exists || !(t.data()!.participants as string[]).includes(uid)) throw fail(404, 'not_found', 'Trade not found.');
    targetUid = (t.data()!.participants as string[]).find((p) => p !== uid) ?? null;
    snapshot = { status: t.data()!.status, offer: t.data()!.offer, request: t.data()!.request };
  }
  if (targetUid === uid) throw fail(400, 'self', 'You cannot report yourself.');
  const dupe = await db().collection('reports').where('reporterUid', '==', uid).where('targetId', '==', id).where('status', '==', 'open').limit(1).get();
  if (!dupe.empty) return { id: dupe.docs[0].id, duplicate: true };
  const ref = await db().collection('reports').add({
    reporterUid: uid, targetType: type, targetId: id, targetUid, reason: input.reason, details, snapshot,
    status: 'open', priority: ['scam', 'cash_trading'].includes(input.reason) ? 'high' : 'normal', at: Timestamp.now(),
  });
  return { id: ref.id };
}

// ---------------------------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------------------------
export async function listNotifications(uid: string) {
  const s = await db().collection('notifications').where('uid', '==', uid).orderBy('at', 'desc').limit(50).get();
  return s.docs.map((d) => ({ id: d.id, ...d.data(), at: d.data().at.toMillis() }));
}

export async function markNotifications(uid: string, ids: string[] | 'all') {
  const batch = db().batch();
  if (ids === 'all') {
    const s = await db().collection('notifications').where('uid', '==', uid).where('read', '==', false).limit(400).get();
    s.docs.forEach((d) => batch.update(d.ref, { read: true }));
  } else {
    const docs = ids.length ? await db().getAll(...ids.slice(0, 100).map((id) => db().collection('notifications').doc(id))) : [];
    docs.filter((d) => d.exists && d.data()!.uid === uid).forEach((d) => batch.update(d.ref, { read: true }));
  }
  await batch.commit();
  return { ok: true };
}

export async function deleteNotification(uid: string, id: string) {
  const ref = db().collection('notifications').doc(id);
  const s = await ref.get();
  if (!s.exists || s.data()!.uid !== uid) throw fail(404, 'not_found', 'Notification not found.');
  await ref.delete();
  return { ok: true };
}

export async function getNotificationSettings(uid: string) {
  const u = await db().collection('users').doc(uid).get();
  const s = u.data()?.notificationSettings ?? {};
  return Object.fromEntries(NOTIFICATION_CATEGORIES.map((c) => [c, s[c] !== false]));
}

export async function setNotificationSettings(uid: string, input: Record<string, unknown>) {
  const out: Record<string, boolean> = {};
  for (const c of NOTIFICATION_CATEGORIES) if (typeof input[c] === 'boolean') out[c] = input[c] as boolean;
  await db().collection('users').doc(uid).set({ notificationSettings: out }, { merge: true });
  return getNotificationSettings(uid);
}

// ---------------------------------------------------------------------------------------------
// Leaderboards — never ranked by money (there is none); only gameplay statistics.
// ---------------------------------------------------------------------------------------------
export const LB_METRICS = { score: 'Collection score', items: 'Most collectibles', rarity: 'Rarest pulls', xp: 'Experience (level)', market: 'Marketplace deals', trades: 'Trades completed', achievements: 'Achievements' } as const;
export type LbMetric = keyof typeof LB_METRICS;
export const LB_PERIODS = ['daily', 'weekly', 'monthly', 'alltime'] as const;

export async function leaderboard(metric: LbMetric, period: (typeof LB_PERIODS)[number], viewer: string | null) {
  const { periodKey } = await import('@/lib/time');
  const key = period === 'alltime' ? 'all' : periodKey(period);
  const s = await db().collection('leaderboards').where('period', '==', period).where('key', '==', key).orderBy(metric, 'desc').limit(50).get();
  const rows = s.docs
    .filter((d) => (d.data()[metric] ?? 0) > 0)
    .map((d, i) => ({ rank: i + 1, uid: d.data().uid, username: d.data().username, avatar: d.data().avatar ?? null, value: d.data()[metric] as number }));
  let me: { rank: number | null; value: number } | null = null;
  if (viewer) {
    const mine = await db().collection('leaderboards').doc(`${period}_${key}_${viewer}`).get();
    const value = mine.data()?.[metric] ?? 0;
    const inTop = rows.find((r) => r.uid === viewer);
    if (inTop) me = { rank: inTop.rank, value };
    else if (value > 0) {
      const ahead = await db().collection('leaderboards').where('period', '==', period).where('key', '==', key).where(metric, '>', value).count().get();
      me = { rank: ahead.data().count + 1, value };
    } else me = { rank: null, value: 0 };
  }
  // Levels: rank by XP but display the level.
  return { metric, period, key, rows, me };
}

export function cleanReportDetails(s: string) {
  return moderateText(s, { max: 1000 });
}
