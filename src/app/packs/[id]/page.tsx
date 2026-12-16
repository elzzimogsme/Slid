import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { packForPage } from '@/lib/server/pages';
import { PackView } from './PackView';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const pack = await packForPage((await params).id);
  if (!pack) return { title: 'Pack not found' };
  return {
    title: pack.name,
    description: `${pack.description} ${pack.items.length} collectibles with published odds.`,
    openGraph: { title: `${pack.name} · slid`, description: pack.description, images: [{ url: pack.art }] },
  };
}

export default async function PackPage({ params }: { params: Promise<{ id: string }> }) {
  const pack = await packForPage((await params).id);
  if (!pack) notFound();
  return <PackView initial={pack} />;
}
