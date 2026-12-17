import { route, rateLimit } from '@/lib/server/http';
import { exportData } from '@/lib/server/account';

export const GET = route({}, async ({ ctx }) => {
  await rateLimit(`export:${ctx!.uid}`, 3, 3600);
  return exportData(ctx!.uid);
});
