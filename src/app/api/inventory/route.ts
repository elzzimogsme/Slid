import { route } from '@/lib/server/http';
import { listInventory } from '@/lib/server/progression';
import { adminDb } from '@/lib/server/admin';
import { expireIfDue } from '@/lib/server/trades';

export const GET = route({}, async ({ ctx }) => {
  let items = await listInventory(ctx!.uid);
  // Release items held by trades that expired since the last cron run.
  const tradeLocks = items.filter((i) => i.lock?.type === 'trade').map((i) => i.lock!.id);
  if (tradeLocks.length && (await expireIfDue(tradeLocks))) items = await listInventory(ctx!.uid);
  const u = await adminDb().collection('users').doc(ctx!.uid).get();
  return { items, discovered: Object.keys(u.data()?.discovered ?? {}) };
});
