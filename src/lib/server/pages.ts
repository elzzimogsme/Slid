import 'server-only';
import { getPack, getPublishedPacks, publicPack, type PublicPack } from './catalog';
import { isConfigured } from './admin';
import { DEFAULT_PACKS } from '@/lib/catalog';

/**
 * Server-side data for public pages (SEO + first paint). Falls back to the built-in catalog only for
 * presentation when the database is not configured; all actions still go through the API.
 */
export async function packsForPage(): Promise<PublicPack[]> {
  try {
    if (isConfigured()) return (await getPublishedPacks()).map(publicPack);
  } catch {}
  return DEFAULT_PACKS.filter((p) => p.published).map((p) => ({ ...p, version: 1, opens: 0, items: p.items.map((i) => ({ ...i, variant: i.variant ?? null })) }));
}

export async function packForPage(id: string): Promise<PublicPack | null> {
  try {
    if (isConfigured()) {
      const p = await getPack(id);
      return p && p.published ? publicPack(p) : null;
    }
  } catch {}
  return (await packsForPage()).find((p) => p.id === id) ?? null;
}
