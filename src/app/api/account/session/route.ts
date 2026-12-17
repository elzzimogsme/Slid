import { route, rateLimit } from '@/lib/server/http';
import { recordSignIn, requestMeta } from '@/lib/server/account';

/**
 * Called once after each fresh Google + SMS sign-in to build the "recent login activity" list.
 * Brand-new players have no profile yet; their first sign-in is recorded when the profile is created.
 */
export const POST = route({ allowNoProfile: true }, async ({ ctx, req }) => {
  await rateLimit(`session:${ctx!.uid}`, 20, 3600);
  const { ua, ip } = requestMeta(req);
  if (ctx!.user) await recordSignIn(ctx!.uid, ua, ip);
  return {};
});
