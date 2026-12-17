'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Bookmark, ChevronLeft, Eye, Gavel, Heart, History, Pause, Play, ShieldCheck, Star, Tag, Trash2, X } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/Toasts';
import { ItemImage } from '@/components/items';
import { ListingTile } from '@/components/market/ListingTile';
import { P2PNotice } from '@/components/market/P2PNotice';
import { Change, FeeBreakdown, OfferDialog, SerialTag, useFees } from '@/components/market/MarketBits';
import { MyOfferCard, OffersReceived, type ReceivedOffer } from '@/components/market/OffersPanel';
import { ReportButton } from '@/components/social/Report';
import { Avatar, Button, Coins, EmptyState, Input, Modal, RarityBadge, Skeleton, Textarea, timeAgo } from '@/components/ui';
import { api, ApiError, errMsg, newRequestId } from '@/lib/client/api';
import { sfx } from '@/lib/client/sound';
import { formatOdds } from '@/lib/catalog';
import { computeFees, type FeeConfig } from '@/lib/fees';
import { EDITION_LABEL, formatSerial, type Edition } from '@/lib/editions';
import { routeSearch } from '@/lib/client/route';
import { RARITY_META } from '@/lib/rarity';
import type { ListingCard, MiniProfile, OfferView, PriceRow } from '@/lib/types';

interface Detail {
  listing: ListingCard & { description?: string; wanted: string[]; buyer: { username: string } | null; transactionId: string | null };
  seller: (MiniProfile & { joined: number | null; sales: number; trades: number; rating: number | null; reviews: number; reputation: number; badge: string }) | null;
  wantedBy: number;
  favorited: boolean;
  wishlisted: boolean;
  isOwner: boolean;
  similar: ListingCard[];
  feePct: number;
  fees: FeeConfig;
  copy: { serial: number | null; edition: Edition; maxSupply: number | null; history: { via: string; at: number; price: number | null }[] } | null;
  market: PriceRow | null;
  offers: { summary: { open: number; highest: number | null }; mine: OfferView | null; received: ReceivedOffer[] | null };
}

const VIA_LABEL: Record<string, string> = { pack: 'Pulled from a pack', market: 'Bought on the marketplace', offer: 'Sold through an offer', trade: 'Traded', admin: 'Granted by staff' };

export default function ListingPage() {
  const { id } = useParams<{ id: string }>();
  const { status, me, coins, setCoins } = useAuth();
  const toast = useToast();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buy, setBuy] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const [price, setPrice] = useState('');
  const [desc, setDesc] = useState('');
  const [review, setReview] = useState<{ rating: number; text: string } | null>(null);
  const [offerOpen, setOfferOpen] = useState(false);
  const liveFees = useFees();
  const actionDone = useRef(false);
  const reqId = useRef<string | null>(null);
  const ready = status === 'ready';
  const p2p = !!me?.flags.p2pTransfers;

  const load = useCallback(() => {
    api<Detail>(`/api/market/listings/${id}`, { auth: ready })
      .then((x) => {
        setD(x);
        setPrice(String(x.listing.price));
        setDesc(x.listing.description ?? '');
      })
      .catch((e) => setError(errMsg(e)));
  }, [id, ready]);
  useEffect(() => {
    if (status !== 'loading') load();
  }, [load, status]);
  // Buy Now / Make Offer shortcuts from listing cards (#/market/listing/x?action=buy).
  useEffect(() => {
    if (!d || actionDone.current) return;
    const action = new URLSearchParams(routeSearch()).get('action');
    const tab = new URLSearchParams(routeSearch()).get('tab');
    actionDone.current = true;
    if (tab === 'offers') setTimeout(() => document.getElementById('offers')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
    if (!action || d.isOwner || d.listing.status !== 'active') return;
    if (!ready) return toast.info('Sign in to buy or make offers');
    if (action === 'buy') setBuy(true);
    if (action === 'offer' && !d.offers.mine) setOfferOpen(true);
  }, [d, ready, toast]);

  async function purchase() {
    if (!d) return;
    setBusy('buy');
    reqId.current ??= newRequestId();
    try {
      const total = computeFees(d.listing.price, { via: 'buy', category: d.listing.item.category }, d.fees).buyerTotal;
      const r = await api<{ coins: number; transactionId: string }>(`/api/market/listings/${id}/buy`, { method: 'POST', body: { price: d.listing.price, total, requestId: reqId.current } });
      reqId.current = null;
      setCoins(r.coins);
      sfx.coin();
      sfx.success();
      toast.success('Purchased!', `${d.listing.item.name} is now in your inventory.`);
      setBuy(false);
      load();
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'offline') reqId.current = null;
      if (e instanceof ApiError && (e.code === 'price_changed' || e.code === 'fees_changed')) load();
      toast.error('Purchase failed', errMsg(e));
    } finally {
      setBusy(null);
    }
  }
  async function patch(body: Record<string, unknown>, ok: string) {
    setBusy('patch');
    try {
      await api(`/api/market/listings/${id}`, { method: 'PATCH', body });
      toast.success(ok);
      setEdit(false);
      load();
    } catch (e) {
      toast.error('Could not update listing', errMsg(e));
    } finally {
      setBusy(null);
    }
  }
  async function favorite() {
    if (!ready || !d) return toast.info('Sign in to favorite listings');
    const v = !d.favorited;
    setD({ ...d, favorited: v, listing: { ...d.listing, favorites: d.listing.favorites + (v ? 1 : -1) } });
    sfx.favorite();
    await api(`/api/market/listings/${id}/favorite`, { method: 'POST', body: { favorite: v } }).catch(() => load());
  }
  async function wishlist() {
    if (!ready || !d) return toast.info('Sign in to use your wishlist');
    const v = !d.wishlisted;
    setD({ ...d, wishlisted: v });
    await api('/api/wishlist', { method: 'POST', body: { itemId: d.listing.item.itemId, wanted: v } })
      .then(() => toast.success(v ? 'Added to wishlist' : 'Removed from wishlist', v ? 'We’ll notify you when new listings appear.' : undefined))
      .catch(() => load());
  }
  async function submitReview() {
    if (!review || !d?.listing.transactionId) return;
    setBusy('review');
    try {
      await api('/api/market/reviews', { method: 'POST', body: { transactionId: d.listing.transactionId, rating: review.rating, text: review.text } });
      toast.success('Thanks for your review');
      setReview(null);
    } catch (e) {
      toast.error('Could not submit review', errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  if (error)
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState icon={<Tag className="h-6 w-6" />} title="Listing not found" body={error} action={<Link href="/market"><Button>Back to marketplace</Button></Link>} />
      </div>
    );
  if (!d)
    return (
      <div className="mx-auto grid max-w-[1200px] gap-6 px-4 py-8 md:grid-cols-2 md:px-6">
        <Skeleton className="aspect-square" />
        <Skeleton className="h-96" />
      </div>
    );

  const l = d.listing;
  const m = RARITY_META[l.item.rarity];
  const fees = d.fees ?? liveFees;
  const quote = computeFees(l.price, { via: 'buy', category: l.item.category }, fees ?? undefined);
  const canBuy = ready && !d.isOwner && l.status === 'active' && p2p;
  const myOffer = d.offers?.mine ?? null;
  const myOpenOffer = myOffer && (myOffer.status === 'pending' || myOffer.status === 'countered') ? myOffer : null;
  const serial = formatSerial(d.copy?.serial ?? l.item.serial, d.copy?.maxSupply ?? l.item.maxSupply);
  const edition = d.copy?.edition ?? l.item.edition ?? 'standard';
  const iBought = l.status === 'sold' && l.buyer?.username === me?.profile?.username;

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 md:px-6">
      <Link href="/market" className="inline-flex items-center gap-1 text-sm text-muted hover:text-white">
        <ChevronLeft className="h-4 w-4" /> Marketplace
      </Link>
      <div className="mt-4 grid gap-6 md:grid-cols-[1fr_1fr]">
        <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="rarity-frame relative grid aspect-square place-items-center overflow-hidden rounded-3xl border bg-card" data-rarity={l.item.rarity} style={{ borderColor: `${m.color}66` }}>
          <div className="rarity-glow absolute inset-0" />
          <ItemImage src={l.item.image} alt={l.item.name} rarity={l.item.rarity} className="relative h-[70%] w-[70%]" />
          {l.status !== 'active' && <span className="absolute left-4 top-4 rounded-lg bg-black/70 px-3 py-1 text-sm font-bold uppercase">{l.status}</span>}
        </motion.div>
        <div>
          <RarityBadge rarity={l.item.rarity} />
          <h1 className="mt-2 text-3xl font-black tracking-tight">{l.item.name}</h1>
          {(serial || edition !== 'standard') && (
            <p className="mt-1 text-sm font-semibold text-soft">
              {serial && <span className="tabular-nums">Edition {serial}</span>}
              {serial && edition !== 'standard' && ' · '}
              {edition !== 'standard' && <span className="text-warn">{EDITION_LABEL[edition]}</span>}
            </p>
          )}
          <p className="mt-1 text-sm text-muted">
            From{' '}
            <Link href={`/packs/${l.item.packId}`} className="text-soft hover:underline">
              {l.item.packName}
            </Link>{' '}
            · {formatOdds(l.item.units)} pull chance ·{' '}
            <Link href={`/item/${l.item.itemId}`} className="text-soft hover:underline">
              market history
            </Link>
          </p>
          <div className="mt-5 rounded-2xl border border-line/70 bg-card/50 p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-wider text-muted">{l.status === 'sold' ? 'Sold for' : 'Asking price'}</p>
                <Coins value={l.status === 'sold' ? l.soldPrice ?? l.price : l.price} className="mt-1 text-3xl font-black" iconClass="!h-7 !w-7" />
              </div>
              {d.offers?.summary.open ? (
                <p className="text-right text-xs text-muted">
                  <Gavel className="mr-1 inline h-3.5 w-3.5 text-sky" />
                  {d.offers.summary.open} open offer{d.offers.summary.open === 1 ? '' : 's'}
                  {d.offers.summary.highest !== null && (
                    <>
                      <br />
                      highest <Coins value={d.offers.summary.highest} className="text-xs" iconClass="!h-3 !w-3" />
                    </>
                  )}
                </p>
              ) : null}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              {[
                ['Market estimate', d.market?.estimate != null ? <Coins key="e" value={d.market.estimate} className="text-sm" /> : <span key="e" className="text-muted">Insufficient data</span>],
                ['Lowest listing', <Coins key="f" value={d.market?.floor ?? null} className="text-sm" />],
                ['Last sale', <Coins key="l" value={d.market?.lastSale ?? null} className="text-sm" />],
                ['7-day change', <Change key="c" pct={d.market?.change7d} className="text-sm" />],
              ].map(([k, v]) => (
                <div key={k as string} className="rounded-lg bg-ink/50 px-2.5 py-2">
                  <dt className="text-[10px] uppercase tracking-wider text-muted">{k}</dt>
                  <dd className="mt-0.5">{v}</dd>
                </div>
              ))}
            </dl>
            {d.isOwner ? (
              <div className="mt-4 flex flex-wrap gap-2">
                {l.status === 'active' || l.status === 'paused' ? (
                  <>
                    <Button variant="secondary" onClick={() => setEdit(true)}>
                      Edit
                    </Button>
                    <Button variant="secondary" loading={busy === 'patch'} onClick={() => patch({ status: l.status === 'active' ? 'paused' : 'active' }, l.status === 'active' ? 'Listing paused' : 'Listing resumed')}>
                      {l.status === 'active' ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />} {l.status === 'active' ? 'Pause' : 'Resume'}
                    </Button>
                    <Button variant="danger" onClick={() => confirm('Cancel this listing? The collectible returns to your inventory.') && patch({ status: 'cancelled' }, 'Listing cancelled')}>
                      <Trash2 className="h-4 w-4" /> Cancel listing
                    </Button>
                  </>
                ) : (
                  <p className="text-sm text-muted">This listing is {l.status}.</p>
                )}
              </div>
            ) : l.status === 'active' ? (
              <div className="mt-4 space-y-3">
                {ready ? (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <Button variant="primary" size="lg" className="w-full" disabled={!canBuy} onClick={() => setBuy(true)}>
                        {p2p ? 'Buy now' : 'Buying is off'}
                      </Button>
                      <Button variant="secondary" size="lg" className="w-full" disabled={!canBuy || !!myOpenOffer} onClick={() => setOfferOpen(true)}>
                        <Gavel className="h-4 w-4" /> Make offer
                      </Button>
                    </div>
                    {myOffer && fees && <MyOfferCard offer={myOffer} fees={fees} onRaise={() => setOfferOpen(true)} onChanged={load} />}
                  </>
                ) : (
                  <Link href={`/auth?next=/market/listing/${id}`}>
                    <Button variant="primary" size="lg" className="w-full">
                      Sign in to buy or make an offer
                    </Button>
                  </Link>
                )}
                {!p2p && <P2PNotice enabled={false} />}
              </div>
            ) : iBought && d.listing.transactionId ? (
              <Button variant="secondary" className="mt-4" onClick={() => setReview({ rating: 5, text: '' })}>
                <Star className="h-4 w-4" /> Review seller
              </Button>
            ) : null}
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
              <button onClick={favorite} className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 hover:border-line-2" aria-pressed={d.favorited}>
                <Heart className={d.favorited ? 'h-4 w-4 fill-[#ff6b81] text-[#ff6b81]' : 'h-4 w-4'} /> {l.favorites}
              </button>
              <button onClick={wishlist} className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 hover:border-line-2" aria-pressed={d.wishlisted}>
                <Bookmark className={d.wishlisted ? 'h-4 w-4 fill-lime text-lime' : 'h-4 w-4'} /> {d.wishlisted ? 'On wishlist' : 'Wishlist item'}
              </button>
              <span className="flex items-center gap-1 text-muted">
                <Eye className="h-4 w-4" /> {l.views} views
              </span>
              <span className="text-muted">· {d.wantedBy} collectors want this</span>
            </div>
          </div>
          {l.description && <p className="mt-4 whitespace-pre-line rounded-2xl border border-line/70 bg-card/30 p-4 text-sm text-soft">{l.description}</p>}
          {l.tags.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {l.tags.map((t) => (
                <span key={t} className="rounded-md bg-white/5 px-2 py-0.5 text-xs text-muted">
                  #{t}
                </span>
              ))}
            </div>
          )}
          {d.seller && (
            <Link href={`/u/${d.seller.username}`} className="mt-4 flex items-center gap-3 rounded-2xl border border-line/70 bg-card/40 p-4 hover:border-line-2">
              <Avatar src={d.seller.avatar} name={d.seller.username} size={44} online={d.seller.online} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{d.seller.username}</p>
                <p className="text-xs text-muted">
                  {d.seller.badge} · {d.seller.sales} sales · {d.seller.trades} trades
                  {d.seller.rating !== null && ` · ★ ${d.seller.rating.toFixed(1)} (${d.seller.reviews})`}
                </p>
              </div>
              <ShieldCheck className="h-5 w-5 text-sky" />
            </Link>
          )}
          <div className="mt-3 flex justify-between text-xs text-muted">
            <span>Listed {timeAgo(l.createdAt)}</span>
            {!d.isOwner && ready && <ReportButton targetType="listing" targetId={l.id} label="Report listing" />}
          </div>
        </div>
      </div>

      {d.isOwner && d.offers?.received && fees && (
        <section id="offers" className="mt-10 scroll-mt-20">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Gavel className="h-5 w-5 text-sky" /> Offers received
            <span className="text-sm font-normal text-muted">({d.offers.received.length})</span>
          </h2>
          <p className="mt-1 text-xs text-muted">Best offer first. Accepting sells immediately at that price ({fees.offerPct}% offer fee). Offers you leave unanswered expire after 48 hours.</p>
          <div className="mt-4">
            <OffersReceived offers={d.offers.received} ask={l.price} fees={fees} canAct={p2p && l.status === 'active'} onChanged={load} />
          </div>
        </section>
      )}

      {d.copy && d.copy.history.length > 0 && (
        <section className="mt-10">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <History className="h-5 w-5 text-muted" /> This copy’s history
          </h2>
          <ol className="mt-4 space-y-0 border-l border-line pl-4">
            {d.copy.history.map((h, i) => (
              <li key={i} className="relative pb-3 text-sm">
                <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-ink" style={{ background: i === 0 ? '#b7f532' : '#3a4a59' }} />
                <span className="text-soft">{VIA_LABEL[h.via] ?? h.via}</span>
                {h.price != null && (
                  <>
                    {' '}for <Coins value={h.price} className="text-sm" />
                  </>
                )}
                <span className="ml-2 text-xs text-muted">{h.at ? new Date(h.at).toLocaleDateString() : 'before histories were recorded'}</span>
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted">Owners stay anonymous here. Serial numbers never change when a copy changes hands.</p>
        </section>
      )}

      {d.similar.length > 0 && (
        <section className="mt-12">
          <h2 className="text-lg font-bold">Similar listings</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {d.similar.map((s) => (
              <ListingTile key={s.id} listing={s} />
            ))}
          </div>
        </section>
      )}

      <Modal open={buy} onClose={() => setBuy(false)} title="Confirm purchase">
        <div className="flex items-center gap-3 rounded-xl bg-ink/60 p-3">
          <ItemImage src={l.item.image} alt="" rarity={l.item.rarity} className="h-14 w-14" />
          <div>
            <p className="font-semibold">{l.item.name}</p>
            <p className="text-xs text-muted">from {l.seller.username}</p>
          </div>
        </div>
        {fees && <FeeBreakdown className="mt-4" price={l.price} via="buy" category={l.item.category} fees={fees} role="buyer" />}
        <div className="mt-2 flex justify-between text-sm">
          <span className="text-muted">Your balance after</span>
          <Coins value={(coins ?? 0) - quote.buyerTotal} />
        </div>
        <p className="mt-3 text-xs text-muted">Purchases are final. The collectible moves to your inventory the moment you confirm, and it can never be sold to two people.</p>
        <div className="mt-5 flex gap-2">
          <Button variant="ghost" className="flex-1" onClick={() => setBuy(false)}>
            Cancel
          </Button>
          <Button variant="primary" className="flex-1" loading={busy === 'buy'} disabled={(coins ?? 0) < quote.buyerTotal} onClick={purchase}>
            {(coins ?? 0) < quote.buyerTotal ? 'Not enough coins' : `Pay ${quote.buyerTotal.toLocaleString()}`}
          </Button>
        </div>
      </Modal>

      {fees && (
        <OfferDialog
          open={offerOpen}
          onClose={() => setOfferOpen(false)}
          listing={l}
          fees={fees}
          balance={coins ?? 0}
          existing={myOpenOffer}
          estimate={d.market?.estimate ?? null}
          onDone={(msg) => {
            toast.success(msg, 'The seller has been notified.');
            load();
          }}
        />
      )}

      <Modal open={edit} onClose={() => setEdit(false)} title="Edit listing">
        <label className="text-xs text-muted">Price (Slid Coins)</label>
        <Input className="mt-1" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} inputMode="numeric" />
        <label className="mt-3 block text-xs text-muted">Description</label>
        <Textarea className="mt-1" rows={3} value={desc} onChange={(e) => setDesc(e.target.value.slice(0, 500))} />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setEdit(false)}>
            <X className="h-4 w-4" /> Close
          </Button>
          <Button variant="primary" loading={busy === 'patch'} onClick={() => patch({ price: Number(price), description: desc }, 'Listing updated')}>
            Save
          </Button>
        </div>
      </Modal>

      <Modal open={!!review} onClose={() => setReview(null)} title="Review seller">
        {review && (
          <>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} onClick={() => setReview({ ...review, rating: n })} aria-label={`${n} stars`}>
                  <Star className={n <= review.rating ? 'h-7 w-7 fill-warn text-warn' : 'h-7 w-7 text-line-2'} />
                </button>
              ))}
            </div>
            <Textarea className="mt-3" rows={3} value={review.text} onChange={(e) => setReview({ ...review, text: e.target.value.slice(0, 300) })} placeholder="How did it go? (optional)" />
            <Button variant="primary" className="mt-4 w-full" loading={busy === 'review'} onClick={submitReview}>
              Submit review
            </Button>
          </>
        )}
      </Modal>
    </div>
  );
}
