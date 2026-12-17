import 'server-only';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { fail } from './http';
import { getActiveQuests, getAllPacks } from './catalog';
import { loadActor, recordUniqueEvent } from './effects';
import { addDays, dayKey, msUntilReset, periodKey } from '@/lib/time';
import { XP } from '@/lib/levels';
import { ACHIEVEMENTS } from '@/lib/progression';

const db = () => adminDb();

/**
 * Daily reward rules (also shown on /quests):
 *  - One claim per UTC calendar day (server clock; the client clock is never used).
 *  - Claiming on the UTC day right after your previous claim extends your streak by 1.
 *  - Missing a full UTC day resets the streak to 1 on your next claim.
 *  - Reward: 100 coins + 25 per streak day after the first, capped at 250. Every 7th day adds a 250 bonus.
 */
export function dailyRewardFor(streak: number) {
  const base = 100 + 25 * Math.min(Math.max(streak - 1, 0), 6);
  return base + (streak > 0 && streak % 7 === 0 ? 250 : 0);
}

export async function claimDaily(uid: string) {
  const quests = await getActiveQuests();
  return db().runTransaction(async (tx) => {
    const actor = await loadActor(tx, uid, quests);
    const today = dayKey();
    const d = actor.user.daily ?? { lastDay: null, streak: 0, longest: 0, history: [] };
    if (d.lastDay === today) throw fail(409, 'already_claimed', 'You already claimed today’s reward. Come back after midnight UTC.');
    const streak = d.lastDay === addDays(today, -1) ? d.streak + 1 : 1;
    const reward = dailyRewardFor(streak);
    const history: string[] = [...(d.history ?? []), today].slice(-60);
    actor.addCoins(reward, 'daily_reward', { day: today, streak });
    actor.addXp(XP.dailyReward);
    actor.setUser({ daily: { lastDay: today, streak, longest: Math.max(d.longest ?? 0, streak), history } });
    actor.commit(tx);
    return { reward, streak, coins: actor.coins, nextReward: dailyRewardFor(streak + 1) };
  });
}

export async function getDailyState(uid: string) {
  const u = await db().collection('users').doc(uid).get();
  const d = u.data()?.daily ?? { lastDay: null, streak: 0, longest: 0, history: [] };
  const today = dayKey();
  const alive = d.lastDay === today || d.lastDay === addDays(today, -1);
  const currentStreak = alive ? d.streak : 0;
  const claimedToday = d.lastDay === today;
  return {
    claimedToday,
    streak: currentStreak,
    longest: d.longest ?? 0,
    history: d.history ?? [],
    today,
    nextReward: dailyRewardFor(claimedToday ? currentStreak + 1 : currentStreak + 1),
    resetsInMs: msUntilReset('daily'),
  };
}

export async function listQuests(uid: string) {
  const quests = await getActiveQuests();
  const refs = quests.map((q) => db().collection('userQuests').doc(`${uid}_${q.id}_${periodKey(q.period)}`));
  const snaps = refs.length ? await db().getAll(...refs) : [];
  return {
    daily: { resetsInMs: msUntilReset('daily') },
    weekly: { resetsInMs: msUntilReset('weekly') },
    quests: quests.map((q, i) => {
      const s = snaps[i]?.data();
      const progress = Math.min(s?.progress ?? 0, q.target);
      return { ...q, progress, claimed: !!s?.claimed, complete: progress >= q.target };
    }),
  };
}

export async function claimQuest(uid: string, questId: string) {
  const quests = await getActiveQuests();
  const q = quests.find((x) => x.id === questId);
  if (!q) throw fail(404, 'quest_not_found', 'That quest is not active.');
  const ref = db().collection('userQuests').doc(`${uid}_${q.id}_${periodKey(q.period)}`);
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const actor = await loadActor(tx, uid, quests);
    const data = s.data();
    if (!data || (data.progress ?? 0) < q.target) throw fail(400, 'quest_incomplete', 'Finish the quest before claiming.');
    if (data.claimed) throw fail(409, 'already_claimed', 'You already claimed this reward.');
    tx.update(ref, { claimed: true, claimedAt: Timestamp.now() });
    actor.addCoins(q.reward.coins, `quest:${q.id}`, { periodKey: data.periodKey });
    actor.addXp(q.reward.xp);
    if (q.reward.badge && !actor.badges.includes(q.reward.badge)) actor.badges.push(q.reward.badge);
    if (q.reward.title && !actor.titles.includes(q.reward.title)) actor.titles.push(q.reward.title);
    actor.stat('questsCompleted');
    if (q.period === 'daily') actor.event('claim_daily_quest');
    actor.commit(tx);
    return { coins: actor.coins, reward: q.reward };
  });
}

export async function listAchievements(uid: string) {
  const u = await db().collection('users').doc(uid).get();
  const p = await db().collection('profiles').doc(uid).get();
  const unlocked = u.data()?.achievements ?? {};
  const stats = p.data()?.stats ?? {};
  return ACHIEVEMENTS.map((a) => ({
    ...a,
    unlockedAt: unlocked[a.id]?.toMillis?.() ?? null,
    progress: Math.min(stats[a.stat] ?? 0, a.threshold),
  }));
}

// ---------------------------------------------------------------------------------------------
// Inventory & collections
// ---------------------------------------------------------------------------------------------
export function serializeInv(d: FirebaseFirestore.DocumentSnapshot) {
  const x = d.data()!;
  return {
    id: d.id,
    itemId: x.itemId as string,
    packId: x.packId as string,
    packName: x.packName as string,
    name: x.name as string,
    variant: (x.variant as string) ?? null,
    image: x.image as string,
    rarity: x.rarity as string,
    score: x.score as number,
    units: x.units as number,
    category: x.category as string,
    acquiredAt: x.acquiredAt?.toMillis?.() ?? null,
    acquiredVia: x.acquiredVia as string,
    favorite: !!x.favorite,
    lock: (x.lock as { type: string; id: string } | null) ?? null,
    serial: (x.serial as number | undefined) ?? null,
    edition: (x.edition as string | undefined) ?? 'standard',
    maxSupply: (x.maxSupply as number | undefined) ?? null,
  };
}
export type InvItem = ReturnType<typeof serializeInv>;

export async function listInventory(uid: string) {
  const s = await db().collection('inventory').where('uid', '==', uid).limit(5000).get();
  const items = s.docs.map(serializeInv).sort((a, b) => (b.acquiredAt ?? 0) - (a.acquiredAt ?? 0));
  return items;
}

export async function toggleFavorite(uid: string, inventoryId: string, favorite: boolean) {
  const ref = db().collection('inventory').doc(inventoryId);
  const s = await ref.get();
  if (!s.exists || s.data()!.uid !== uid) throw fail(404, 'not_found', 'Collectible not found.');
  await ref.update({ favorite });
  // Quest credit only the first time a given collectible is favorited (toggling cannot farm it).
  if (favorite) await recordUniqueEvent(uid, 'favorite_item', `inv_${inventoryId}`);
  return { favorite };
}

export async function collections(uid: string) {
  const [packs, u, inv] = await Promise.all([getAllPacks(), db().collection('users').doc(uid).get(), listInventory(uid)]);
  const discovered = u.data()?.discovered ?? {};
  const owned = new Map<string, number>();
  for (const i of inv) owned.set(i.itemId, (owned.get(i.itemId) ?? 0) + 1);
  return packs
    .filter((p) => p.published)
    .map((p) => ({
      packId: p.id,
      packName: p.name,
      collection: p.collection,
      art: p.art,
      category: p.category,
      total: p.items.length,
      discovered: p.items.filter((i) => discovered[i.id]).length,
      items: p.items.map((i) => ({ id: i.id, name: i.name, variant: i.variant ?? null, rarity: i.rarity, image: i.image, units: i.units, score: i.score, discovered: !!discovered[i.id], owned: owned.get(i.id) ?? 0 })),
    }));
}
