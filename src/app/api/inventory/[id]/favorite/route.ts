import { z } from 'zod';
import { route, rateLimit } from '@/lib/server/http';
import { toggleFavorite } from '@/lib/server/progression';

export const POST = route({ body: z.object({ favorite: z.boolean() }) }, async ({ ctx, params, body }) => {
  await rateLimit(`invfav:${ctx!.uid}`, 60, 60);
  return toggleFavorite(ctx!.uid, params.id, body.favorite);
});
