import 'server-only';
import { randomInt } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { fail, idempotent } from './http';
import { getActiveQuests, getPack, type PackDoc } from './catalog';
import { loadActor } from './effects';
import { report } from './reporting';
import { initPackSupply, soldOut, supplyOf, type SupplyState } from './supply';
import { ODDS_TOTAL, pickByRoll } from '@/lib/catalog';
import { RARITY_META, rarityRank } from '@/lib/rarity';
import { XP } from '@/lib/levels';

/** 2 stays accepted for older clients; the site offers x1, x3, x5 and x10. */
export const ALLOWED_QTY = [1, 2, 3, 5, 10] as const;

/** Leaderboard points for the "Rarest pulls" board. Common to rare pulls earn nothing. */
export const RARITY_POINTS: Partial<Record<string, number>> = { epic: 1, legendary: 4, mythic: 15, ultra: 50 };

export interface OpenResult {
  cost: number;
  coins: number;
  packVersion: number;
  openings: { openingId: string; inventoryId: string; itemId: string; rarity: string; roll: number; isNew: boolean; serial: number }[];
}

/** Cryptographically secure roll in [0, ODDS_TOTAL). Every opening is independent: no pity, no hidden weighting. */
export function secureRoll(): number {
  return randomInt(0, ODDS_TOTAL);
}

const MILESTONES = [25, 50, 75, 100];

export async function openPacks(uid: string, packId: string, qty: number, requestId: string): Promise<OpenResult & { duplicate?: boolean }> {
  if (!(ALLOWED_QTY as readonly number[]).includes(qty)) throw fail(400, 'bad_quantity', 'You can open 1, 3, 5 or 10 packs at a time.');
  const cached = await getPack(packId);
  if (!cached || !cached.published) throw fail(404, 'pack_not_found', 'That pack is not available.');
  const quests = await getActiveQuests();
  const db = adminDb();
  // One-time numbering of copies pulled before serial numbers existed.
  if (!cached.supplyReady) await initPackSupply(cached);

  // Openings at once contend on the balance and on the per-collectible serial counters, so allow more retries.
  const result = await db.runTransaction(async (tx) => {
    const idem = await idempotent<OpenResult>(tx, uid, requestId, 'open');
    const packSnap = await tx.get(db.collection('packs').doc(packId));
    if (idem.previous) return { ...idem.previous, duplicate: true };
    const pack = packSnap.data() as PackDoc | undefined;
    if (!pack || !pack.published) throw fail(404, 'pack_not_found', 'That pack is not available.');
    if (!pack.supplyReady) throw fail(503, 'numbering', 'Edition numbers are being assigned for this pack. Try again in a minute.');
    const actor = await loadActor(tx, uid, quests);
    // Supply caps are checked before anything is rolled: a sold-out edition stops the pack, it is never skipped,
    // so the published odds stay exactly true for every opening.
    const supply = new Map<string, SupplyState>();
    const supplyRef = (id: string) => db.collection('itemSupply').doc(id);
    const readSupply = async (ids: string[]) => {
      const want = [...new Set(ids)].filter((id) => !supply.has(id));
      if (!want.length) return;
      const snaps = await tx.getAll(...want.map(supplyRef));
      snaps.forEach((s, i) => supply.set(want[i], supplyOf(s.data(), pack.items.find((it) => it.id === want[i])!)));
    };
    const capped = pack.items.filter((i) => i.maxSupply);
    await readSupply(capped.map((i) => i.id));
    const out = soldOut(capped, supply, qty);
    if (out.length) {
      const left = Math.min(...out.map((i) => i.maxSupply! - (supply.get(i.id)?.issued ?? 0)));
      throw left > 0
        ? fail(409, 'supply_low', `Only ${left} ${out[0].name} left in this edition, so you can open at most ${left} at a time.`)
        : fail(409, 'sold_out', `${out[0].name} is sold out, so this pack is closed until it is updated.`);
    }
    const rolls = Array.from({ length: qty }, () => secureRoll());
    const picks = rolls.map((roll) => pickByRoll(pack.items, roll));
    await readSupply(picks.map((i) => i.id));
    const issuedBefore = new Map([...supply].map(([k, v]) => [k, v.issued]));

    const now = Timestamp.now();
    const cost = pack.cost * qty;
    actor.addCoins(-cost, `open:${packId}`, { qty, packVersion: pack.version });

    const openings: OpenResult['openings'] = [];
    for (let i = 0; i < qty; i++) {
      const roll = rolls[i];
      const item = picks[i];
      const sup = supply.get(item.id)!;
      const serial = ++sup.issued;
      const openingRef = db.collection('openings').doc();
      const invRef = db.collection('inventory').doc();
      tx.set(openingRef, {
        uid, packId, packVersion: pack.version, oddsHash: pack.oddsHash, itemId: item.id, rarity: item.rarity,
        roll, odds: item.units, cost: pack.cost, requestId, inventoryId: invRef.id, serial, at: now,
      });
      tx.set(invRef, {
        uid, itemId: item.id, packId, packName: pack.name, name: item.name, variant: item.variant ?? null, image: item.image,
        rarity: item.rarity, score: item.score, units: item.units, category: item.category, openingId: openingRef.id,
        acquiredAt: now, acquiredVia: 'pack', favorite: false, lock: null,
        serial, edition: sup.edition, maxSupply: sup.maxSupply, originalOwner: uid, history: [{ uid, via: 'pack', at: now.toMillis() }],
      });
      tx.set(db.collection('globalOpens').doc(), {
        username: actor.privacy.liveOpens ? actor.username : null,
        avatar: actor.privacy.liveOpens ? actor.profile.avatar ?? null : null,
        itemId: item.id, name: item.name, image: item.image, rarity: item.rarity, packId, packName: pack.name, packArt: pack.art, at: now,
      });
      // "New" = never discovered before this opening (a later copy in the same batch counts as a duplicate).
      const isNew = !actor.discovered[item.id];
      openings.push({ openingId: openingRef.id, inventoryId: invRef.id, itemId: item.id, rarity: item.rarity, roll, isNew, serial });

      const rank = rarityRank(item.rarity);
      actor.stat('packsOpened');
      actor.stat('itemsCollected');
      actor.stat('collectionScore', item.score);
      if (rank >= rarityRank('rare')) actor.stat('rareFinds');
      if (item.rarity === 'epic') actor.stat('epicFinds');
      if (item.rarity === 'legendary') actor.stat('legendaryFinds');
      if (item.rarity === 'mythic') actor.stat('mythicFinds');
      if (item.rarity === 'ultra') actor.stat('ultraFinds');
      actor.board('rarity', RARITY_POINTS[item.rarity] ?? 0);
      actor.event('open_pack');
      actor.event('discover_item');
      if (rank >= rarityRank('rare')) actor.event('discover_rare_plus');
      if (rank >= rarityRank('epic')) actor.event('discover_epic_plus');
      if (!actor.discovered[item.id]) {
        actor.discovered[item.id] = now;
        actor.stat('uniqueItems');
        actor.event('collect_unique');
      }
      if (rank >= rarityRank('mythic')) {
        actor.post({ type: 'discovery', text: `discovered ${RARITY_META[item.rarity].label} ${item.name}`, image: item.image, rarity: item.rarity, link: `/packs/${packId}` });
        actor.notify({ type: 'rare_drop', title: `${RARITY_META[item.rarity].label} discovered!`, body: `${item.name} is in your inventory.`, link: '/inventory', image: item.image });
      } else if (rank >= rarityRank('legendary')) {
        actor.post({ type: 'discovery', text: `discovered ${item.name}`, image: item.image, rarity: item.rarity, link: `/packs/${packId}` });
      }
    }

    // Collection milestones: share of this pack's collectibles ever discovered.
    const found = pack.items.filter((i) => actor.discovered[i.id]).length;
    const pct = Math.floor((found / pack.items.length) * 100);
    const prev = actor.milestones[packId] ?? 0;
    const reached = MILESTONES.filter((m) => m > prev && pct >= m);
    if (reached.length) {
      const top = reached[reached.length - 1];
      actor.milestones[packId] = top;
      actor.event('collection_milestone', reached.length);
      actor.notify({ type: 'milestone', title: `${pack.collection}: ${top}%`, body: `You have discovered ${found} of ${pack.items.length} collectibles.`, link: '/inventory?tab=collections' });
      if (top === 100) {
        actor.stat('collectionsCompleted');
        actor.post({ type: 'collection', text: `completed the ${pack.collection}`, link: '/inventory?tab=collections' });
      }
    }

    for (const [id, sup] of supply) {
      const before = issuedBefore.get(id) ?? 0;
      if (sup.issued === before) continue;
      tx.set(supplyRef(id), { itemId: id, packId, issued: sup.issued, edition: sup.edition, maxSupply: sup.maxSupply, updatedAt: now, ...(before === 0 ? { firstAt: now } : {}) }, { merge: true });
    }

    actor.addXp(XP.openPack * qty);
    tx.set(db.collection('packStats').doc(`${packId}_${randomInt(0, 10)}`), { packId, opens: FieldValue.increment(qty) }, { merge: true });
    actor.commit(tx);
    const res: OpenResult = { cost, coins: actor.coins, packVersion: pack.version, openings };
    idem.save(res);
    return res;
  }, { maxAttempts: 12 });

  if (!('duplicate' in result)) {
    for (const o of result.openings) report('opening', { openingId: o.openingId, packId, itemId: o.itemId, rarity: o.rarity, packVersion: result.packVersion });
  }
  return result;
}

/** Demo spin: same server-side odds, nothing is charged or stored. */
export async function demoRoll(packId: string, qty: number) {
  if (!(ALLOWED_QTY as readonly number[]).includes(qty)) throw fail(400, 'bad_quantity', 'You can open 1, 3, 5 or 10 packs at a time.');
  const pack = await getPack(packId);
  if (!pack || !pack.published) throw fail(404, 'pack_not_found', 'That pack is not available.');
  return {
    demo: true,
    openings: Array.from({ length: qty }, () => {
      const roll = secureRoll();
      const item = pickByRoll(pack.items, roll);
      return { itemId: item.id, rarity: item.rarity, roll };
    }),
  };
}
