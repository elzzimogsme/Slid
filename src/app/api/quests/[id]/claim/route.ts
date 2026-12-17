import { route, rateLimit } from '@/lib/server/http';
import { claimQuest } from '@/lib/server/progression';

export const POST = route({}, async ({ ctx, params }) => {
  await rateLimit(`claim:${ctx!.uid}`, 30, 60);
  return claimQuest(ctx!.uid, params.id);
});
