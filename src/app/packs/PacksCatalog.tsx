'use client';
import { useEffect, useMemo, useState } from 'react';
import { Package, Search, SlidersHorizontal } from 'lucide-react';
import { PackCard } from '@/components/items';
import { EmptyState, Input, PageHeader, Select, cn } from '@/components/ui';
import { api } from '@/lib/client/api';
import { sfx } from '@/lib/client/sound';
import type { Pack } from '@/lib/types';

const SORTS = {
  featured: 'Featured',
  popular: 'Most opened',
  'price-asc': 'Price: low to high',
  'price-desc': 'Price: high to low',
  name: 'Name',
} as const;

export function PacksCatalog({ initial }: { initial: Pack[] }) {
  const [packs, setPacks] = useState<Pack[]>(initial);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('All');
  const [sort, setSort] = useState<keyof typeof SORTS>('featured');

  useEffect(() => {
    api<{ packs: Pack[] }>('/api/packs', { auth: false })
      .then((d) => setPacks(d.packs))
      .catch(() => {});
  }, []);

  const categories = useMemo(() => ['All', ...Array.from(new Set(packs.map((p) => p.category)))], [packs]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    let l = packs.filter((p) => (cat === 'All' || p.category === cat) && (!t || p.name.toLowerCase().includes(t) || p.items.some((i) => i.name.toLowerCase().includes(t))));
    l = [...l].sort((a, b) => {
      if (sort === 'popular') return (b.opens ?? 0) - (a.opens ?? 0);
      if (sort === 'price-asc') return a.cost - b.cost;
      if (sort === 'price-desc') return b.cost - a.cost;
      if (sort === 'name') return a.name.localeCompare(b.name);
      return Number(b.tags.includes('featured')) - Number(a.tags.includes('featured'));
    });
    return l;
  }, [packs, q, cat, sort]);

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-8 md:px-6">
      <PageHeader title="Packs" sub="Every pack shows the exact odds of every collectible. No hidden adjustments." icon={<Package className="h-6 w-6" />} />
      <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search packs or items" icon={<Search className="h-4 w-4" />} className="md:max-w-xs" aria-label="Search packs" />
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
          {categories.map((c) => (
            <button
              key={c}
              onClick={() => {
                sfx.tab();
                setCat(c);
              }}
              className={cn('shrink-0 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors', cat === c ? 'border-lime/50 bg-lime/10 text-lime' : 'border-line bg-card/50 text-muted hover:text-white')}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 md:ml-auto">
          <SlidersHorizontal className="h-4 w-4 text-muted" />
          <Select value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)} aria-label="Sort packs">
            {Object.entries(SORTS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {shown.length ? (
        <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          {shown.map((p, i) => (
            <PackCard key={p.id} pack={p} priority={i < 4} />
          ))}
        </div>
      ) : (
        <div className="mt-10">
          <EmptyState icon={<Package className="h-6 w-6" />} title="No packs match" body="Try a different search or category." />
        </div>
      )}
    </div>
  );
}
