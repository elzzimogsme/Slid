import { route } from '@/lib/server/http';
import { listInventory } from '@/lib/server/progression';
import { adminDb } from '@/lib/server/admin';

export const GET = route({}, async ({ ctx }) => {
  const [items, u] = await Promise.all([listInventory(ctx!.uid), adminDb().collection('users').doc(ctx!.uid).get()]);
  return { items, discovered: Object.keys(u.data()?.discovered ?? {}) };
});
