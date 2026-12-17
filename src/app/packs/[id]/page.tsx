'use client';
import { notFound, useParams } from 'next/navigation';
import { Skeleton } from '@/components/ui';
import { usePack } from '@/lib/client/usePacks';
import { PackView } from './PackView';

export default function PackPage() {
  const { id } = useParams<{ id: string }>();
  const { pack, loading } = usePack(id);
  if (loading) return <div className="mx-auto max-w-[1400px] px-4 py-8 md:px-6"><Skeleton className="h-96 w-full" /></div>;
  if (!pack) notFound();
  return <PackView key={pack.id} initial={pack} />;
}
