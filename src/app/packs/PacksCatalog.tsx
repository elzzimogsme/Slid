'use client';
import { useEffect, useMemo, useState } from 'react';
import { Flame, LayoutGrid, Package, Search, SlidersHorizontal, Sparkles, Star } from 'lucide-react';
import { PackCard } from '@/components/items';
import { EmptyState, Input, PageHeader, Select, Tabs, cn } from '@/components/ui';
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
  const [shelf, setShelf] = useState<'all' | 'featured' | 'trending' | 'new'>('all');

  useEffect(() => {
    api<{ packs: Pack[] }>('/api/packs', { auth: false })
      .then((d) => setPacks(d.packs))
      .catch(() => {});
  }, []);

  const categories = useMemo(() => ['All', ...Array.from(new Set(packs.map((p) => p.category)))], [packs]);
  // Trending = the most-opened packs (needs at least one opening). Computed from live opening counts.
  const trending = useMemo(() => new Set([...packs].filter((p) => (p.opens ?? 0) > 0).sort((a, b) => (b.opens ?? 0) - (a.opens ?? 0)).slice(0, Math.max(1, Math.ceil(packs.length / 3))).map((p) => p.id)), [packs]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    let l = packs.filter((p) => (cat === 'All' || p.category === cat) && (!t || p.name.toLowerCase().includes(t) || p.items.some((i) => i.name.toLowerCase().includes(t))));
    if (shelf === 'featured') l = l.filter((p) => p.tags.includes('featured'));
    if (shelf === 'new') l = l.filter((p) => p.tags.includes('new'));
    if (shelf === 'trending') l = l.filter((p) => trending.has(p.id)).sort((a, b) => (b.opens ?? 0) - (a.opens ?? 0));
    l = [...l].sort((a, b) => {
      if (sort === 'popular') return (b.opens ?? 0) - (a.opens ?? 0);
      if (sort === 'price-asc') return a.cost - b.cost;
      if (sort === 'price-desc') return b.cost - a.cost;
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (shelf === 'trending') return (b.opens ?? 0) - (a.opens ?? 0);
      return Number(b.tags.includes('featured')) - Number(a.tags.includes('featured'));
    });
    return l;
  }, [packs, q, cat, sort, shelf, trending]);

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-8 md:px-6">
      <PageHeader title="Packs" sub="Every pack shows the exact odds of every collectible. No hidden adjustments." icon={<Package className="h-6 w-6" />} />
      <Tabs
        value={shelf}
        onChange={setShelf}
        className="w-fit max-w-full"
        tabs={[
          { value: 'all', label: 'All packs', icon: <LayoutGrid className="h-3.5 w-3.5" />, count: packs.length },
          { value: 'featured', label: 'Featured', icon: <Star className="h-3.5 w-3.5" /> },
          { value: 'trending', label: 'Trending', icon: <Flame className="h-3.5 w-3.5" /> },
          { value: 'new', label: 'Recently added', icon: <Sparkles className="h-3.5 w-3.5" /> },
        ]}
      />
      <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-center">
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
        <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-[repeat(auto-fill,minmax(250px,1fr))]">
          {shown.map((p, i) => (
            <PackCard key={p.id} pack={p} priority={i < 4} trending={trending.has(p.id)} />
          ))}
        </div>
      ) : (
        <div className="mt-10">
          <EmptyState icon={<Package className="h-6 w-6" />} title="No packs match" body={shelf === 'trending' ? 'Nothing is trending yet. Open a pack to start the charts.' : 'Try a different search, shelf or category.'} />
        </div>
      )}
    </div>
  );
}
