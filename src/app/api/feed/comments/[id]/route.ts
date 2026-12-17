import { route } from '@/lib/server/http';
import { deleteComment } from '@/lib/server/social';

export const DELETE = route({}, async ({ ctx, params }) => deleteComment(ctx!.uid, params.id, ctx!.isAdmin));
