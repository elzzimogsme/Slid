import 'server-only';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { fail } from './http';
import { CAPPED, type Edition } from '@/lib/editions';
import type { PackDoc } from './catalog';

const db = () => adminDb();
const LOCK_MS = 5 * 60_000;

/**
 * Serial numbers for copies that existed before serials did. Runs once per pack, the first time it is opened
 * after this feature shipped. Copies are numbered in the order they were first pulled (opening time), so the
 * earliest pull gets #0001. Existing numbers are never changed, and the issued counter only goes up, so a
 * serial is never reused even if a copy is later deleted.
 */
export async function initPackSupply(pack: Pick<PackDoc, 'id' | 'items'>) {
  const lockRef = db().collection('locks').doc(`supply_${pack.id}`);
  const packRef = db().collection('packs').doc(pack.id);
  const got = await db().runTransaction(async (tx) => {
    const [l, p] = await tx.getAll(lockRef, packRef);
    if (p.data()?.supplyReady) return 'done';
    if (l.exists && l.data()!.until.toMillis() > Date.now()) return 'busy';
    tx.set(lockRef, { until: Timestamp.fromMillis(Date.now() + LOCK_MS) });
    return 'mine';
  });
  if (got === 'done') return;
  if (got === 'busy') throw fail(503, 'numbering', 'Edition numbers are being assigned for this pack. Try again in a minute.');
  try {
    for (const item of pack.items) {
      const [inv, opens] = await Promise.all([
        db().collection('inventory').where('itemId', '==', item.id).get(),
        db().collection('openings').where('itemId', '==', item.id).get(),
      ]);
      const pulledAt = new Map<string, number>();
      for (const o of opens.docs) pulledAt.set(o.data().inventoryId, o.data().at?.toMillis?.() ?? 0);
      const first = (d: FirebaseFirestore.QueryDocumentSnapshot) => pulledAt.get(d.id) ?? d.data().acquiredAt?.toMillis?.() ?? 0;
      const supplyRef = db().collection('itemSupply').doc(item.id);
      const cur = await supplyRef.get();
      let next = Math.max(cur.data()?.issued ?? 0, ...inv.docs.map((d) => d.data().serial ?? 0)) + 1;
      const unnumbered = inv.docs.filter((d) => !d.data().serial).sort((a, b) => first(a) - first(b) || a.id.localeCompare(b.id));
      const batch = db().batch();
      for (const d of unnumbered) {
        const origin = d.data().history?.[0]?.uid ?? (d.data().acquiredVia === 'pack' ? d.data().uid : null);
        batch.update(d.ref, { serial: next++, edition: item.edition ?? 'standard', maxSupply: item.maxSupply ?? null, ...(origin ? { originalOwner: origin } : {}) });
      }
      await batch.commit();
      const firstAt = inv.docs.length ? Math.min(...inv.docs.map(first)) : null;
      await supplyRef.set(
        { itemId: item.id, packId: pack.id, issued: next - 1, edition: item.edition ?? 'standard', maxSupply: item.maxSupply ?? null, ...(firstAt ? { firstAt: Timestamp.fromMillis(firstAt) } : {}), updatedAt: Timestamp.now() },
        { merge: true },
      );
    }
    await packRef.set({ supplyReady: true }, { merge: true });
  } finally {
    await lockRef.delete().catch(() => {});
  }
}

export interface SupplyState {
  issued: number;
  maxSupply: number | null;
  edition: Edition;
}

export function supplyOf(doc: FirebaseFirestore.DocumentData | undefined, item: { edition?: Edition; maxSupply?: number }): SupplyState {
  return { issued: doc?.issued ?? 0, maxSupply: item.maxSupply ?? doc?.maxSupply ?? null, edition: item.edition ?? 'standard' };
}

/** Capped editions that cannot cover `qty` more pulls. The pack refuses to open rather than skip an item. */
export function soldOut(items: { id: string; name: string; edition?: Edition; maxSupply?: number }[], supply: Map<string, SupplyState>, qty: number) {
  return items.filter((i) => i.edition && CAPPED.includes(i.edition) && i.maxSupply && (supply.get(i.id)?.issued ?? 0) + qty > i.maxSupply);
}
