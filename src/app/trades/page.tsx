'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeftRight, ArrowRight, Clock, Inbox, Plus, Send } from 'lucide-react';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/providers/AuthProvider';
import { ItemImage } from '@/components/items';
import { P2PNotice } from '@/components/market/P2PNotice';
import { TradeStatusBadge, sidesFor, type TradeSide, type TradeView } from '@/components/trades/TradeParts';
import { Avatar, Button, Card, Coins, EmptyState, ErrorBox, PageHeader, Skeleton, Tabs, formatDuration, timeAgo } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';

interface TradesData {
  incoming: TradeView[];
  outgoing: TradeView[];
  history: TradeView[];
  p2pTransfers: boolean;
}
type Tab = 'incoming' | 'outgoing' | 'history';

export default function TradesPage() {
  return (
    <RequireAuth>
      <Trades />
    </RequireAuth>
  );
}

function Trades() {
  const { me } = useAuth();
  const [d, setD] = useState<TradesData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('incoming');
  const load = useCallback(() => {
    setError(null);
    api<TradesData>('/api/trades').then(setD).catch((e) => setError(errMsg(e)));
  }, []);
  useEffect(load, [load]);

  const list = d?.[tab] ?? [];
  const uid = me?.user?.uid ?? '';
  return (
    <div className="mx-auto max-w-[1100px] space-y-5 px-4 py-6 md:px-6">
      <PageHeader
        title="Trades"
        sub="Offers expire after 72 hours. Any change to an offer resets both confirmations."
        icon={<ArrowLeftRight className="h-6 w-6" />}
        actions={
          <Link href="/trades/new">
            <Button variant="primary">
              <Plus className="h-4 w-4" /> New trade
            </Button>
          </Link>
        }
      />
      <P2PNotice enabled={d ? d.p2pTransfers : !!me?.flags.p2pTransfers} />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'incoming', label: 'Incoming', count: d?.incoming.length, icon: <Inbox className="h-4 w-4" /> },
          { value: 'outgoing', label: 'Outgoing', count: d?.outgoing.length, icon: <Send className="h-4 w-4" /> },
          { value: 'history', label: 'History', icon: <Clock className="h-4 w-4" /> },
        ]}
      />
      {error ? (
        <ErrorBox message={error} onRetry={load} />
      ) : !d ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : !list.length ? (
        <EmptyState
          icon={<ArrowLeftRight className="h-8 w-8" />}
          title={tab === 'history' ? 'No past trades' : tab === 'incoming' ? 'No incoming offers' : 'No offers sent'}
          body={tab === 'outgoing' ? 'Start a trade with a friend from their profile or the button above.' : undefined}
        />
      ) : (
        <div className="space-y-3">
          {list.map((t) => {
            const { give, get, other } = sidesFor(t, uid);
            const myConfirmed = t.confirmations[uid] === t.revision;
            return (
              <Link key={t.id} href={`/trades/${t.id}`} className="block">
                <Card className="flex flex-col gap-3 p-4 transition-colors hover:border-line-2 sm:flex-row sm:items-center">
                  <div className="flex min-w-[180px] items-center gap-3">
                    <Avatar src={other.avatar} name={other.username} size={40} />
                    <div>
                      <p className="font-semibold">{other.username}</p>
                      <div className="mt-0.5 flex items-center gap-2">
                        <TradeStatusBadge status={t.status} />
                        <span className="text-[11px] text-muted">v{t.revision}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-1 items-center gap-3">
                    <Strip side={give} />
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted" />
                    <Strip side={get} />
                  </div>
                  <div className="text-right text-xs text-muted sm:min-w-[130px]">
                    {t.status === 'pending' ? (
                      <>
                        <p className={myConfirmed ? 'text-muted' : 'font-semibold text-lime'}>{myConfirmed ? 'Waiting for them' : 'Your turn'}</p>
                        <p>Expires in {formatDuration(t.expiresAt - Date.now())}</p>
                      </>
                    ) : (
                      <p>{timeAgo(t.completedAt ?? t.updatedAt)}</p>
                    )}
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Strip({ side }: { side: TradeSide }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5">
      {side.items.slice(0, 4).map((i) => (
        <div key={i.inventoryId} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-line bg-card-2" title={i.name}>
          <ItemImage src={i.image} alt={i.name} rarity={i.rarity} className="h-9 w-9" />
        </div>
      ))}
      {side.items.length > 4 && <span className="text-xs text-muted">+{side.items.length - 4}</span>}
      {side.coins > 0 && <Coins value={side.coins} className="ml-1 text-xs" />}
      {!side.items.length && !side.coins && <span className="text-xs text-muted">Nothing</span>}
    </div>
  );
}
