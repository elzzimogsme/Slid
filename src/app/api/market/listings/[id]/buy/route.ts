import { z } from 'zod';
import { route, RequestId } from '@/lib/server/http';
import { invalidateMarketCache, purchaseListing } from '@/lib/server/market';
import { invalidateOfferCache } from '@/lib/server/offers';
import { invalidatePrices } from '@/lib/server/prices';

/** `price` and `total` are what the buyer saw; the sale fails rather than charge anything different. */
export const POST = route({ body: z.object({ price: z.number().int(), total: z.number().int().optional(), requestId: RequestId }) }, async ({ ctx, params, body }) => {
  const r = await purchaseListing(ctx!.uid, params.id, body.price, body.requestId, body.total);
  invalidateMarketCache();
  invalidateOfferCache();
  invalidatePrices();
  return r;
});
