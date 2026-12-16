import { route } from '@/lib/server/http';
import { getPack } from '@/lib/server/catalog';
import { recordUniqueEvent } from '@/lib/server/effects';
import { weekKey } from '@/lib/time';

/** Server-observed visit for the "explore pack categories" quest (counted once per category per week). */
export const POST = route({}, async ({ ctx, params }) => {
  const p = await getPack(params.id);
  if (p?.published) await recordUniqueEvent(ctx!.uid, 'visit_pack_category', `${weekKey()}_${p.category}`);
  return {};
});
