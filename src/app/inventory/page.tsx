'use client';
import { routeSearch } from '@/lib/client/route';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Backpack, BookOpen, CheckSquare, Eye, Gem, Heart, LayoutGrid, Layers, List, Search, Tag, TrendingUp, Trophy, X } from 'lucide-react';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/Toasts';
import { CollectibleCard, ItemImage } from '@/components/items';
import { InspectOverlay } from '@/components/Inspect';
import { Button, CoinIcon, EmptyState, ErrorBox, Input, Modal, PageHeader, Progress, RarityBadge, Select, Skeleton, Tabs, Toggle, cn, timeAgo } from '@/components/ui';
import { api, ApiError, errMsg, newRequestId } from '@/lib/client/api';
import { sfx } from '@/lib/client/sound';
import { RARITIES, RARITY_META, rarityRank } from '@/lib/rarity';
import { MARKET_FEE_PCT, MAX_PRICE } from '@/lib/limits';
import type { InvItem, PriceRow } from '@/lib/types';
import { formatSerial } from '@/lib/editions';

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
  const [sort, setSort] = useState<'newest' | 'oldest' | 'rarity' | 'score' | 'score-low' | 'name' | 'value' | 'last-sale'>('rarity');
  const [prices, setPrices] = useState<Record<string, PriceRow> | null>(null);
  const [stack, setStack] = useState(true);
  const [view, setView] = useState<'grid' | 'list'>(() => {
    try {
      return localStorage.getItem('slid:invView') === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [inspect, setInspect] = useState<InvItem | null>(null);
  const showcase = me?.profile?.showcase ?? [];

  const load = useCallback(() => {
    setError(null);
    api<{ items: InvItem[] }>('/api/inventory')
      .then((d) => setItems(d.items))
      .catch((e) => setError(errMsg(e)));
    api<{ prices: Record<string, PriceRow> }>('/api/market/prices', { auth: false })
      .then((d) => setPrices(d.prices))
      .catch(() => setPrices({}));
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
      if (sort === 'oldest') return (a.acquiredAt ?? 0) - (b.acquiredAt ?? 0);
      if (sort === 'score') return b.score - a.score;
      if (sort === 'score-low') return a.score - b.score;
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'value') return (prices?.[b.itemId]?.estimate ?? -1) - (prices?.[a.itemId]?.estimate ?? -1);
      if (sort === 'last-sale') return (prices?.[b.itemId]?.lastSale ?? -1) - (prices?.[a.itemId]?.lastSale ?? -1);
      return rarityRank(b.rarity) - rarityRank(a.rarity) || a.units - b.units || (b.acquiredAt ?? 0) - (a.acquiredAt ?? 0);
    });
    if (!stack || selecting) return l.map((i) => ({ item: i, count: 1 }));
    const groups = new Map<string, { item: InvItem; count: number }>();
    for (const i of l) {
      const g = groups.get(i.itemId);
      if (g) g.count++;
      else groups.set(i.itemId, { item: i, count: 1 });
    }
    return [...groups.values()];
  }, [items, q, rarity, pack, sort, stack, tab, selecting, prices]);

  const stats = useMemo(() => {
    const l = items ?? [];
    const best = [...l].sort((a, b) => rarityRank(b.rarity) - rarityRank(a.rarity) || a.units - b.units)[0];
    const valued = l.filter((i) => prices?.[i.itemId]?.estimate != null);
    const value = valued.reduce((s, i) => s + prices![i.itemId].estimate!, 0);
    return { total: l.length, unique: new Set(l.map((i) => i.itemId)).size, score: l.reduce((s, i) => s + i.score, 0), best, value, valued: valued.length };
  }, [items, prices]);

  function chooseView(v: 'grid' | 'list') {
    setView(v);
    try {
      localStorage.setItem('slid:invView', v);
    } catch {}
  }
  function toggleSel(it: InvItem) {
    if (it.lock) {
      toast.error('Already in use', it.lock.type === 'listing' ? 'This collectible is already listed on the marketplace.' : 'This collectible is part of a pending trade.');
      return;
    }
    sfx.tab();
    setSel((s) => {
      const n = new Set(s);
      if (n.has(it.id)) n.delete(it.id);
      else n.add(it.id);
      return n;
    });
  }
  function exitSelect() {
    setSelecting(false);
    setSel(new Set());
  }
  const selectedItems = useMemo(() => (items ?? []).filter((i) => sel.has(i.id)), [items, sel]);
  const selectable = filtered.filter((g) => !g.item.lock);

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

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Collectibles" value={items ? stats.total.toLocaleString() : null} icon={<Layers className="h-4 w-4" />} />
        <Stat
          label={`Estimated value${items && prices && stats.valued < stats.total ? ` (${stats.valued} of ${stats.total} priced)` : ''}`}
          value={items && prices ? (stats.valued ? `≈ ${stats.value.toLocaleString()} coins` : 'Not enough sales yet') : null}
          icon={<TrendingUp className="h-4 w-4" />}
        />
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
                <option value="value">Estimated value: high to low</option>
                <option value="last-sale">Highest recent sale</option>
                <option value="score">Score: high to low</option>
                <option value="score-low">Score: low to high</option>
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="name">Name</option>
              </Select>
            </div>
            <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
              {!selecting && <Toggle checked={stack} onChange={setStack} label="Stack duplicates" />}
              <div className="flex rounded-lg border border-line bg-card/60 p-0.5" role="group" aria-label="Layout">
                {(['grid', 'list'] as const).map((v) => (
                  <button key={v} onClick={() => chooseView(v)} aria-pressed={view === v} className={cn('grid h-8 w-8 place-items-center rounded-md', view === v ? 'bg-white/10 text-white' : 'text-muted hover:text-white')} title={v === 'grid' ? 'Grid view' : 'List view'}>
                    {v === 'grid' ? <LayoutGrid className="h-4 w-4" /> : <List className="h-4 w-4" />}
                  </button>
                ))}
              </div>
              {selecting ? (
                <Button variant="ghost" size="sm" onClick={exitSelect}>
                  <X className="h-4 w-4" /> Done
                </Button>
              ) : (
                <Button variant="secondary" size="sm" onClick={() => setSelecting(true)} disabled={!items?.length}>
                  <CheckSquare className="h-4 w-4" /> Select
                </Button>
              )}
            </div>
          </div>
          {selecting && (
            <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-lime/30 bg-lime/[0.06] px-4 py-2.5 text-sm">
              <span className="font-semibold text-lime">{sel.size} selected</span>
              <span className="text-muted">Tap collectibles to select them for bulk listing. Listed or traded items can’t be selected.</span>
              <button className="ml-auto text-xs font-semibold text-soft hover:text-white" onClick={() => setSel(new Set(selectable.slice(0, MAX_BULK).map((g) => g.item.id)))}>
                Select first {Math.min(MAX_BULK, selectable.length)}
              </button>
              {sel.size > 0 && (
                <button className="text-xs font-semibold text-muted hover:text-white" onClick={() => setSel(new Set())}>
                  Clear
                </button>
              )}
            </div>
          )}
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
            ) : view === 'grid' ? (
              <motion.div layout className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {filtered.slice(0, 600).map(({ item, count }) => (
                  <div key={item.id} className="relative">
                    <CollectibleCard item={item} count={count} estimate={prices ? prices[item.itemId]?.estimate ?? null : undefined} selected={selecting && sel.has(item.id)} onClick={() => (selecting ? toggleSel(item) : setInspect(item))} />
                    {selecting && <SelectDot on={sel.has(item.id)} disabled={!!item.lock} />}
                  </div>
                ))}
              </motion.div>
            ) : (
              <InventoryList rows={filtered.slice(0, 600)} prices={prices} selecting={selecting} sel={sel} onToggle={toggleSel} onOpen={setInspect} />
            )}
          </div>
        </>
      ) : (
        <Collections cols={cols} />
      )}

      <AnimatePresence>
        {selecting && sel.size > 0 && (
          <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} className="fixed inset-x-0 bottom-4 z-40 mx-auto flex w-[min(92vw,640px)] items-center gap-3 rounded-2xl border border-line bg-ink-2/95 p-3 shadow-2xl backdrop-blur">
            <div className="flex -space-x-3 pl-1">
              {selectedItems.slice(0, 4).map((i) => (
                <ItemImage key={i.id} src={i.image} alt="" rarity={i.rarity} className="h-10 w-10 rounded-lg border border-line bg-card" />
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{sel.size} selected</p>
              <p className="text-xs text-muted">{selectedItems.reduce((s, i) => s + i.score, 0).toLocaleString()} collection score</p>
            </div>
            <Button variant="primary" onClick={() => setBulkOpen(true)} disabled={sel.size > MAX_BULK}>
              <Tag className="h-4 w-4" /> List {sel.size > MAX_BULK ? `up to ${MAX_BULK}` : sel.size}
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      <BulkListModal
        open={bulkOpen}
        items={selectedItems}
        onClose={() => setBulkOpen(false)}
        onDone={(listed) => {
          setBulkOpen(false);
          if (listed.length) {
            setSel((s) => {
              const n = new Set(s);
              listed.forEach((id) => n.delete(id));
              return n;
            });
            load();
          }
        }}
      />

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

const MAX_BULK = 10;

function SelectDot({ on, disabled }: { on: boolean; disabled: boolean }) {
  return (
    <span className={cn('pointer-events-none absolute left-2 top-2 z-10 grid h-6 w-6 place-items-center rounded-md border-2 text-[11px] font-black transition-colors', disabled ? 'border-white/15 bg-black/40' : on ? 'border-lime bg-lime text-ink' : 'border-white/40 bg-black/40')}>
      {on && '✓'}
    </span>
  );
}

function InventoryList({ rows, prices, selecting, sel, onToggle, onOpen }: { rows: { item: InvItem; count: number }[]; prices: Record<string, PriceRow> | null; selecting: boolean; sel: Set<string>; onToggle: (i: InvItem) => void; onOpen: (i: InvItem) => void }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-line/70">
      <div className="hidden grid-cols-[minmax(0,2.4fr)_1fr_0.8fr_1fr_auto] gap-4 bg-card/80 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted md:grid">
        <span>Collectible</span>
        <span>Rarity</span>
        <span className="text-right">Est. value</span>
        <span>Acquired</span>
        <span className="w-[136px] text-right">Actions</span>
      </div>
      <ul className="divide-y divide-line/60">
        {rows.map(({ item, count }) => {
          const on = sel.has(item.id);
          return (
            <li
              key={item.id}
              className={cn('grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 transition-colors md:grid-cols-[minmax(0,2.4fr)_1fr_0.8fr_1fr_auto] md:gap-4 md:px-4', on ? 'bg-lime/[0.07]' : 'hover:bg-white/[0.03]')}
              onClick={() => (selecting ? onToggle(item) : onOpen(item))}
            >
              <div className="flex min-w-0 items-center gap-3">
                {selecting && (
                  <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded border-2 text-[10px] font-black', item.lock ? 'border-white/15' : on ? 'border-lime bg-lime text-ink' : 'border-white/40')}>{on && '✓'}</span>
                )}
                <ItemImage src={item.image} alt="" rarity={item.rarity} className="h-12 w-12 shrink-0 rounded-lg bg-ink/60" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {item.name}
                    {count > 1 && <span className="ml-1.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold">×{count}</span>}
                  </p>
                  <p className="truncate text-xs text-muted">
                    {item.serial && count === 1 ? <span className="mr-1.5 font-semibold tabular-nums text-soft">{formatSerial(item.serial, item.maxSupply)}</span> : null}
                    {item.packName}
                    {item.lock && <span className="ml-2 font-semibold text-warn">{item.lock.type === 'listing' ? 'Listed' : 'In trade'}</span>}
                    <span className="md:hidden"> · {RARITY_META[item.rarity].label}</span>
                  </p>
                </div>
              </div>
              <div className="hidden md:block">
                <RarityBadge rarity={item.rarity} size="xs" />
              </div>
              <span className="hidden text-right text-sm tabular-nums md:block">
                {prices?.[item.itemId]?.estimate != null ? prices[item.itemId].estimate!.toLocaleString() : <span className="text-xs text-muted">—</span>}
                {count > 1 && prices?.[item.itemId]?.estimate != null && <span className="block text-[11px] text-muted">each</span>}
              </span>
              <span className="hidden text-xs text-muted md:block">
                {timeAgo(item.acquiredAt)}
                <span className="block text-[11px] capitalize">{item.acquiredVia === 'pack' ? 'from a pack' : item.acquiredVia === 'market' ? 'bought' : item.acquiredVia}</span>
              </span>
              <div className="flex justify-end gap-1.5 md:w-[136px]" onClick={(e) => e.stopPropagation()}>
                <Link href={`/item/${item.itemId}`} className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.06] text-soft hover:bg-white/10 hover:text-white" title="View collectible">
                  <Eye className="h-4 w-4" />
                </Link>
                {!item.lock && (
                  <Link href={`/market/sell?inv=${item.id}`} className="flex h-8 items-center gap-1 rounded-lg bg-lime/15 px-2.5 text-xs font-semibold text-lime hover:bg-lime/25">
                    <Tag className="h-3.5 w-3.5" /> List
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Lists several collectibles in one go. Each listing is its own server request with its own request id, so a
 * retry never double-lists, and every ownership/lock check still happens on the server.
 */
function BulkListModal({ open, items, onClose, onDone }: { open: boolean; items: InvItem[]; onClose: () => void; onDone: (listed: string[]) => void }) {
  const toast = useToast();
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [all, setAll] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Record<string, 'ok' | string>>({});
  const reqIds = useMemo(() => new Map<string, string>(), []);
  useEffect(() => {
    if (open) setResults({});
  }, [open]);
  const list = items.slice(0, MAX_BULK);
  const valid = (v: string | undefined) => !!v && /^\d+$/.test(v) && +v >= 1 && +v <= MAX_PRICE;
  const ready = list.length > 0 && list.every((i) => results[i.id] === 'ok' || valid(prices[i.id]));

  async function submit() {
    setBusy(true);
    const listed: string[] = [];
    const next: Record<string, 'ok' | string> = { ...results };
    for (const it of list) {
      if (next[it.id] === 'ok') continue;
      if (!reqIds.has(it.id)) reqIds.set(it.id, newRequestId());
      try {
        await api('/api/market/listings', { method: 'POST', body: { inventoryId: it.id, price: +prices[it.id], requestId: reqIds.get(it.id) } });
        next[it.id] = 'ok';
        listed.push(it.id);
        reqIds.delete(it.id);
      } catch (e) {
        next[it.id] = errMsg(e);
        if (!(e instanceof ApiError) || e.code !== 'offline') reqIds.delete(it.id);
        if (e instanceof ApiError && (e.code === 'rate_limited' || e.code === 'too_many_listings')) break;
      }
      setResults({ ...next });
    }
    setResults({ ...next });
    setBusy(false);
    const failed = list.filter((i) => next[i.id] !== 'ok').length;
    if (listed.length) {
      sfx.success();
      toast.success(`Listed ${listed.length} collectible${listed.length === 1 ? '' : 's'}`, failed ? `${failed} could not be listed — see the details.` : 'They are now live on the marketplace.');
    }
    if (!failed) onDone(listed);
    else if (listed.length) onDone(listed);
  }

  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={`List ${list.length} collectible${list.length === 1 ? '' : 's'}`}>
      <div className="flex items-end gap-2">
        <label className="flex-1 text-xs text-muted">
          Set every price to
          <Input inputMode="numeric" value={all} onChange={(e) => setAll(e.target.value.replace(/\D/g, ''))} placeholder="e.g. 250" className="mt-1" icon={<CoinIcon className="h-4 w-4" />} />
        </label>
        <Button variant="secondary" onClick={() => setPrices(Object.fromEntries(list.map((i) => [i.id, all])))} disabled={!valid(all)}>
          Apply
        </Button>
      </div>
      <ul className="mt-4 max-h-[46vh] space-y-2 overflow-y-auto pr-1">
        {list.map((i) => {
          const r = results[i.id];
          return (
            <li key={i.id} className={cn('flex items-center gap-3 rounded-xl border bg-ink/50 p-2', r === 'ok' ? 'border-lime/40' : r ? 'border-danger/50' : 'border-line/60')}>
              <ItemImage src={i.image} alt="" rarity={i.rarity} className="h-11 w-11 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{i.name}</p>
                {r && r !== 'ok' ? <p className="truncate text-[11px] text-danger">{r}</p> : <p className="text-[11px]" style={{ color: RARITY_META[i.rarity].color }}>{RARITY_META[i.rarity].label}</p>}
              </div>
              {r === 'ok' ? (
                <span className="text-xs font-semibold text-lime">Listed ✓</span>
              ) : (
                <Input inputMode="numeric" value={prices[i.id] ?? ''} onChange={(e) => setPrices((p) => ({ ...p, [i.id]: e.target.value.replace(/\D/g, '') }))} placeholder="Price" className="w-28" aria-label={`Price for ${i.name}`} icon={<CoinIcon className="h-3.5 w-3.5" />} />
              )}
            </li>
          );
        })}
      </ul>
      {items.length > MAX_BULK && <p className="mt-2 text-xs text-warn">You can list up to {MAX_BULK} at a time. The first {MAX_BULK} selected are shown.</p>}
      <p className="mt-3 text-xs text-muted">Prices are in Slid Coins (no cash value). A {MARKET_FEE_PCT}% marketplace fee is taken from each sale. You can cancel a listing any time before it sells.</p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button variant="ghost" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="primary" onClick={submit} loading={busy} disabled={!ready}>
          <Tag className="h-4 w-4" /> List all
        </Button>
      </div>
    </Modal>
  );
}
