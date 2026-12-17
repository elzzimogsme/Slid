import { z } from 'zod';
import { route, fail } from '@/lib/server/http';
import { acceptTrade, closeTrade, counterTrade, disputeTrade, getTrade } from '@/lib/server/trades';

const Side = z.object({ items: z.array(z.string().max(64)).max(10), coins: z.number().int() });

export const GET = route({}, async ({ ctx, params }) => getTrade(ctx!.uid, params.id));

export const POST = route(
  {
    body: z.object({
      action: z.enum(['accept', 'counter', 'decline', 'cancel', 'dispute']),
      revision: z.number().int().optional(),
      give: Side.optional(),
      get: Side.optional(),
      reason: z.string().max(1000).optional(),
    }),
  },
  async ({ ctx, params, body }) => {
    switch (body.action) {
      case 'accept':
        if (body.revision === undefined) throw fail(400, 'bad_input', 'revision is required.');
        return acceptTrade(ctx!.uid, params.id, body.revision);
      case 'counter':
        if (!body.give || !body.get || body.revision === undefined) throw fail(400, 'bad_input', 'give, get and revision are required.');
        return counterTrade(ctx!.uid, params.id, { give: body.give, get: body.get, revision: body.revision });
      case 'decline':
      case 'cancel':
        return closeTrade(ctx!.uid, params.id, body.action);
      case 'dispute':
        return disputeTrade(ctx!.uid, params.id, body.reason ?? '');
    }
  },
);
