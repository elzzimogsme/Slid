'use client';
import { Skeleton } from '@/components/ui';
import { usePacks } from '@/lib/client/usePacks';
import { Home } from './Home';

export default function HomePage() {
  const { packs } = usePacks();
  if (!packs) return <div className="mx-auto max-w-[1400px] px-4 py-8 md:px-6"><Skeleton className="h-72 w-full" /></div>;
  return <Home packs={packs} />;
}
