import { route } from '@/lib/server/http';
import { adminDb } from '@/lib/server/admin';

export const GET = route({}, async ({ ctx }) => {
  const s = await adminDb().collection('openings').where('uid', '==', ctx!.uid).orderBy('at', 'desc').limit(100).get();
  return {
    openings: s.docs.map((d) => ({ id: d.id, packId: d.data().packId, packVersion: d.data().packVersion, itemId: d.data().itemId, rarity: d.data().rarity, roll: d.data().roll, odds: d.data().odds, cost: d.data().cost, at: d.data().at.toMillis() })),
  };
});
