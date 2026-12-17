'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Activity, Ban, Calendar, Check, Copy, Gem, Layers, Lock, MessageCircle, MoreHorizontal, Package, Settings, Share2, ShoppingBag, Sparkles, Star, Trophy, UserMinus, UserPlus, Users } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/Toasts';
import { CollectibleCard } from '@/components/items';
import { InspectOverlay } from '@/components/Inspect';
import { ReportDialog } from '@/components/social/Report';
import { ListingTile } from '@/components/market/ListingTile';
import { FeedList } from '@/components/social/Feed';
import { Avatar, Button, Coins, EmptyState, Progress, Skeleton, Tabs, cn, timeAgo } from '@/components/ui';
import { RARITY_META, type Rarity } from '@/lib/rarity';
import { api, errMsg } from '@/lib/client/api';
import { sfx } from '@/lib/client/sound';
import { BANNERS, levelProgress } from '@/lib/levels';
import { BADGES, reputationBadge, reputationPoints } from '@/lib/progression';
import type { InvItem, ListingCard, Profile } from '@/lib/types';

interface PageData {
  profile: Profile & { stats: Profile['stats'] | null };
  restricted: boolean;
  relationship: 'self' | 'friends' | 'outgoing' | 'incoming' | 'none';
  following: boolean;
  blockedByMe: boolean;
  canViewInventory: boolean;
  canViewWishlist: boolean;
  showcase: InvItem[];
  listings: ListingCard[];
  top?: InvItem[];
  activity?: { id: string; type: string; text: string; image: string | null; rarity: string | null; link: string | null; at: number }[];
  reviews: { id: string; rating: number; text: string; buyer: string; at: number }[];
}

export default function ProfilePage() {
  const { username } = useParams<{ username: string }>();
  const { status, user } = useAuth();
  const toast = useToast();
  const [d, setD] = useState<PageData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'overview' | 'collection' | 'posts' | 'market'>('overview');
  const [inv, setInv] = useState<InvItem[] | null>(null);
  const [inspect, setInspect] = useState<InvItem | null>(null);
  const [menu, setMenu] = useState(false);
  const [report, setReport] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api<PageData>(`/api/users/${encodeURIComponent(username)}`, { auth: status === 'ready' })
      .then(setD)
      .catch((e) => setError(errMsg(e)));
  }, [username, status]);
  useEffect(() => {
    if (status !== 'loading') load();
  }, [load, status]);
  useEffect(() => {
    if (tab !== 'collection' || inv || !d?.canViewInventory) return;
    api<{ items: InvItem[] }>(`/api/users/${encodeURIComponent(username)}/inventory`, { auth: status === 'ready' })
      .then((r) => setInv(r.items))
      .catch(() => setInv([]));
  }, [tab, inv, d, username, status]);

  async function friendAction(action: string) {
    if (!d) return;
    setBusy(action);
    try {
      await api('/api/friends', { method: 'POST', body: { action, target: action === 'request' ? d.profile.username : d.profile.uid } });
      sfx.friend();
      toast.success(
        { request: 'Friend request sent', accept: 'You are now friends', remove: 'Friend removed', cancel: 'Request cancelled', block: 'Player blocked', unblock: 'Player unblocked', decline: 'Request declined' }[action] ?? 'Done',
      );
      load();
    } catch (e) {
      toast.error('Something went wrong', errMsg(e));
    } finally {
      setBusy(null);
      setMenu(false);
    }
  }
  async function follow(v: boolean) {
    if (!d) return;
    setBusy('follow');
    try {
      await api(`/api/users/${d.profile.username}/follow`, { method: 'POST', body: { follow: v } });
      setD({ ...d, following: v, profile: { ...d.profile, followers: d.profile.followers + (v ? 1 : -1) } });
    } catch (e) {
      toast.error('Could not update', errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: `${d?.profile.username} on slid`, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success('Profile link copied');
      }
    } catch {
      /* share sheet dismissed */
    }
  }

  if (error)
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState icon={<Users className="h-6 w-6" />} title="Player not found" body={error} action={<Link href="/community"><Button>Back to community</Button></Link>} />
      </div>
    );
  if (!d)
    return (
      <div className="mx-auto max-w-[1400px] space-y-4 px-4 py-8 md:px-6">
        <Skeleton className="h-52" />
        <Skeleton className="h-64" />
      </div>
    );

  const p = d.profile;
  const lv = levelProgress(p.xp);
  const rep = p.stats ? reputationPoints({ ...p.stats, reviewSum: p.reputation.reviewSum, reviewCount: p.reputation.reviewCount }) : 0;
  const repBadge = reputationBadge(rep);
  const self = d.relationship === 'self';
  const signedIn = status === 'ready';
  const stars = p.reputation.reviewCount ? p.reputation.reviewSum / p.reputation.reviewCount : null;

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 md:px-6">
      {/* Banner + identity */}
      <section className="overflow-hidden rounded-3xl border border-line/70 bg-ink-2/60">
        <div className="relative h-32 md:h-48" style={{ background: BANNERS[p.banner]?.css ?? BANNERS['banner-default'].css }}>
          <div className="absolute inset-0 bg-gradient-to-t from-ink-2/80 via-transparent to-transparent" />
          <button onClick={share} className="absolute right-3 top-3 flex items-center gap-1.5 rounded-lg bg-black/40 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur transition-colors hover:bg-black/60" aria-label="Share profile">
            <Share2 className="h-3.5 w-3.5" /> Share
          </button>
        </div>
        <div className="relative px-5 pb-5 md:px-8">
          <div className="-mt-12 flex flex-col gap-4 md:-mt-14 md:flex-row md:items-end">
            <Avatar src={p.avatar} name={p.username} size={104} frame={p.frame} online={p.online} className="ring-4 ring-ink-2" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-black tracking-tight md:text-3xl" style={{ color: p.nameColor }}>
                  {p.username}
                </h1>
                <span className="rounded-md bg-lime/15 px-2 py-0.5 text-xs font-bold text-lime">Lv {lv.level}</span>
                {p.title && <span className="rounded-md bg-warn/15 px-2 py-0.5 text-xs font-semibold text-warn">{p.title}</span>}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(p.slidId);
                    toast.info('SLID ID copied');
                  }}
                  className="flex items-center gap-1 hover:text-white"
                  title="Copy SLID ID"
                >
                  {p.slidId} <Copy className="h-3 w-3" />
                </button>
                <span>{p.online ? <span className="text-lime">Online</span> : p.lastSeen ? `Seen ${timeAgo(p.lastSeen)}` : 'Offline'}</span>
                {p.createdAt && (
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" /> Joined {new Date(p.createdAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}
                  </span>
                )}
                <span>
                  <b className="text-white">{p.followers}</b> followers · <b className="text-white">{p.following}</b> following
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {self ? (
                <Link href="/settings">
                  <Button variant="secondary">
                    <Settings className="h-4 w-4" /> Edit profile
                  </Button>
                </Link>
              ) : signedIn ? (
                <>
                  {d.relationship === 'friends' ? (
                    <Link href={`/messages?to=${p.username}`}>
                      <Button variant="primary">
                        <MessageCircle className="h-4 w-4" /> Message
                      </Button>
                    </Link>
                  ) : d.relationship === 'incoming' ? (
                    <>
                      <Button variant="primary" loading={busy === 'accept'} onClick={() => friendAction('accept')}>
                        <Check className="h-4 w-4" /> Accept request
                      </Button>
                      <Button variant="ghost" onClick={() => friendAction('decline')}>
                        Decline
                      </Button>
                    </>
                  ) : d.relationship === 'outgoing' ? (
                    <Button variant="secondary" loading={busy === 'cancel'} onClick={() => friendAction('cancel')}>
                      Request sent · Cancel
                    </Button>
                  ) : (
                    !d.blockedByMe && (
                      <Button variant="primary" loading={busy === 'request'} onClick={() => friendAction('request')}>
                        <UserPlus className="h-4 w-4" /> Add friend
                      </Button>
                    )
                  )}
                  {!d.blockedByMe && (
                    <Button variant="secondary" loading={busy === 'follow'} onClick={() => follow(!d.following)}>
                      {d.following ? 'Following' : 'Follow'}
                    </Button>
                  )}
                  <div className="relative">
                    <Button variant="ghost" onClick={() => setMenu((m) => !m)} aria-label="More actions">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                    {menu && (
                      <div className="absolute right-0 top-full z-20 mt-2 w-48 rounded-xl border border-line bg-ink-2 p-1.5 shadow-xl">
                        {d.relationship === 'friends' && (
                          <MenuItem icon={<UserMinus className="h-4 w-4" />} label="Remove friend" onClick={() => friendAction('remove')} />
                        )}
                        <MenuItem icon={<Ban className="h-4 w-4" />} label={d.blockedByMe ? 'Unblock' : 'Block'} onClick={() => friendAction(d.blockedByMe ? 'unblock' : 'block')} danger={!d.blockedByMe} />
                        <MenuItem
                          icon={<Lock className="h-4 w-4" />}
                          label="Report player"
                          onClick={() => {
                            setMenu(false);
                            setReport(true);
                          }}
                          danger
                        />
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <Link href={`/auth?next=/u/${p.username}`}>
                  <Button variant="primary">Sign in to add friend</Button>
                </Link>
              )}
            </div>
          </div>
          {p.bio && <p className="mt-4 max-w-2xl whitespace-pre-line text-sm text-soft">{p.bio}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="rounded-lg border border-line bg-card/60 px-2.5 py-1 text-xs font-semibold text-sky">{repBadge.label}</span>
            {p.badges.map((b) => (
              <span key={b} className="rounded-lg border px-2.5 py-1 text-xs font-semibold" style={{ borderColor: `${BADGES[b]?.color ?? '#8b98a5'}55`, color: BADGES[b]?.color ?? '#8b98a5' }}>
                {BADGES[b]?.label ?? b}
              </span>
            ))}
          </div>
        </div>
      </section>

      {d.restricted ? (
        <div className="mt-6">
          <EmptyState icon={<Lock className="h-6 w-6" />} title="This profile is private" body={p.privacy.profile === 'friends' ? 'Only friends can see this collector’s profile.' : 'This collector keeps their profile private.'} />
        </div>
      ) : (
        <>
          <Tabs
            className="mt-6"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'overview', label: 'Overview' },
              { value: 'collection', label: 'Collection' },
              { value: 'posts', label: 'Posts' },
              { value: 'market', label: 'Market', count: d.listings.length || undefined },
            ]}
          />

          {tab === 'overview' && p.stats && (
            <div className="mt-5 space-y-6">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <Stat icon={<Gem className="h-4 w-4" />} label="Collection score" value={p.stats.collectionScore} accent />
                <Stat icon={<Layers className="h-4 w-4" />} label="Collectibles" value={p.stats.itemsCollected} />
                <Stat icon={<Package className="h-4 w-4" />} label="Packs opened" value={p.stats.packsOpened} />
                <Stat icon={<Sparkles className="h-4 w-4" />} label="Rare+ finds" value={p.stats.rareFinds} />
                <Stat icon={<ShoppingBag className="h-4 w-4" />} label="Market deals" value={(p.stats.marketSales ?? 0) + (p.stats.marketPurchases ?? 0)} />
                <Stat icon={<Trophy className="h-4 w-4" />} label="Achievements" value={p.stats.achievements} />
              </div>
              <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
                <div className="rounded-2xl border border-line/70 bg-card/40 p-5">
                  <h2 className="flex items-center gap-2 font-bold">
                    <Star className="h-4 w-4 text-warn" /> Showcase
                  </h2>
                  {d.showcase.length ? (
                    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                      {d.showcase.map((i) => (
                        <CollectibleCard key={i.id} item={i} onClick={() => setInspect(i)} />
                      ))}
                    </div>
                  ) : d.top?.length ? (
                    <>
                      <p className="mt-1 text-xs text-muted">{self ? 'Your rarest pulls are shown until you pin a showcase (Inventory → Inspect → Showcase).' : 'Their rarest collectibles.'}</p>
                      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                        {d.top.slice(0, 5).map((i) => (
                          <CollectibleCard key={i.id} item={i} onClick={() => setInspect(i)} />
                        ))}
                      </div>
                    </>
                  ) : (
                    <EmptyState icon={<Star className="h-6 w-6" />} title={self ? 'Your showcase is empty' : 'Nothing showcased yet'} body={self ? 'Open a pack and pin your favourite pulls here.' : undefined} action={self && <Link href="/packs"><Button variant="primary" size="sm">Open a pack</Button></Link>} />
                  )}
                </div>
                <div className="space-y-4">
                  <div className="rounded-2xl border border-line/70 bg-card/40 p-5">
                    <p className="text-sm text-muted">Level {lv.level}</p>
                    <Progress value={lv.current} max={lv.needed} className="mt-2" />
                    <p className="mt-1.5 text-xs text-muted">{p.xp.toLocaleString()} XP total</p>
                  </div>
                  <div className="rounded-2xl border border-line/70 bg-card/40 p-5 text-sm">
                    <p className="font-semibold">Rarest finds</p>
                    <ul className="mt-2 space-y-1 text-muted">
                      <li>Ultra · {p.stats.ultraFinds}</li>
                      <li>Mythic · {p.stats.mythicFinds}</li>
                      <li>Legendary · {p.stats.legendaryFinds}</li>
                      <li>Epic · {p.stats.epicFinds}</li>
                    </ul>
                    <p className="mt-3 font-semibold">Trading</p>
                    <p className="text-muted">
                      {p.stats.marketSales} sales · {p.stats.marketPurchases} purchases · {p.stats.tradesCompleted} trades
                      {stars !== null && ` · ★ ${stars.toFixed(1)} (${p.reputation.reviewCount})`}
                    </p>
                  </div>
                </div>
              </div>
              {d.activity && d.activity.length > 0 && (
                <div className="rounded-2xl border border-line/70 bg-card/40 p-5">
                  <h2 className="flex items-center gap-2 font-bold">
                    <Activity className="h-4 w-4 text-sky" /> Recent activity
                  </h2>
                  <ul className="mt-3 grid gap-2 md:grid-cols-2">
                    {d.activity.map((a) => {
                      const color = a.rarity && a.rarity in RARITY_META ? RARITY_META[a.rarity as Rarity].color : undefined;
                      const body = (
                        <div className="flex items-center gap-3 rounded-xl bg-ink/50 px-3 py-2.5 transition-colors hover:bg-ink">
                          {a.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={a.image} alt="" className="h-10 w-10 shrink-0 rounded-lg object-contain" style={color ? { filter: `drop-shadow(0 0 8px ${color}66)` } : undefined} />
                          ) : (
                            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white/[0.05] text-muted">
                              <Activity className="h-4 w-4" />
                            </span>
                          )}
                          <p className="min-w-0 flex-1 text-sm text-soft">
                            <span className="line-clamp-2">{a.text}</span>
                          </p>
                          <span className="shrink-0 text-xs text-muted">{timeAgo(a.at)}</span>
                        </div>
                      );
                      return <li key={a.id}>{a.link ? <Link href={a.link}>{body}</Link> : body}</li>;
                    })}
                  </ul>
                </div>
              )}
              {d.reviews.length > 0 && (
                <div className="rounded-2xl border border-line/70 bg-card/40 p-5">
                  <h2 className="font-bold">Seller reviews</h2>
                  <div className="mt-3 space-y-3">
                    {d.reviews.map((r) => (
                      <div key={r.id} className="border-b border-line/50 pb-3 text-sm last:border-0">
                        <p>
                          <span className="text-warn">{'★'.repeat(r.rating)}</span>
                          <span className="text-line-2">{'★'.repeat(5 - r.rating)}</span> <span className="text-muted">· {r.buyer} · {timeAgo(r.at)}</span>
                        </p>
                        {r.text && <p className="mt-1 text-soft">{r.text}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'collection' && (
            <div className="mt-5">
              {!d.canViewInventory ? (
                <EmptyState icon={<Lock className="h-6 w-6" />} title="Collection is private" />
              ) : inv === null ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                  {Array.from({ length: 12 }).map((_, i) => (
                    <Skeleton key={i} className="aspect-[4/5]" />
                  ))}
                </div>
              ) : inv.length === 0 ? (
                <EmptyState icon={<Package className="h-6 w-6" />} title="No collectibles yet" />
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                  {inv.slice(0, 300).map((i) => (
                    <CollectibleCard key={i.id} item={i} onClick={() => setInspect(i)} />
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'posts' && (
            <div className="mx-auto mt-5 max-w-2xl">
              <FeedList tab="user" username={p.username} />
            </div>
          )}

          {tab === 'market' && (
            <div className="mt-5">
              {d.listings.length ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {d.listings.map((l) => (
                    <ListingTile key={l.id} listing={l} />
                  ))}
                </div>
              ) : (
                <EmptyState icon={<Coins value={0} />} title="No active listings" />
              )}
            </div>
          )}
        </>
      )}

      <AnimatePresence>{inspect && <InspectOverlay item={inspect} onClose={() => setInspect(null)} readOnly={inspect.id ? user?.uid !== p.uid : true} />}</AnimatePresence>
      <ReportDialog open={report} onClose={() => setReport(false)} targetType="user" targetId={p.uid} />
    </div>
  );
}

function Stat({ icon, label, value, accent }: { icon: React.ReactNode; label: string; value: number; accent?: boolean }) {
  return (
    <div className={cn('rounded-2xl border bg-card/50 p-4', accent ? 'border-lime/30 bg-[radial-gradient(90%_120%_at_0%_0%,rgba(183,245,50,0.08),transparent_60%)]' : 'border-line/70')}>
      <p className="flex items-center gap-1.5 text-xs text-muted">
        {icon} {label}
      </p>
      <p className={cn('mt-1.5 text-xl font-bold tabular-nums', accent && 'text-lime')}>{(value ?? 0).toLocaleString()}</p>
    </div>
  );
}

function MenuItem({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={cn('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-white/5', danger ? 'text-danger' : 'text-soft')}>
      {icon}
      {label}
    </button>
  );
}
