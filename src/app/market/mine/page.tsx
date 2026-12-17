'use client';
import { routeSearch } from '@/lib/client/route';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Bell, Bookmark, Gavel, Heart, LayoutDashboard, Plus, Receipt, Star, Store, Trash2 } from 'lucide-react';
import { AlertsList, BuyerOverview, OfferRows, SellerOverview, type Alert, type BuyerStats, type SellerStats } from '@/components/market/Dashboards';
import { formatSerial } from '@/lib/editions';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/Toasts';
import { ItemImage } from '@/components/items';
import { ListingTile } from '@/components/market/ListingTile';
import { P2PNotice } from '@/components/market/P2PNotice';
import { ReviewDialog } from '@/components/market/ReviewDialog';
import { Button, Card, Coins, EmptyState, ErrorBox, PageHeader, RarityBadge, Skeleton, Tabs, cn, timeAgo } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import type { ListingCard, OfferView } from '@/lib/types';
import type { Rarity } from '@/lib/rarity';

interface Txn {
  id: string;
  role: 'buyer' | 'seller';
  item: { name: string; image: string; rarity: Rarity };
  price: number;
  fee: number;
  via: string;
  serial: number | null;
  buyerTotal: number;
  proceeds: number;
  at: number;
  reviewed: boolean;
  listingId: string;
}
interface Mine {
  listings: (ListingCard & { description?: string })[];
  transactions: Txn[];
  favorites: ListingCard[];
  offers: { made: OfferView[]; received: OfferView[] };
  seller: SellerStats;
  buyer: BuyerStats;
}
interface Wish {
  itemId: string;
  name: string;
  image: string;
  rarity: Rarity;
  packId: string;
  at: number;
  wantedBy: number;
  listings: number;
}
type Tab = 'overview' | 'listings' | 'offers' | 'history' | 'favorites' | 'wishlist' | 'alerts';
const TABS: Tab[] = ['overview', 'listings', 'offers', 'history', 'favorites', 'wishlist', 'alerts'];

export default function MyMarketPage() {
  return (
    <RequireAuth>
      <MyMarket />
    </RequireAuth>
  );
}

function MyMarket() {
  const { me } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('overview');
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [offerSide, setOfferSide] = useState<'received' | 'made'>('received');
  const [d, setD] = useState<Mine | null>(null);
  const [wish, setWish] = useState<Wish[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<Txn | null>(null);
  const [filter, setFilter] = useState<'open' | 'closed'>('open');

  const load = useCallback(() => {
    setError(null);
    Promise.all([api<Mine>('/api/market/mine'), api<{ items: Wish[] }>('/api/wishlist'), api<{ alerts: Alert[] }>('/api/market/alerts').catch(() => ({ alerts: [] as Alert[] }))])
      .then(([m, w, a]) => {
        setD(m);
        setWish(w.items);
        setAlerts(a.alerts);
      })
      .catch((e) => setError(errMsg(e)));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    const t = new URLSearchParams(routeSearch()).get('tab');
    if (t === 'sales') setTab('history');
    else if (TABS.includes(t as Tab)) setTab(t as Tab);
  }, []);

  async function unwish(itemId: string) {
    try {
      await api('/api/wishlist', { method: 'POST', body: { itemId, wanted: false } });
      setWish((w) => w?.filter((x) => x.itemId !== itemId) ?? null);
    } catch (e) {
      toast.error('Could not update wishlist', errMsg(e));
    }
  }

  const open = d?.listings.filter((l) => l.status === 'active' || l.status === 'paused') ?? [];
  const closed = d?.listings.filter((l) => l.status !== 'active' && l.status !== 'paused') ?? [];
  const shown = filter === 'open' ? open : closed;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5 px-4 py-6 md:px-6">
      <PageHeader
        title="My market"
        sub="Seller center and buyer dashboard: listings, offers, sales, purchases and alerts."
        icon={<Store className="h-6 w-6" />}
        actions={
          <Link href="/market/sell">
            <Button variant="primary">
              <Plus className="h-4 w-4" /> New listing
            </Button>
          </Link>
        }
      />
      <P2PNotice enabled={!!me?.flags.p2pTransfers} />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'overview', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
          { value: 'listings', label: 'Listings', count: open.length, icon: <Store className="h-4 w-4" /> },
          { value: 'offers', label: 'Offers', count: d ? d.seller.offersWaiting + d.buyer.countersWaiting || undefined : undefined, icon: <Gavel className="h-4 w-4" /> },
          { value: 'history', label: 'Sales & purchases', count: d?.transactions.length, icon: <Receipt className="h-4 w-4" /> },
          { value: 'favorites', label: 'Favorites', count: d?.favorites.length, icon: <Heart className="h-4 w-4" /> },
          { value: 'wishlist', label: 'Wishlist', count: wish?.length, icon: <Bookmark className="h-4 w-4" /> },
          { value: 'alerts', label: 'Price alerts', count: alerts?.length, icon: <Bell className="h-4 w-4" /> },
        ]}
      />
      {error ? (
        <ErrorBox message={error} onRetry={load} />
      ) : !d || !wish ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 10 }, (_, i) => (
            <Skeleton key={i} className="aspect-[3/4]" />
          ))}
        </div>
      ) : tab === 'overview' ? (
        <div className="space-y-8">
          <SellerOverview s={d.seller} goOffers={() => {
            setOfferSide('received');
            setTab('offers');
          }} />
          <BuyerOverview b={d.buyer} goOffers={() => {
            setOfferSide('made');
            setTab('offers');
          }} />
        </div>
      ) : tab === 'offers' ? (
        <div className="space-y-4">
          <div className="flex gap-2">
            {(['received', 'made'] as const).map((f) => (
              <button key={f} onClick={() => setOfferSide(f)} className={cn('rounded-lg px-3 py-1.5 text-sm font-medium', offerSide === f ? 'bg-lime text-ink' : 'bg-card-2 text-soft hover:text-white')}>
                {f === 'received' ? `Received (${d.offers.received.length})` : `Made (${d.offers.made.length})`}
              </button>
            ))}
          </div>
          <OfferRows offers={offerSide === 'received' ? d.offers.received : d.offers.made} side={offerSide} />
        </div>
      ) : tab === 'alerts' ? (
        <AlertsList alerts={alerts ?? []} onChanged={load} />
      ) : tab === 'listings' ? (
        <div className="space-y-4">
          <div className="flex gap-2">
            {(['open', 'closed'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn('rounded-lg px-3 py-1.5 text-sm font-medium', filter === f ? 'bg-lime text-ink' : 'bg-card-2 text-soft hover:text-white')}
              >
                {f === 'open' ? `Active & paused (${open.length})` : `Sold & closed (${closed.length})`}
              </button>
            ))}
          </div>
          {shown.length ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {shown.map((l) => (
                <ListingTile key={l.id} listing={l} />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Store className="h-8 w-8" />}
              title={filter === 'open' ? 'No active listings' : 'Nothing here yet'}
              body={filter === 'open' ? 'List a collectible from your inventory to see it here.' : 'Sold and cancelled listings appear here.'}
              action={
                filter === 'open' ? (
                  <Link href="/market/sell">
                    <Button variant="primary">List a collectible</Button>
                  </Link>
                ) : undefined
              }
            />
          )}
        </div>
      ) : tab === 'history' ? (
        d.transactions.length ? (
          <Card className="divide-y divide-line/70">
            {d.transactions.map((t) => (
              <div key={t.id} className="flex items-center gap-3 p-3">
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-card-2">
                  <ItemImage src={t.item.image} alt={t.item.name} rarity={t.item.rarity} className="h-10 w-10" />
                </div>
                <div className="min-w-0 flex-1">
                  <Link href={`/market/listing/${t.listingId}`} className="line-clamp-1 font-medium hover:underline">
                    {t.item.name}
                  </Link>
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <RarityBadge rarity={t.item.rarity} size="xs" />
                    {t.serial ? <span className="tabular-nums">{formatSerial(t.serial)}</span> : null}
                    <span>
                      {t.role === 'buyer' ? 'Bought' : 'Sold'}
                      {t.via === 'offer' ? ' via offer' : ''} {timeAgo(t.at)}
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <Coins value={t.role === 'buyer' ? -t.buyerTotal : t.proceeds} className={cn('text-sm', t.role === 'buyer' ? 'text-soft' : 'text-lime')} />
                  {t.role === 'seller' && <p className="text-[11px] text-muted">after {t.fee.toLocaleString()} fee</p>}
                </div>
                {t.role === 'buyer' &&
                  (t.reviewed ? (
                    <span className="hidden w-28 text-right text-xs text-muted sm:block">Reviewed</span>
                  ) : (
                    <Button size="sm" className="w-28" onClick={() => setReview(t)}>
                      <Star className="h-3.5 w-3.5" /> Review
                    </Button>
                  ))}
              </div>
            ))}
          </Card>
        ) : (
          <EmptyState icon={<Receipt className="h-8 w-8" />} title="No purchases or sales yet" body="Completed marketplace transactions show up here." />
        )
      ) : tab === 'favorites' ? (
        d.favorites.length ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {d.favorites.map((l) => (
              <ListingTile key={l.id} listing={l} />
            ))}
          </div>
        ) : (
          <EmptyState icon={<Heart className="h-8 w-8" />} title="No favorite listings" body="Tap the heart on a listing to keep an eye on it." />
        )
      ) : wish.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {wish.map((w) => (
            <Card key={w.itemId} className="rarity-frame relative flex flex-col p-3" data-rarity={w.rarity}>
              <button onClick={() => unwish(w.itemId)} className="absolute right-2 top-2 rounded-md p-1 text-muted hover:bg-card-2 hover:text-danger" aria-label={`Remove ${w.name} from wishlist`}>
                <Trash2 className="h-4 w-4" />
              </button>
              <div className="relative mx-auto my-2 grid aspect-square w-[72%] place-items-center">
                <div className="rarity-glow absolute inset-0" />
                <ItemImage src={w.image} alt={w.name} rarity={w.rarity} className="relative h-full w-full" />
              </div>
              <p className="line-clamp-1 text-sm font-medium">{w.name}</p>
              <RarityBadge rarity={w.rarity} size="xs" className="mt-1 self-start" />
              <p className="mt-2 text-xs text-muted">Wanted by {w.wantedBy.toLocaleString()}</p>
              <Link href={`/market/search?q=${encodeURIComponent(w.name)}`} className="mt-2">
                <Button size="sm" className="w-full" variant={w.listings ? 'primary' : 'secondary'}>
                  {w.listings ? `${w.listings} listed` : 'None listed'}
                </Button>
              </Link>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Bookmark className="h-8 w-8" />}
          title="Your wishlist is empty"
          body="Add collectibles from a pack's odds list or a listing. We'll notify you when one is listed."
          action={
            <Link href="/packs">
              <Button>Browse packs</Button>
            </Link>
          }
        />
      )}

      <ReviewDialog
        txn={review}
        onClose={() => setReview(null)}
        onDone={() => {
          setReview(null);
          load();
        }}
      />
    </div>
  );
}
