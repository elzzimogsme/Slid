import { z } from 'zod';
import { route, fail } from '@/lib/server/http';
import { deleteAccount } from '@/lib/server/account';

export const DELETE = route({ body: z.object({ confirm: z.string() }) }, async ({ ctx, body }) => {
  if (body.confirm !== ctx!.user!.username) throw fail(400, 'confirm_mismatch', 'Type your username exactly to confirm.');
  // Deleting requires a fresh sign-in (within 10 minutes) so a stolen session cannot do it.
  if (Date.now() / 1000 - ctx!.token.auth_time > 600) throw fail(403, 'reauth_required', 'Please sign in again to confirm it is you.');
  await deleteAccount(ctx!.uid);
  return { deleted: true };
});
