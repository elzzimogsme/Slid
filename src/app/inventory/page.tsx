'use client';
import { routeSearch } from '@/lib/client/route';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Backpack, BookOpen, Gem, Heart, Layers, Search, Trophy } from 'lucide-react';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/Toasts';
import { CollectibleCard, ItemImage } from '@/components/items';
import { InspectOverlay } from '@/components/Inspect';
import { Button, EmptyState, ErrorBox, Input, PageHeader, Progress, Select, Skeleton, Tabs, Toggle, cn } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import { sfx } from '@/lib/client/sound';
import { RARITIES, RARITY_META, rarityRank } from '@/lib/rarity';
import type { InvItem } from '@/lib/types';

interface Collection {
  packId: string;
  packName: string;
  collection: string;
  art: string;
  total: number;
  discovered: number;
  items: { id: string; name: string; rarity: InvItem['rarity']; image: string; units: number; score: number; discovered: boolean; owned: number }[];
}

export default function InventoryPage() {
  return (
    <RequireAuth>
      <Inventory />
    </RequireAuth>
  );
}

function Inventory() {
  const { me, refresh } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<'all' | 'favorites' | 'collections'>('all');
  const [items, setItems] = useState<InvItem[] | null>(null);
  const [cols, setCols] = useState<Collection[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [rarity, setRarity] = useState('all');
  const [pack, setPack] = useState('all');
  const [sort, setSort] = useState<'newest' | 'rarity' | 'score' | 'name'>('rarity');
  const [stack, setStack] = useState(true);
  const [inspect, setInspect] = useState<InvItem | null>(null);
  const showcase = me?.profile?.showcase ?? [];

  const load = useCallback(() => {
    setError(null);
    api<{ items: InvItem[] }>('/api/inventory')
      .then((d) => setItems(d.items))
      .catch((e) => setError(errMsg(e)));
    api<{ collections: Collection[] }>('/api/collections')
      .then((d) => setCols(d.collections))
      .catch(() => setCols([]));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    const t = new URLSearchParams(routeSearch()).get('tab');
    if (t === 'collections' || t === 'favorites') setTab(t);
  }, []);

  const packs = useMemo(() => Array.from(new Map((items ?? []).map((i) => [i.packId, i.packName])).entries()), [items]);
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    let l = (items ?? []).filter((i) => (tab !== 'favorites' || i.favorite) && (rarity === 'all' || i.rarity === rarity) && (pack === 'all' || i.packId === pack) && (!t || i.name.toLowerCase().includes(t)));
    l = [...l].sort((a, b) => {
      if (sort === 'newest') return (b.acquiredAt ?? 0) - (a.acquiredAt ?? 0);
      if (sort === 'score') return b.score - a.score;
      if (sort === 'name') return a.name.localeCompare(b.name);
      return rarityRank(b.rarity) - rarityRank(a.rarity) || a.units - b.units || (b.acquiredAt ?? 0) - (a.acquiredAt ?? 0);
    });
    if (!stack) return l.map((i) => ({ item: i, count: 1 }));
    const groups = new Map<string, { item: InvItem; count: number }>();
    for (const i of l) {
      const g = groups.get(i.itemId);
      if (g) g.count++;
      else groups.set(i.itemId, { item: i, count: 1 });
    }
    return [...groups.values()];
  }, [items, q, rarity, pack, sort, stack, tab]);

  const stats = useMemo(() => {
    const l = items ?? [];
    const best = [...l].sort((a, b) => rarityRank(b.rarity) - rarityRank(a.rarity) || a.units - b.units)[0];
    return { total: l.length, unique: new Set(l.map((i) => i.itemId)).size, score: l.reduce((s, i) => s + i.score, 0), best };
  }, [items]);

  async function favorite(it: InvItem, v: boolean) {
    setItems((l) => l?.map((x) => (x.id === it.id ? { ...x, favorite: v } : x)) ?? null);
    setInspect((x) => (x && x.id === it.id ? { ...x, favorite: v } : x));
    try {
      await api(`/api/inventory/${it.id}/favorite`, { method: 'POST', body: { favorite: v } });
    } catch (e) {
      setItems((l) => l?.map((x) => (x.id === it.id ? { ...x, favorite: !v } : x)) ?? null);
      toast.error('Could not update favorite', errMsg(e));
    }
  }

  async function toggleShowcase(it: InvItem) {
    const next = showcase.includes(it.id) ? showcase.filter((s) => s !== it.id) : [...showcase, it.id].slice(-5);
    try {
      await api('/api/account/profile', { method: 'PATCH', body: { showcase: next } });
      await refresh();
      toast.success(showcase.includes(it.id) ? 'Removed from showcase' : 'Added to your profile showcase');
    } catch (e) {
      toast.error('Could not update showcase', errMsg(e));
    }
  }

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-8 md:px-6">
      <PageHeader
        title="Inventory"
        sub="Your collectibles. Tap any card to inspect it in 3D."
        icon={<Backpack className="h-5 w-5" />}
        actions={
          me?.profile && (
            <Link href={`/u/${me.profile.username}`}>
              <Button variant="ghost" size="sm">
                View public profile
              </Button>
            </Link>
          )
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Collectibles" value={items ? stats.total.toLocaleString() : null} icon={<Layers className="h-4 w-4" />} />
        <Stat label="Unique" value={items ? stats.unique.toLocaleString() : null} icon={<BookOpen className="h-4 w-4" />} />
        <Stat label="Collection score" value={items ? stats.score.toLocaleString() : null} icon={<Gem className="h-4 w-4" />} />
        <Stat
          label="Rarest pull"
          value={items ? (stats.best ? stats.best.name : '—') : null}
          icon={<Trophy className="h-4 w-4" />}
          color={stats.best ? RARITY_META[stats.best.rarity].color : undefined}
        />
      </div>

      <Tabs
        className="mt-8"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'all', label: 'All', count: items?.length },
          { value: 'favorites', label: 'Favorites', count: items?.filter((i) => i.favorite).length, icon: <Heart className="h-3.5 w-3.5" /> },
          { value: 'collections', label: 'Collections', icon: <BookOpen className="h-3.5 w-3.5" /> },
        ]}
      />

      {error && (
        <div className="mt-6">
          <ErrorBox message={error} onRetry={load} />
        </div>
      )}

      {tab !== 'collections' ? (
        <>
          <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your collectibles" icon={<Search className="h-4 w-4" />} className="lg:max-w-xs" aria-label="Search inventory" />
            <div className="flex flex-wrap gap-2">
              <Select value={rarity} onChange={(e) => setRarity(e.target.value)} aria-label="Rarity">
                <option value="all">All rarities</option>
                {RARITIES.map((r) => (
                  <option key={r} value={r}>
                    {RARITY_META[r].label}
                  </option>
                ))}
              </Select>
              <Select value={pack} onChange={(e) => setPack(e.target.value)} aria-label="Pack">
                <option value="all">All packs</option>
                {packs.map(([id, n]) => (
                  <option key={id} value={id}>
                    {n}
                  </option>
                ))}
              </Select>
              <Select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort">
                <option value="rarity">Rarest first</option>
                <option value="newest">Newest</option>
                <option value="score">Highest score</option>
                <option value="name">Name</option>
              </Select>
            </div>
            <div className="lg:ml-auto">
              <Toggle checked={stack} onChange={setStack} label="Stack duplicates" />
            </div>
          </div>
          <div className="mt-6">
            {items === null ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {Array.from({ length: 12 }).map((_, i) => (
                  <Skeleton key={i} className="aspect-[4/5]" />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={tab === 'favorites' ? <Heart className="h-6 w-6" /> : <Backpack className="h-6 w-6" />}
                title={items.length === 0 ? 'Your inventory is empty' : tab === 'favorites' ? 'No favorites yet' : 'Nothing matches'}
                body={items.length === 0 ? 'Open your first pack to start your collection.' : tab === 'favorites' ? 'Inspect a collectible and tap Favorite to pin it here.' : 'Try clearing the filters.'}
                action={
                  items.length === 0 && (
                    <Link href="/packs">
                      <Button variant="primary">Browse packs</Button>
                    </Link>
                  )
                }
              />
            ) : (
              <motion.div layout className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {filtered.slice(0, 600).map(({ item, count }) => (
                  <CollectibleCard key={item.id} item={item} count={count} onClick={() => setInspect(item)} />
                ))}
              </motion.div>
            )}
          </div>
        </>
      ) : (
        <Collections cols={cols} />
      )}

      <AnimatePresence>
        {inspect && (
          <InspectOverlay
            item={inspect}
            onClose={() => setInspect(null)}
            onFavorite={(v) => favorite(inspect, v)}
            onShowcase={() => toggleShowcase(inspect)}
            inShowcase={showcase.includes(inspect.id)}
            p2p={me?.flags.p2pTransfers}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function Stat({ label, value, icon, color }: { label: string; value: string | null; icon: React.ReactNode; color?: string }) {
  return (
    <div className="rounded-2xl border border-line/70 bg-card/50 p-4">
      <p className="flex items-center gap-1.5 text-xs text-muted">
        {icon}
        {label}
      </p>
      {value === null ? <Skeleton className="mt-2 h-6 w-20" /> : <p className="mt-1.5 truncate text-lg font-bold" style={{ color }}>{value}</p>}
    </div>
  );
}

function Collections({ cols }: { cols: Collection[] | null }) {
  if (cols === null)
    return (
      <div className="mt-6 space-y-4">
        <Skeleton className="h-48" />
        <Skeleton className="h-48" />
      </div>
    );
  return (
    <div className="mt-6 space-y-5">
      {cols.map((c) => {
        const complete = c.discovered === c.total;
        return (
          <section key={c.packId} className={cn('rounded-2xl border bg-card/40 p-5', complete ? 'border-lime/40' : 'border-line/70')}>
            <div className="flex flex-wrap items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={c.art} alt="" className="h-16 w-14 object-contain" />
              <div className="min-w-0 flex-1">
                <h3 className="font-bold">{c.collection}</h3>
                <p className="text-sm text-muted">
                  {c.packName} · {c.discovered}/{c.total} discovered {complete && <span className="font-semibold text-lime">· Complete!</span>}
                </p>
                <Progress value={c.discovered} max={c.total} className="mt-2 max-w-md" />
              </div>
              <Link href={`/packs/${c.packId}`} onClick={() => sfx.nav()}>
                <Button size="sm" variant="secondary">
                  Open pack
                </Button>
              </Link>
            </div>
            <div className="mt-5 grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8 xl:grid-cols-12">
              {[...c.items]
                .sort((a, b) => rarityRank(b.rarity) - rarityRank(a.rarity) || a.units - b.units)
                .map((i) => (
                  <div
                    key={i.id}
                    title={i.discovered ? `${i.name}${i.owned ? ` · owned ×${i.owned}` : ' · discovered'}` : `Undiscovered ${RARITY_META[i.rarity].label}`}
                    className="relative aspect-square rounded-xl border bg-ink/60 p-1.5"
                    style={{ borderColor: i.discovered ? `${RARITY_META[i.rarity].color}66` : '#2d3a47' }}
                  >
                    {i.discovered ? (
                      <ItemImage src={i.image} alt={i.name} rarity={i.rarity} className="h-full w-full" />
                    ) : (
                      <div className="grid h-full w-full place-items-center text-xl font-black" style={{ color: `${RARITY_META[i.rarity].color}55` }}>
                        ?
                      </div>
                    )}
                    {i.owned > 0 && <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[9px] font-bold">×{i.owned}</span>}
                  </div>
                ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
