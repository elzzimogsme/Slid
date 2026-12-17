'use client';
import { routeSearch } from '@/lib/client/route';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Bookmark, BookmarkCheck, Filter, Search, Store, Trash2, X } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/Toasts';
import { ListingTile } from '@/components/market/ListingTile';
import { Button, EmptyState, ErrorBox, Input, PageHeader, Select, Skeleton, cn, useDebounced } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import { CATEGORIES } from '@/lib/catalog';
import { RARITIES, RARITY_META } from '@/lib/rarity';
import { EDITIONS, EDITION_LABEL } from '@/lib/editions';
import type { ListingCard } from '@/lib/types';

interface Query {
  q: string;
  rarity: string[];
  category: string;
  pack: string;
  edition: string;
  min: string;
  max: string;
  sort: string;
  page: number;
}
const EMPTY: Query = { q: '', rarity: [], category: '', pack: '', edition: '', min: '', max: '', sort: 'newest', page: 0 };
const SORTS = {
  newest: 'Newest',
  cheapest: 'Price: low to high',
  priciest: 'Price: high to low',
  value: 'Highest market estimate',
  volume: 'Most traded (7 days)',
  rising: 'Biggest increase (7 days)',
  falling: 'Biggest decrease (7 days)',
  popular: 'Most popular',
  rarity: 'Rarest',
  score: 'Highest score',
};

function toParams(q: Query) {
  const p = new URLSearchParams();
  if (q.q) p.set('q', q.q);
  if (q.rarity.length) p.set('rarity', q.rarity.join(','));
  if (q.category) p.set('category', q.category);
  if (q.pack) p.set('pack', q.pack);
  if (q.edition) p.set('edition', q.edition);
  if (q.min) p.set('min', q.min);
  if (q.max) p.set('max', q.max);
  if (q.sort !== 'newest') p.set('sort', q.sort);
  if (q.page) p.set('page', String(q.page));
  return p;
}
function fromParams(sp: URLSearchParams): Query {
  return { q: sp.get('q') ?? '', rarity: sp.get('rarity')?.split(',').filter(Boolean) ?? [], category: sp.get('category') ?? '', pack: sp.get('pack') ?? '', edition: sp.get('edition') ?? '', min: sp.get('min') ?? '', max: sp.get('max') ?? '', sort: sp.get('sort') ?? 'newest', page: Number(sp.get('page')) || 0 };
}

export default function MarketSearch() {
  const { status } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [q, setQ] = useState<Query | null>(null);
  const [data, setData] = useState<{ total: number; listings: ListingCard[]; page: number; pages: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; name: string; query: Record<string, string> }[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const dq = useDebounced(q, 300);

  useEffect(() => setQ(fromParams(new URLSearchParams(routeSearch()))), []);
  useEffect(() => {
    if (!dq || status === 'loading') return;
    const p = toParams(dq);
    router.replace(`/market/search${p.size ? `?${p}` : ''}`, { scroll: false });
    setData(null);
    setError(null);
    api<typeof data>(`/api/market/search?${p}`, { auth: status === 'ready' })
      .then(setData)
      .catch((e) => setError(errMsg(e)));
  }, [dq, status, router]);
  const loadSaved = useCallback(() => {
    if (status === 'ready')
      api<{ searches: typeof saved }>('/api/market/saved-searches')
        .then((d) => setSaved(d.searches))
        .catch(() => {});
  }, [status]);
  useEffect(loadSaved, [loadSaved]);

  if (!q) return null;
  const set = (patch: Partial<Query>) => setQ({ ...q, page: 0, ...patch });
  const active = toParams({ ...q, page: 0 }).toString();

  async function saveSearch() {
    const name = prompt('Name this search', q!.q || q!.category || 'My search');
    if (!name) return;
    try {
      await api('/api/market/saved-searches', { method: 'POST', body: { name: name.slice(0, 40), query: Object.fromEntries(toParams({ ...q!, page: 0 })) } });
      toast.success('Search saved', 'We’ll notify you when new listings match.');
      loadSaved();
    } catch (e) {
      toast.error('Could not save search', errMsg(e));
    }
  }

  const filters = (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Rarity</p>
        <div className="flex flex-wrap gap-1.5">
          {RARITIES.map((r) => {
            const on = q.rarity.includes(r);
            return (
              <button key={r} onClick={() => set({ rarity: on ? q.rarity.filter((x) => x !== r) : [...q.rarity, r] })} className={cn('rounded-lg border px-2.5 py-1 text-xs font-semibold', on ? 'bg-white/10' : 'border-line text-muted')} style={on ? { borderColor: RARITY_META[r].color, color: RARITY_META[r].color } : undefined}>
                {RARITY_META[r].label}
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Category</p>
        <Select value={q.category} onChange={(e) => set({ category: e.target.value })} className="w-full">
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Edition</p>
        <Select value={q.edition} onChange={(e) => set({ edition: e.target.value })} className="w-full" aria-label="Edition">
          <option value="">All editions</option>
          {EDITIONS.map((e) => (
            <option key={e} value={e}>
              {EDITION_LABEL[e]}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Price (Slid Coins)</p>
        <div className="flex items-center gap-2">
          <Input value={q.min} onChange={(e) => set({ min: e.target.value.replace(/\D/g, '') })} placeholder="Min" inputMode="numeric" aria-label="Minimum price" />
          <span className="text-muted">–</span>
          <Input value={q.max} onChange={(e) => set({ max: e.target.value.replace(/\D/g, '') })} placeholder="Max" inputMode="numeric" aria-label="Maximum price" />
        </div>
      </div>
      <Button variant="ghost" size="sm" onClick={() => setQ({ ...EMPTY })}>
        <X className="h-4 w-4" /> Clear filters
      </Button>
      {status === 'ready' && saved.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Saved searches</p>
          <div className="space-y-1">
            {saved.map((s) => (
              <div key={s.id} className="flex items-center gap-2">
                <button onClick={() => setQ(fromParams(new URLSearchParams(s.query)))} className="flex-1 truncate rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/5">
                  {s.name}
                </button>
                <button
                  onClick={() => api('/api/market/saved-searches', { method: 'DELETE', body: { id: s.id } }).then(loadSaved)}
                  className="p-1 text-muted hover:text-danger"
                  aria-label={`Delete saved search ${s.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const isSaved = saved.some((s) => new URLSearchParams(s.query).toString() === active);
  return (
    <div className="mx-auto max-w-[1400px] px-4 py-8 md:px-6">
      <PageHeader title="Search marketplace" icon={<Store className="h-5 w-5" />} />
      <div className="flex flex-col gap-3 md:flex-row">
        <Input value={q.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search collectibles, packs or sellers" icon={<Search className="h-4 w-4" />} autoFocus aria-label="Search" />
        <div className="flex gap-2">
          <Select value={q.sort} onChange={(e) => set({ sort: e.target.value })} aria-label="Sort">
            {Object.entries(SORTS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Button variant="secondary" className="md:hidden" onClick={() => setShowFilters((s) => !s)}>
            <Filter className="h-4 w-4" />
          </Button>
          {status === 'ready' && (
            <Button variant="secondary" onClick={saveSearch} disabled={!active || isSaved} title="Save this search">
              {isSaved ? <BookmarkCheck className="h-4 w-4 text-lime" /> : <Bookmark className="h-4 w-4" />}
              <span className="hidden sm:inline">{isSaved ? 'Saved' : 'Save search'}</span>
            </Button>
          )}
        </div>
      </div>
      <div className="mt-6 grid gap-6 md:grid-cols-[240px_1fr]">
        <aside className={cn('rounded-2xl border border-line/70 bg-card/40 p-4 md:block md:self-start', showFilters ? 'block' : 'hidden')}>{filters}</aside>
        <div>
          {error && <ErrorBox message={error} />}
          {!data && !error && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
              {Array.from({ length: 10 }).map((_, i) => (
                <Skeleton key={i} className="aspect-[3/4]" />
              ))}
            </div>
          )}
          {data && (
            <>
              <p className="mb-3 text-sm text-muted">{data.total.toLocaleString()} results</p>
              {data.listings.length === 0 ? (
                <EmptyState icon={<Search className="h-6 w-6" />} title="No listings match" body="Try other filters, or save this search to get notified when something is listed." />
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                  {data.listings.map((l) => (
                    <ListingTile key={l.id} listing={l} />
                  ))}
                </div>
              )}
              {data.pages > 1 && (
                <div className="mt-6 flex items-center justify-center gap-3">
                  <Button variant="secondary" size="sm" disabled={q.page === 0} onClick={() => setQ({ ...q, page: q.page - 1 })}>
                    Previous
                  </Button>
                  <span className="text-sm text-muted">
                    Page {q.page + 1} of {data.pages}
                  </span>
                  <Button variant="secondary" size="sm" disabled={q.page + 1 >= data.pages} onClick={() => setQ({ ...q, page: q.page + 1 })}>
                    Next
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
