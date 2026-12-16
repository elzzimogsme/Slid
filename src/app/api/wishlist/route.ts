import { z } from 'zod';
import { route, rateLimit } from '@/lib/server/http';
import { getWishlist, setWishlist } from '@/lib/server/market';

export const GET = route({}, async ({ ctx }) => ({ items: await getWishlist(ctx!.uid) }));
export const POST = route({ body: z.object({ itemId: z.string().max(64), wanted: z.boolean() }) }, async ({ ctx, body }) => {
  await rateLimit(`wishlist:${ctx!.uid}`, 60, 60);
  return setWishlist(ctx!.uid, body.itemId, body.wanted);
});
