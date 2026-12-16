import { route, fail } from '@/lib/server/http';
import { getPack, publicPack } from '@/lib/server/catalog';

export const GET = route({ auth: 'none' }, async ({ params }) => {
  const p = await getPack(params.id);
  if (!p || !p.published) throw fail(404, 'pack_not_found', 'That pack is not available.');
  return { pack: publicPack(p) };
});
