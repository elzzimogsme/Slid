import type { Metadata } from 'next';
import { packsForPage } from '@/lib/server/pages';
import { PacksCatalog } from './PacksCatalog';

export const metadata: Metadata = { title: 'Packs', description: 'Browse slid packs. Every pack publishes exact odds for every collectible.' };
export const dynamic = 'force-dynamic';

export default async function PacksPage() {
  const packs = await packsForPage();
  return <PacksCatalog initial={packs} />;
}
