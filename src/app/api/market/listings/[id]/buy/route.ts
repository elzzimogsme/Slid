import { z } from 'zod';
import { route, RequestId } from '@/lib/server/http';
import { invalidateMarketCache, purchaseListing } from '@/lib/server/market';

export const POST = route({ body: z.object({ price: z.number().int(), requestId: RequestId }) }, async ({ ctx, params, body }) => {
  const r = await purchaseListing(ctx!.uid, params.id, body.price, body.requestId);
  invalidateMarketCache();
  return r;
});
