'use client';
import { routeSearch } from '@/lib/client/route';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Lock, PackageOpen, Tag } from 'lucide-react';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/Toasts';
import { ItemImage } from '@/components/items';
import { P2PNotice } from '@/components/market/P2PNotice';
import { ItemPicker } from '@/components/social/Feed';
import { Button, Card, Coins, EmptyState, Input, PageHeader, RarityBadge, Skeleton, Textarea, cn } from '@/components/ui';
import { api, ApiError, errMsg, newRequestId } from '@/lib/client/api';
import { formatOdds } from '@/lib/catalog';
import { MARKET_FEE_PCT, MAX_PRICE } from '@/lib/limits';
import type { InvItem } from '@/lib/types';

export default function SellPage() {
  return (
    <RequireAuth>
      <Sell />
    </RequireAuth>
  );
}

function Sell() {
  const { me } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [items, setItems] = useState<InvItem[] | null>(null);
  const [item, setItem] = useState<InvItem | null>(null);
  const [pick, setPick] = useState(false);
  const [price, setPrice] = useState('');
  const [desc, setDesc] = useState('');
  const [tags, setTags] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef<string | null>(null);

  useEffect(() => {
    api<{ items: InvItem[] }>('/api/inventory')
      .then((r) => {
        setItems(r.items);
        const inv = new URLSearchParams(routeSearch()).get('inv');
        const found = inv ? r.items.find((i) => i.id === inv) : null;
        if (found && !found.lock) setItem(found);
      })
      .catch((e) => setError(errMsg(e)));
  }, []);

  const n = Number(price);
  const valid = Number.isInteger(n) && n >= 1 && n <= MAX_PRICE;
  const fee = valid ? Math.floor((n * MARKET_FEE_PCT) / 100) : 0;
  const tagList = useMemo(
    () =>
      [...new Set(tags.split(/[,\s]+/).map((t) => t.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20)).filter((t) => t.length >= 2))].slice(0, 6),
    [tags],
  );
  const restricted = !!me?.user?.marketRestricted;

  async function submit() {
    if (!item || !valid) return;
    setBusy(true);
    setError(null);
    reqId.current ??= newRequestId();
    try {
      const r = await api<{ id: string }>('/api/market/listings', {
        method: 'POST',
        body: { inventoryId: item.id, price: n, description: desc.trim() || undefined, tags: tagList, requestId: reqId.current },
      });
      reqId.current = null;
      toast.success('Listed!', `${item.name} is now on the marketplace.`);
      router.push(`/market/listing/${r.id}`);
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'offline') reqId.current = null;
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1000px] space-y-5 px-4 py-6 md:px-6">
      <Link href="/market" className="inline-flex items-center gap-1 text-sm text-muted hover:text-white">
        <ChevronLeft className="h-4 w-4" /> Marketplace
      </Link>
      <PageHeader title="List a collectible" sub="Set a price in Slid Coins. Listed items are locked until you cancel or the listing sells." icon={<Tag className="h-6 w-6" />} />
      <P2PNotice enabled={!!me?.flags.p2pTransfers} />
      {restricted && (
        <div className="rounded-2xl border border-danger/40 bg-danger/10 p-4 text-sm text-soft">Your marketplace access is restricted. Contact support if you think this is a mistake.</div>
      )}

      {items === null && !error ? (
        <Skeleton className="h-80" />
      ) : items && items.length === 0 ? (
        <EmptyState
          icon={<PackageOpen className="h-8 w-8" />}
          title="Nothing to list yet"
          body="Open a pack to start your collection."
          action={
            <Link href="/packs">
              <Button variant="primary">Browse packs</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-[320px_1fr]">
          <Card className="flex flex-col items-center gap-3 p-5">
            {item ? (
              <>
                <div className="rarity-frame relative grid aspect-square w-full place-items-center rounded-xl" data-rarity={item.rarity}>
                  <div className="rarity-glow absolute inset-0" />
                  <ItemImage src={item.image} alt={item.name} rarity={item.rarity} className="relative h-[80%] w-[80%]" />
                </div>
                <div className="text-center">
                  <p className="font-semibold">{item.name}</p>
                  {item.variant && <p className="text-xs text-muted">{item.variant}</p>}
                  <div className="mt-1 flex items-center justify-center gap-2">
                    <RarityBadge rarity={item.rarity} />
                    <span className="text-xs text-muted">{formatOdds(item.units)} drop</span>
                  </div>
                  <p className="mt-1 text-xs text-muted">From {item.packName}</p>
                </div>
                <Button size="sm" onClick={() => setPick(true)}>
                  Change collectible
                </Button>
              </>
            ) : (
              <button onClick={() => setPick(true)} className="grid aspect-square w-full place-items-center rounded-xl border-2 border-dashed border-line text-muted transition-colors hover:border-lime/50 hover:text-white">
                <span className="flex flex-col items-center gap-2 text-sm">
                  <PackageOpen className="h-8 w-8" />
                  Choose a collectible
                </span>
              </button>
            )}
          </Card>

          <Card className="space-y-4 p-5">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Price</span>
              <Input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, '').slice(0, 7))} placeholder="e.g. 250" />
              <span className={cn('block text-xs', price && !valid ? 'text-danger' : 'text-muted')}>
                Whole Slid Coins, 1 – {MAX_PRICE.toLocaleString()}. Slid Coins have no cash value.
              </span>
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Description <span className="text-muted">(optional)</span></span>
              <Textarea rows={3} maxLength={500} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Anything buyers should know." />
              <span className="block text-right text-xs text-muted">{desc.length}/500</span>
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Tags <span className="text-muted">(optional, up to 6)</span></span>
              <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="lambo, rare, showcase" />
              {tagList.length > 0 && (
                <span className="flex flex-wrap gap-1.5">
                  {tagList.map((t) => (
                    <span key={t} className="rounded-md bg-card-2 px-2 py-0.5 text-xs text-soft">
                      #{t}
                    </span>
                  ))}
                </span>
              )}
            </label>

            <div className="space-y-1.5 rounded-xl border border-line bg-ink/60 p-4 text-sm">
              <Row label="Listing price" value={<Coins value={valid ? n : 0} />} />
              <Row label={`Marketplace fee (${MARKET_FEE_PCT}%)`} value={<span className="text-muted">−{fee.toLocaleString()}</span>} />
              <div className="border-t border-line pt-1.5">
                <Row label="You receive if it sells" value={<Coins value={valid ? n - fee : 0} className="font-semibold" />} />
              </div>
            </div>

            {item?.lock && (
              <p className="flex items-center gap-2 text-sm text-warn">
                <Lock className="h-4 w-4" /> This collectible is already listed or in a pending trade.
              </p>
            )}
            {error && <p className="text-sm text-danger">{error}</p>}
            <Button variant="primary" className="w-full" disabled={!item || !valid || restricted || !!item?.lock} loading={busy} onClick={submit}>
              List for {valid ? n.toLocaleString() : '—'} coins
            </Button>
            <p className="text-xs text-muted">
              By listing you agree to the{' '}
              <Link href="/legal/marketplace-rules" className="text-sky hover:underline">
                Marketplace Rules
              </Link>
              . Never arrange payments or trades outside slid.
            </p>
          </Card>
        </div>
      )}

      <ItemPicker
        open={pick}
        onClose={() => setPick(false)}
        filter={(i) => !i.lock}
        onPick={(i) => {
          setItem(i);
          setPick(false);
        }}
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted">{label}</span>
      {value}
    </div>
  );
}
