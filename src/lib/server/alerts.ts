import 'server-only';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { fail, rateLimit } from './http';
import { getItemIndex } from './catalog';
import { notifyUser } from './effects';
import { MAX_PRICE } from '@/lib/limits';

const db = () => adminDb();
export const MAX_ALERTS = 25;
/** An alert fires at most once in this window, however many matching listings appear. */
export const ALERT_COOLDOWN_MS = 6 * 3600 * 1000;

export async function listAlerts(uid: string) {
  const s = await db().collection('priceAlerts').where('uid', '==', uid).limit(MAX_ALERTS + 5).get();
  return s.docs
    .map((d) => ({ itemId: d.data().itemId as string, name: d.data().name as string, image: d.data().image as string, rarity: d.data().rarity as string, below: d.data().below as number, lastFiredAt: d.data().lastFiredAt?.toMillis?.() ?? null, createdAt: d.data().createdAt?.toMillis?.() ?? 0 }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** Create, change (below = coins) or remove (below = null) the alert for one collectible. */
export async function setAlert(uid: string, itemId: string, below: number | null) {
  await rateLimit(`alert:${uid}`, 40, 3600);
  const ref = db().collection('priceAlerts').doc(`${uid}_${itemId}`);
  if (below === null) {
    await ref.delete();
    return { itemId, below: null };
  }
  if (!Number.isInteger(below) || below < 1 || below > MAX_PRICE) throw fail(400, 'bad_price', 'Pick a price between 1 and 1,000,000 coins.');
  const it = (await getItemIndex()).get(itemId);
  if (!it) throw fail(404, 'not_found', 'Unknown collectible.');
  const [cur, count] = await Promise.all([ref.get(), db().collection('priceAlerts').where('uid', '==', uid).count().get()]);
  if (!cur.exists && count.data().count >= MAX_ALERTS) throw fail(429, 'too_many_alerts', `You can have up to ${MAX_ALERTS} price alerts.`);
  await ref.set({ uid, itemId, name: it.name, image: it.image, rarity: it.rarity, below, active: true, lastFiredAt: cur.data()?.lastFiredAt ?? null, createdAt: cur.data()?.createdAt ?? Timestamp.now() });
  return { itemId, below };
}

/** Called after a listing is created or repriced. Notifies collectors whose target price it meets. */
export async function checkAlerts(listing: { id: string; itemId: string; price: number; sellerUid: string; name: string; image: string }) {
  const s = await db().collection('priceAlerts').where('itemId', '==', listing.itemId).limit(300).get();
  const now = Date.now();
  const due = s.docs.filter((d) => {
    const x = d.data();
    return x.active !== false && x.uid !== listing.sellerUid && listing.price <= x.below && (!x.lastFiredAt || now - x.lastFiredAt.toMillis() > ALERT_COOLDOWN_MS);
  });
  await Promise.all(
    due.map(async (d) => {
      // Claim the alert first so two listings at once cannot both fire it.
      const claimed = await db().runTransaction(async (tx) => {
        const cur = await tx.get(d.ref);
        const last = cur.data()?.lastFiredAt?.toMillis?.() ?? 0;
        if (!cur.exists || now - last <= ALERT_COOLDOWN_MS) return false;
        tx.update(d.ref, { lastFiredAt: Timestamp.now() });
        return true;
      });
      if (!claimed) return;
      await notifyUser(d.data().uid, {
        type: 'price_alert',
        title: 'Price alert',
        body: `${listing.name} was listed for ${listing.price.toLocaleString()} coins (your alert: ${d.data().below.toLocaleString()} or less).`,
        link: `/market/listing/${listing.id}`,
        image: listing.image,
        collapseKey: `alert_${listing.itemId}`,
      }).catch(() => {});
    }),
  );
  return due.length;
}
