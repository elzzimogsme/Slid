import { z } from 'zod';
import { route, RequestId } from '@/lib/server/http';
import { invalidateOfferCache, makeOffer, myOffers } from '@/lib/server/offers';

export const GET = route({}, async ({ ctx }) => myOffers(ctx!.uid));

export const POST = route({ body: z.object({ listingId: z.string().min(1).max(64), amount: z.number().int(), requestId: RequestId }) }, async ({ ctx, body }) => {
  const r = await makeOffer(ctx!.uid, body.listingId, body.amount, body.requestId);
  invalidateOfferCache();
  return r;
});
