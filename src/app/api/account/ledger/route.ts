import { route } from '@/lib/server/http';
import { adminDb } from '@/lib/server/admin';

export const GET = route({}, async ({ ctx }) => {
  const s = await adminDb().collection('coinLedger').where('uid', '==', ctx!.uid).orderBy('at', 'desc').limit(100).get();
  return { entries: s.docs.map((d) => ({ id: d.id, delta: d.data().delta, reason: d.data().reason, balanceAfter: d.data().balanceAfter, at: d.data().at.toMillis() })) };
});
