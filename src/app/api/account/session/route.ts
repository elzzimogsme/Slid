import { route, rateLimit } from '@/lib/server/http';
import { recordSignIn } from '@/lib/server/account';

/** Called once after each fresh Google + SMS sign-in to build the "recent login activity" list. */
export const POST = route({ allowNoProfile: true }, async ({ ctx, req }) => {
  await rateLimit(`session:${ctx!.uid}`, 20, 3600);
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '';
  if (ctx!.user) await recordSignIn(ctx!.uid, req.headers.get('user-agent') ?? '', ip);
  return {};
});
