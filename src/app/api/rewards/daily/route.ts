import { route, rateLimit } from '@/lib/server/http';
import { claimDaily, getDailyState } from '@/lib/server/progression';

export const GET = route({}, async ({ ctx }) => getDailyState(ctx!.uid));
export const POST = route({}, async ({ ctx }) => {
  await rateLimit(`daily:${ctx!.uid}`, 10, 60);
  return claimDaily(ctx!.uid);
});
