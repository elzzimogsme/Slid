import 'server-only';
import { adminDb } from './admin';
import { fail } from './http';
import { getAllPacks, getItemIndex } from './catalog';
import { listingCard } from './social';

const db = () => adminDb();

/**
 * Everything the collectible detail page shows, in one call: catalog facts, live marketplace listings,
 * recent sales, how many copies exist, and (for a signed-in viewer) the copies they own.
 * Prices are Slid Coins chosen by players. They are not valuations and nothing here has cash value.
 */
export async function itemDetail(viewer: string | null, itemId: string) {
  const index = await getItemIndex();
  const item = index.get(itemId);
  if (!item) throw fail(404, 'not_found', 'Collectible not found.');
  const pack = (await getAllPacks()).find((p) => p.id === item.packId);

  const [listingSnap, copies, wantedDoc, mine, wished, blocked] = await Promise.all([
    db().collection('marketListings').where('itemId', '==', itemId).limit(150).get(),
    db().collection('inventory').where('itemId', '==', itemId).count().get(),
    db().collection('items').doc(itemId).get(),
    viewer ? db().collection('inventory').where('uid', '==', viewer).where('itemId', '==', itemId).limit(50).get() : null,
    viewer ? db().collection('wishlists').doc(`${viewer}_${itemId}`).get() : null,
    viewer ? (await import('./social')).blockedSet(viewer) : Promise.resolve(new Set<string>()),
  ]);

  const rows = listingSnap.docs.map(listingCard);
  const active = rows.filter((r) => r.status === 'active' && !blocked.has(r.sellerUid)).sort((a, b) => a.price - b.price);
  const sold = rows.filter((r) => r.status === 'sold' && r.soldAt).sort((a, b) => (b.soldAt ?? 0) - (a.soldAt ?? 0));
  const recent = sold.slice(0, 10);
  const avg = recent.length ? Math.round(recent.reduce((s, r) => s + r.price, 0) / recent.length) : null;

  return {
    item: {
      id: item.id,
      name: item.name,
      variant: item.variant ?? null,
      rarity: item.rarity,
      units: item.units,
      image: item.image,
      category: item.category,
      description: item.description,
      score: item.score,
      packId: item.packId,
      packName: item.packName,
      packArt: pack?.art ?? null,
      packCost: pack?.cost ?? null,
      packTheme: pack?.theme ?? null,
      inPack: !!pack?.published,
    },
    market: {
      listings: active.slice(0, 24),
      activeCount: active.length,
      lowest: active[0]?.price ?? null,
      lastSale: recent[0]?.price ?? null,
      averageRecent: avg,
      sales: recent.map((r) => ({ id: r.id, price: r.price, soldAt: r.soldAt, seller: r.seller.username })),
    },
    copies: copies.data().count,
    wanted: wantedDoc.data()?.wanted ?? 0,
    viewer: viewer
      ? {
          wishlisted: !!wished?.exists,
          owned: (mine?.docs ?? [])
            .map((d) => ({ id: d.id, acquiredAt: d.data().acquiredAt?.toMillis?.() ?? null, acquiredVia: d.data().acquiredVia as string, lock: d.data().lock ?? null }))
            .sort((a, b) => (b.acquiredAt ?? 0) - (a.acquiredAt ?? 0)),
        }
      : null,
  };
}
