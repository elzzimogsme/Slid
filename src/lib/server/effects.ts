import 'server-only';
import { FieldValue, Timestamp, type Transaction } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { fail } from './http';
import { getActiveQuests } from './catalog';
import { EMPTY_STATS, newlyUnlocked, type ProfileStats, type QuestDef, type QuestEvent } from '@/lib/progression';
import { levelForXp } from '@/lib/levels';
import { periodKey } from '@/lib/time';

export interface NotificationInput {
  type: string;
  title: string;
  body: string;
  link?: string;
  image?: string;
  /** Overwrite a single notification instead of stacking (e.g. "new messages from X"). */
  collapseKey?: string;
}

export interface ActivityInput {
  type: 'discovery' | 'achievement' | 'collection' | 'listing' | 'trade' | 'level' | 'opened';
  text: string;
  image?: string;
  rarity?: string;
  link?: string;
}

const db = () => adminDb();

/**
 * An Actor is one user participating in a transaction. All reads happen in loadActor(); all
 * writes are buffered and flushed in commit(). This keeps Firestore's "reads before writes"
 * rule and makes every multi-document change atomic.
 */
export class Actor {
  coins: number;
  xp: number;
  stats: ProfileStats;
  achievements: Record<string, unknown>;
  discovered: Record<string, unknown>;
  milestones: Record<string, number>;
  badges: string[];
  titles: string[];
  private ledger: { delta: number; reason: string; balanceAfter: number; meta?: Record<string, unknown> }[] = [];
  private events = new Map<QuestEvent, number>();
  private lb: Record<string, number> = {};
  private notes: NotificationInput[] = [];
  private activity: ActivityInput[] = [];
  private userPatch: Record<string, unknown> = {};
  private profilePatch: Record<string, unknown> = {};
  private readonly startLevel: number;

  constructor(
    public uid: string,
    public user: FirebaseFirestore.DocumentData,
    public profile: FirebaseFirestore.DocumentData,
    private quests: QuestDef[],
  ) {
    this.coins = user.coins ?? 0;
    this.xp = profile.xp ?? 0;
    this.stats = { ...EMPTY_STATS, ...(profile.stats ?? {}) };
    this.achievements = { ...(user.achievements ?? {}) };
    this.discovered = { ...(user.discovered ?? {}) };
    this.milestones = { ...(user.milestones ?? {}) };
    this.badges = [...(profile.badges ?? [])];
    this.titles = [...(profile.titles ?? [])];
    this.startLevel = levelForXp(this.xp);
  }

  get username(): string {
    return this.profile.username;
  }
  get privacy(): { activity: 'public' | 'friends' | 'private'; liveOpens: boolean } {
    return { activity: this.profile.privacy?.activity ?? 'public', liveOpens: this.profile.privacy?.liveOpens ?? true };
  }

  addCoins(delta: number, reason: string, meta?: Record<string, unknown>) {
    if (!Number.isInteger(delta)) throw new Error('coin deltas must be integers');
    if (delta === 0) return;
    if (this.coins + delta < 0) throw fail(400, 'insufficient_coins', 'Not enough Slid Coins.');
    this.coins += delta;
    this.ledger.push({ delta, reason, balanceAfter: this.coins, meta });
    if (delta > 0) this.lb.coinsEarned = (this.lb.coinsEarned ?? 0) + delta;
  }

  addXp(n: number) {
    this.xp += n;
    this.lb.xp = (this.lb.xp ?? 0) + n;
  }

  stat(k: keyof ProfileStats, n = 1) {
    this.stats[k] = (this.stats[k] ?? 0) + n;
    const lbKey: Partial<Record<keyof ProfileStats, string>> = {
      collectionScore: 'score',
      itemsCollected: 'items',
      tradesCompleted: 'trades',
      marketSales: 'market',
      marketPurchases: 'market',
      achievements: 'achievements',
    };
    const key = lbKey[k];
    if (key) this.lb[key] = (this.lb[key] ?? 0) + n;
  }

  /** Leaderboard-only counter (no profile stat), e.g. rarity points. */
  board(key: string, n: number) {
    if (n) this.lb[key] = (this.lb[key] ?? 0) + n;
  }

  event(e: QuestEvent, n = 1) {
    this.events.set(e, (this.events.get(e) ?? 0) + n);
  }

  notify(n: NotificationInput) {
    this.notes.push(n);
  }

  post(a: ActivityInput) {
    this.activity.push(a);
  }

  setUser(patch: Record<string, unknown>) {
    Object.assign(this.userPatch, patch);
  }
  setProfile(patch: Record<string, unknown>) {
    Object.assign(this.profilePatch, patch);
  }

  /** Flush every buffered write into the transaction. Call exactly once, after all reads. */
  commit(tx: Transaction) {
    const now = Timestamp.now();
    // Achievements are evaluated against the final stats so one action can unlock several.
    for (let guard = 0; guard < 5; guard++) {
      const unlocked = newlyUnlocked(this.stats, this.achievements);
      if (!unlocked.length) break;
      for (const a of unlocked) {
        this.achievements[a.id] = now;
        this.stats.achievements += 1;
        this.lb.achievements = (this.lb.achievements ?? 0) + 1;
        this.addCoins(a.reward.coins, `achievement:${a.id}`);
        this.addXp(a.reward.xp);
        if (a.reward.badge && !this.badges.includes(a.reward.badge)) this.badges.push(a.reward.badge);
        if (a.reward.title && !this.titles.includes(a.reward.title)) this.titles.push(a.reward.title);
        tx.set(db().collection('userAchievements').doc(`${this.uid}_${a.id}`), { uid: this.uid, achievementId: a.id, unlockedAt: now });
        this.notify({ type: 'achievement', title: 'Achievement unlocked', body: `${a.title} · +${a.reward.coins} coins`, link: '/quests?tab=achievements' });
        this.post({ type: 'achievement', text: `unlocked the ${a.title} achievement` });
      }
    }
    const level = levelForXp(this.xp);
    if (level > this.startLevel) {
      this.notify({ type: 'level', title: `Level ${level} reached`, body: 'New cosmetics may be available in your profile settings.', link: '/settings?tab=profile' });
      if (level % 5 === 0) this.post({ type: 'level', text: `reached level ${level}` });
    }

    tx.set(
      db().collection('users').doc(this.uid),
      { ...this.userPatch, coins: this.coins, achievements: this.achievements, discovered: this.discovered, milestones: this.milestones, updatedAt: now },
      { merge: true },
    );
    tx.set(
      db().collection('profiles').doc(this.uid),
      { ...this.profilePatch, stats: this.stats, xp: this.xp, level, badges: this.badges, titles: this.titles },
      { merge: true },
    );
    for (const l of this.ledger) {
      tx.set(db().collection('coinLedger').doc(), { uid: this.uid, ...l, at: now });
    }

    // Quest progress — counted only from these server-side events.
    for (const [event, n] of this.events) {
      for (const q of this.quests.filter((q) => q.event === event)) {
        const pk = periodKey(q.period);
        tx.set(
          db().collection('userQuests').doc(`${this.uid}_${q.id}_${pk}`),
          { uid: this.uid, questId: q.id, period: q.period, periodKey: pk, target: q.target, progress: FieldValue.increment(n), updatedAt: now },
          { merge: true },
        );
      }
    }

    // Leaderboards (daily / weekly / monthly). All-time rankings use profile stats directly.
    if (Object.keys(this.lb).length) {
      for (const period of ['daily', 'weekly', 'monthly', 'alltime'] as const) {
        const key = period === 'alltime' ? 'all' : periodKey(period);
        const inc: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(this.lb)) inc[k] = FieldValue.increment(v);
        tx.set(
          db().collection('leaderboards').doc(`${period}_${key}_${this.uid}`),
          { uid: this.uid, period, key, username: this.profile.username, avatar: this.profile.avatar ?? null, ...inc },
          { merge: true },
        );
      }
    }

    const muted: Record<string, boolean> = this.user.notificationSettings ?? {};
    for (const n of this.notes) {
      if (muted[notificationCategory(n.type)] === false) continue;
      const ref = n.collapseKey ? db().collection('notifications').doc(`${this.uid}_${n.collapseKey}`) : db().collection('notifications').doc();
      tx.set(ref, { uid: this.uid, type: n.type, title: n.title, body: n.body, link: n.link ?? null, image: n.image ?? null, read: false, at: now });
    }

    const vis = this.privacy.activity;
    if (vis !== 'private') {
      for (const a of this.activity) {
        tx.set(db().collection('activity').doc(), {
          uid: this.uid,
          username: this.profile.username,
          avatar: this.profile.avatar ?? null,
          visibility: vis,
          ...a,
          at: now,
        });
      }
    }
  }
}

export async function loadActor(tx: Transaction, uid: string, quests?: QuestDef[]): Promise<Actor> {
  const [u, p] = await tx.getAll(db().collection('users').doc(uid), db().collection('profiles').doc(uid));
  if (!u.exists || !p.exists) throw fail(404, 'user_not_found', 'That account no longer exists.');
  const user = u.data()!;
  if (user.status && user.status !== 'active') throw fail(403, 'account_unavailable', 'That account is not available.');
  return new Actor(uid, user, p.data()!, quests ?? (await getActiveQuests()));
}

export const NOTIFICATION_CATEGORIES = ['social', 'messages', 'market', 'trades', 'progress', 'drops'] as const;
export function notificationCategory(type: string): (typeof NOTIFICATION_CATEGORIES)[number] {
  if (type === 'message') return 'messages';
  if (type.startsWith('trade')) return 'trades';
  if (['listing_favorite', 'wishlist', 'purchase', 'sale', 'price_alert'].includes(type) || type.startsWith('offer')) return 'market';
  if (['achievement', 'level', 'milestone', 'quest'].includes(type)) return 'progress';
  if (type === 'rare_drop') return 'drops';
  return 'social';
}

/** Standalone notification (outside a larger transaction). Respects the user's notification settings. */
export async function notifyUser(uid: string, n: NotificationInput) {
  const u = await db().collection('users').doc(uid).get();
  if (u.data()?.notificationSettings?.[notificationCategory(n.type)] === false) return;
  const ref = n.collapseKey ? db().collection('notifications').doc(`${uid}_${n.collapseKey}`) : db().collection('notifications').doc();
  await ref.set({ uid, type: n.type, title: n.title, body: n.body, link: n.link ?? null, image: n.image ?? null, read: false, at: Timestamp.now() });
}

/** Records a server-observed event that only counts once per key (e.g. "visited marketplace today"). */
export async function recordUniqueEvent(uid: string, event: QuestEvent, dedupeKey: string, statKey?: keyof ProfileStats) {
  const ref = db().collection('eventDedupe').doc(`${uid}_${event}_${dedupeKey}`.replace(/\//g, '_'));
  const quests = await getActiveQuests();
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (s.exists) return;
    const actor = await loadActor(tx, uid, quests);
    actor.event(event, 1);
    if (statKey) actor.stat(statKey, 1);
    tx.set(ref, { at: Timestamp.now() });
    actor.commit(tx);
  });
}
