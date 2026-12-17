import { z } from 'zod';
import { route, RequestId } from '@/lib/server/http';
import { actOnOffer, invalidateOfferCache } from '@/lib/server/offers';
import { invalidateMarketCache } from '@/lib/server/market';
import { invalidatePrices } from '@/lib/server/prices';

/**
 * One endpoint for every step of a negotiation. `amount` must match what the acting player saw (for accept) or
 * be their new proposal (raise / counter). The server decides whose turn it is.
 */
export const POST = route(
  {
    body: z.object({
      action: z.enum(['raise', 'withdraw', 'reject', 'counter', 'accept']),
      amount: z.number().int().optional(),
      buyerTotal: z.number().int().optional(),
      requestId: RequestId,
    }),
  },
  async ({ ctx, params, body }) => {
    const r = await actOnOffer(ctx!.uid, params.id, body.action, body);
    invalidateOfferCache();
    if (body.action === 'accept') {
      invalidateMarketCache();
      invalidatePrices();
    }
    return r;
  },
);
