'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, Check, ChevronLeft, CircleDashed, Clock, Pencil, ShieldAlert, X } from 'lucide-react';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/Toasts';
import { P2PNotice } from '@/components/market/P2PNotice';
import { ReportButton } from '@/components/social/Report';
import { CoinField, InventoryPicker, SideView, TradeStatusBadge, sidesFor, type TradeView } from '@/components/trades/TradeParts';
import { Avatar, Button, Card, ErrorBox, Modal, Skeleton, Textarea, formatDuration, timeAgo } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import { sfx } from '@/lib/client/sound';
import type { MiniProfile } from '@/lib/types';

interface Detail {
  trade: TradeView;
  profiles: Record<string, MiniProfile>;
  events: { type: string; by: string; revision: number | null; at: number }[];
}

const EVENT_TEXT: Record<string, string> = {
  created: 'sent the offer',
  modified: 'changed the offer',
  confirmed: 'confirmed',
  completed: 'confirmed — trade completed',
  declined: 'declined',
  cancelled: 'cancelled',
  expired: 'expired',
  disputed: 'opened a dispute',
};

export default function TradePage() {
  return (
    <RequireAuth>
      <Trade />
    </RequireAuth>
  );
}

function Trade() {
  const { id } = useParams<{ id: string }>();
  const { me, refresh } = useAuth();
  const toast = useToast();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [dispute, setDispute] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmClose, setConfirmClose] = useState<'decline' | 'cancel' | null>(null);
  const uid = me?.user?.uid ?? '';
  const p2p = !!me?.flags.p2pTransfers;

  const load = useCallback(() => {
    api<Detail>(`/api/trades/${id}`)
      .then(setD)
      .catch((e) => setError(errMsg(e)));
  }, [id]);
  useEffect(load, [load]);

  async function act(action: string, extra: Record<string, unknown> = {}) {
    setBusy(action);
    try {
      const r = await api<{ status?: string }>(`/api/trades/${id}`, { method: 'POST', body: { action, ...extra } });
      if (r.status === 'completed') {
        sfx.success();
        toast.success('Trade completed', 'The collectibles have been exchanged.');
        refresh();
      } else if (action === 'accept') toast.success('Confirmed', 'Waiting for the other player to confirm this version.');
      setEditing(false);
      setDispute(false);
      setConfirmClose(null);
      load();
    } catch (e) {
      toast.error('Something went wrong', errMsg(e));
      load();
    } finally {
      setBusy(null);
    }
  }

  if (error) return <div className="mx-auto max-w-[1100px] px-4 py-6"><ErrorBox message={error} onRetry={load} /></div>;
  if (!d) return <div className="mx-auto max-w-[1100px] space-y-4 px-4 py-6"><Skeleton className="h-20" /><Skeleton className="h-72" /></div>;

  const t = d.trade;
  const { give, get, other } = sidesFor(t, uid);
  const pending = t.status === 'pending';
  const myConfirmed = t.confirmations[uid] === t.revision;
  const theirConfirmed = t.confirmations[other.uid] === t.revision;
  const otherProfile = d.profiles[other.uid];

  return (
    <div className="mx-auto max-w-[1100px] space-y-5 px-4 py-6 md:px-6">
      <Link href="/trades" className="inline-flex items-center gap-1 text-sm text-muted hover:text-white">
        <ChevronLeft className="h-4 w-4" /> Trades
      </Link>
      <Card className="flex flex-wrap items-center gap-4 p-4">
        <Avatar src={other.avatar} name={other.username} size={48} online={otherProfile?.online} />
        <div className="flex-1">
          <p className="text-sm text-muted">Trade with</p>
          <Link href={`/u/${other.username}`} className="text-lg font-bold hover:underline">
            {other.username}
          </Link>
        </div>
        <div className="text-right">
          <div className="flex items-center justify-end gap-2">
            <TradeStatusBadge status={t.status} />
            <span className="text-xs text-muted">Version {t.revision}</span>
          </div>
          {pending && (
            <p className="mt-1 flex items-center justify-end gap-1 text-xs text-muted">
              <Clock className="h-3.5 w-3.5" /> Expires in {formatDuration(t.expiresAt - Date.now())}
            </p>
          )}
        </div>
        <ReportButton targetType="trade" targetId={t.id} label="Report" />
      </Card>

      <P2PNotice enabled={p2p} />

      {t.message && (
        <Card className="p-4 text-sm">
          <span className="text-muted">{t.from.username}: </span>
          {t.message}
        </Card>
      )}

      {editing ? (
        <CounterEditor trade={t} uid={uid} otherName={other.username} busy={busy === 'counter'} onCancel={() => setEditing(false)} onSubmit={(g, r) => act('counter', { revision: t.revision, give: g, get: r })} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <SideView title="You give" side={give} tone="give" />
          <SideView title="You get" side={get} tone="get" />
        </div>
      )}

      {pending && !editing && (
        <Card className="space-y-4 p-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <ConfirmRow name="You" ok={myConfirmed} />
            <ConfirmRow name={other.username} ok={theirConfirmed} />
          </div>
          <p className="text-xs text-muted">
            Both players must confirm version {t.revision}. If either of you changes the offer, both confirmations reset and the new version must be reviewed again.
          </p>
          <div className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/[0.06] p-3 text-xs text-soft">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
            Check every item before confirming. Completed trades can’t be undone. Never trade for anything promised outside slid.
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {t.direction === 'incoming' ? (
              <Button variant="danger" onClick={() => setConfirmClose('decline')} loading={busy === 'decline'}>
                <X className="h-4 w-4" /> Decline
              </Button>
            ) : (
              <Button onClick={() => setConfirmClose('cancel')} loading={busy === 'cancel'}>
                <X className="h-4 w-4" /> Cancel offer
              </Button>
            )}
            <Button disabled={!p2p} onClick={() => setEditing(true)}>
              <Pencil className="h-4 w-4" /> Change offer
            </Button>
            <Button variant="primary" disabled={!p2p || myConfirmed} loading={busy === 'accept'} onClick={() => act('accept', { revision: t.revision })}>
              <Check className="h-4 w-4" /> {myConfirmed ? 'Confirmed' : theirConfirmed ? 'Confirm & complete' : `Confirm version ${t.revision}`}
            </Button>
          </div>
        </Card>
      )}

      {t.status === 'completed' && (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <span className="text-muted">Completed {timeAgo(t.completedAt)}. Something wrong with this trade?</span>
          <Button size="sm" onClick={() => setDispute(true)}>
            <AlertTriangle className="h-4 w-4" /> Open a dispute
          </Button>
        </Card>
      )}
      {t.status === 'disputed' && <Card className="p-4 text-sm text-warn">This trade is under review by the slid team. We’ll notify both players when it’s resolved.</Card>}

      <Card className="p-4">
        <h3 className="mb-3 text-sm font-semibold">Timeline</h3>
        <ol className="space-y-2">
          {d.events.map((e, i) => (
            <li key={i} className="flex items-center gap-2 text-sm">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-line-2" />
              <span className="font-medium">{e.by === 'system' ? 'Offer' : e.by === uid ? 'You' : d.profiles[e.by]?.username ?? 'Player'}</span>
              <span className="text-muted">
                {EVENT_TEXT[e.type] ?? e.type}
                {e.revision ? ` (v${e.revision})` : ''}
              </span>
              <span className="ml-auto text-xs text-muted">{timeAgo(e.at)}</span>
            </li>
          ))}
        </ol>
      </Card>

      <Modal open={!!confirmClose} onClose={() => setConfirmClose(null)} title={confirmClose === 'decline' ? 'Decline this trade?' : 'Cancel this offer?'}>
        <p className="text-sm text-muted">Any collectibles held for this trade are released. This can’t be undone.</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={() => setConfirmClose(null)}>Keep it</Button>
          <Button variant="danger" loading={!!busy} onClick={() => confirmClose && act(confirmClose)}>
            {confirmClose === 'decline' ? 'Decline' : 'Cancel offer'}
          </Button>
        </div>
      </Modal>
      <Modal open={dispute} onClose={() => setDispute(false)} title="Open a dispute">
        <p className="mb-3 text-sm text-muted">Tell us what went wrong. A moderator will review the trade record. Disputes don’t reverse trades automatically.</p>
        <Textarea rows={4} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Describe the problem (at least 10 characters)" />
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={() => setDispute(false)}>Cancel</Button>
          <Button variant="primary" disabled={reason.trim().length < 10} loading={busy === 'dispute'} onClick={() => act('dispute', { reason: reason.trim() })}>
            Submit dispute
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function ConfirmRow({ name, ok }: { name: string; ok: boolean }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-line bg-card-2 px-3 py-2 text-sm">
      {ok ? <Check className="h-4 w-4 text-lime" /> : <CircleDashed className="h-4 w-4 text-muted" />}
      <span className="font-medium">{name}</span>
      <span className="ml-auto text-xs text-muted">{ok ? 'Confirmed' : 'Not confirmed'}</span>
    </div>
  );
}

function CounterEditor({
  trade,
  uid,
  otherName,
  busy,
  onCancel,
  onSubmit,
}: {
  trade: TradeView;
  uid: string;
  otherName: string;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (give: { items: string[]; coins: number }, get: { items: string[]; coins: number }) => void;
}) {
  const { me } = useAuth();
  const s = sidesFor(trade, uid);
  const [give, setGive] = useState(s.give.items.map((i) => i.inventoryId));
  const [get, setGet] = useState(s.get.items.map((i) => i.inventoryId));
  const [giveCoins, setGiveCoins] = useState(String(s.give.coins || ''));
  const [getCoins, setGetCoins] = useState(String(s.get.coins || ''));
  const toggle = (list: string[], set: (v: string[]) => void) => (i: { id: string }) => set(list.includes(i.id) ? list.filter((x) => x !== i.id) : [...list, i.id]);
  return (
    <Card className="space-y-4 p-4">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <ArrowLeftRight className="h-4 w-4" /> Change the offer — this creates version {trade.revision + 1} and resets both confirmations.
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <InventoryPicker username={me?.profile?.username ?? null} label="You give" selected={give} onToggle={toggle(give, setGive)} tradeId={trade.id} />
          <CoinField label="Coins you add" value={giveCoins} onChange={setGiveCoins} />
        </div>
        <div className="space-y-3">
          <InventoryPicker username={otherName} label={`You get from ${otherName}`} selected={get} onToggle={toggle(get, setGet)} tradeId={trade.id} />
          <CoinField label="Coins you ask for" value={getCoins} onChange={setGetCoins} />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>Discard changes</Button>
        <Button variant="primary" loading={busy} onClick={() => onSubmit({ items: give, coins: Number(giveCoins || 0) }, { items: get, coins: Number(getCoins || 0) })}>
          Send version {trade.revision + 1}
        </Button>
      </div>
    </Card>
  );
}
