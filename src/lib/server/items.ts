import 'server-only';
import { adminDb } from './admin';
import { fail } from './http';
import { getAllPacks, getItemIndex } from './catalog';
import { listingCard } from './social';
import { itemMarketData } from './prices';
import { OFFER_OPEN } from '@/lib/offers';

/** Highest open, unexpired offer across the given active listings (the item's "highest bid"). */
async function highestOpenOffer(listingIds: string[]) {
  if (!listingIds.length) return null;
  let best: number | null = null;
  for (let i = 0; i < listingIds.length; i += 30) {
    const s = await db().collection('marketOffers').where('listingId', 'in', listingIds.slice(i, i + 30)).get();
    for (const d of s.docs) {
      const x = d.data();
      if ((OFFER_OPEN as readonly string[]).includes(x.status) && x.expiresAt.toMillis() > Date.now()) best = Math.max(best ?? 0, x.amount);
    }
  }
  return best;
}

const db = () => adminDb();

/**
 * Everything the collectible detail page shows, in one call: catalog facts, live marketplace listings,
 * recent sales, how many copies exist, and (for a signed-in viewer) the copies they own.
 * Prices are Slid Coins. The market estimate comes only from completed sales (see lib/valuation.ts); nothing has cash value.
 */
export async function itemDetail(viewer: string | null, itemId: string) {
  const index = await getItemIndex();
  const item = index.get(itemId);
  if (!item) throw fail(404, 'not_found', 'Collectible not found.');
  const pack = (await getAllPacks()).find((p) => p.id === item.packId);

  const OWNER_SCAN = 1000;
  const [listingSnap, copies, copyScan, supplyDoc, wantedDoc, mine, wished, blocked, alert] = await Promise.all([
    db().collection('marketListings').where('itemId', '==', itemId).limit(150).get(),
    db().collection('inventory').where('itemId', '==', itemId).count().get(),
    db().collection('inventory').where('itemId', '==', itemId).limit(OWNER_SCAN).get(),
    db().collection('itemSupply').doc(itemId).get(),
    db().collection('items').doc(itemId).get(),
    viewer ? db().collection('inventory').where('uid', '==', viewer).where('itemId', '==', itemId).limit(50).get() : null,
    viewer ? db().collection('wishlists').doc(`${viewer}_${itemId}`).get() : null,
    viewer ? (await import('./social')).blockedSet(viewer) : Promise.resolve(new Set<string>()),
    viewer ? db().collection('priceAlerts').doc(`${viewer}_${itemId}`).get() : null,
  ]);

  const rows = listingSnap.docs.map(listingCard);
  const active = rows.filter((r) => r.status === 'active' && !blocked.has(r.sellerUid)).sort((a, b) => a.price - b.price);
  const sold = rows.filter((r) => r.status === 'sold' && r.soldAt).sort((a, b) => (b.soldAt ?? 0) - (a.soldAt ?? 0));
  const recent = sold.slice(0, 10);
  const { valuation, sales } = await itemMarketData(itemId, active[0]?.price ?? null);
  const highestOffer = await highestOpenOffer(active.map((r) => r.id));
  const owners = new Set(copyScan.docs.map((d) => d.data().uid));
  const sup = supplyDoc.data();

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
      highestOffer,
      lastSale: valuation.lastSale,
      averageRecent: valuation.averagePrice,
      valuation,
      // Completed, unflagged sales only (flagged sales are kept for review but never charted or valued).
      history: sales.filter((x) => !x.excluded).map((x) => ({ price: x.price, at: x.at })),
      sales: recent.map((r) => ({ id: r.id, price: r.soldPrice ?? r.price, soldAt: r.soldAt, seller: r.seller.username, via: r.soldVia ?? 'buy' })),
    },
    copies: copies.data().count,
    supply: {
      edition: item.edition ?? 'standard',
      maxSupply: item.maxSupply ?? null,
      issued: Math.max(sup?.issued ?? 0, copies.data().count),
      circulating: copies.data().count,
      owners: owners.size,
      ownersCapped: copyScan.size >= OWNER_SCAN,
      listed: active.length,
      sold: valuation.totalSales,
      firstAt: sup?.firstAt?.toMillis?.() ?? null,
    },
    wanted: wantedDoc.data()?.wanted ?? 0,
    viewer: viewer
      ? {
          wishlisted: !!wished?.exists,
          alert: alert?.exists ? (alert.data()!.below as number) : null,
          owned: (mine?.docs ?? [])
            .map((d) => ({ id: d.id, serial: (d.data().serial as number) ?? null, acquiredAt: d.data().acquiredAt?.toMillis?.() ?? null, acquiredVia: d.data().acquiredVia as string, lock: d.data().lock ?? null }))
            .sort((a, b) => (b.acquiredAt ?? 0) - (a.acquiredAt ?? 0)),
        }
      : null,
  };
}
