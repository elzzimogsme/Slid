import { route, rateLimit } from '@/lib/server/http';
import { isUsernameAvailable } from '@/lib/server/account';

export const GET = route({ allowNoProfile: true }, async ({ ctx, url }) => {
  await rateLimit(`uname:${ctx!.uid}`, 60, 60);
  return isUsernameAvailable(url.searchParams.get('name') ?? '');
});
