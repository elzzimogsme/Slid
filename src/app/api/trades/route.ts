import { z } from 'zod';
import { route, RequestId, p2pEnabled } from '@/lib/server/http';
import { createTrade, listTrades } from '@/lib/server/trades';

const Side = z.object({ items: z.array(z.string().max(64)).max(10), coins: z.number().int() });

export const GET = route({}, async ({ ctx }) => ({ ...(await listTrades(ctx!.uid)), p2pTransfers: p2pEnabled() }));
export const POST = route(
  { body: z.object({ to: z.string().min(1).max(64), give: Side, get: Side, message: z.string().max(200).optional(), requestId: RequestId }) },
  async ({ ctx, body }) => createTrade(ctx!.uid, body, body.requestId),
);
