'use client';
import { routeSearch } from '@/lib/client/route';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, ChevronLeft, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/Toasts';
import { P2PNotice } from '@/components/market/P2PNotice';
import { CoinField, InventoryPicker, SideView, type TradeSide } from '@/components/trades/TradeParts';
import { Avatar, Button, Card, Input, PageHeader, Textarea, cn, useDebounced } from '@/components/ui';
import { api, ApiError, errMsg, newRequestId } from '@/lib/client/api';
import { TRADE_MAX_COINS } from '@/lib/limits';
import type { InvItem, MiniProfile } from '@/lib/types';

export default function NewTradePage() {
  return (
    <RequireAuth>
      <NewTrade />
    </RequireAuth>
  );
}

function NewTrade() {
  const { me } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const p2p = !!me?.flags.p2pTransfers;
  const myName = me?.profile?.username ?? null;
  const [partner, setPartner] = useState<MiniProfile | null>(null);
  const [friends, setFriends] = useState<MiniProfile[]>([]);
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 300);
  const [results, setResults] = useState<MiniProfile[]>([]);
  const [give, setGive] = useState<string[]>([]);
  const [get, setGet] = useState<string[]>([]);
  const [giveCoins, setGiveCoins] = useState('');
  const [getCoins, setGetCoins] = useState('');
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<{ give: TradeSide & { score: number }; get: TradeSide & { score: number } } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'check' | 'send' | null>(null);
  const reqId = useRef<string | null>(null);

  useEffect(() => {
    const sp = new URLSearchParams(routeSearch());
    const g = sp.get('give');
    if (g) setGive([g]);
    api<{ friends: MiniProfile[] }>('/api/friends')
      .then(async (r) => {
        setFriends(r.friends);
        const to = sp.get('to');
        if (to) {
          const f = r.friends.find((x) => x.username.toLowerCase() === to.toLowerCase());
          if (f) setPartner(f);
          else {
            const s = await api<{ users: MiniProfile[] }>(`/api/users/search?q=${encodeURIComponent(to)}`);
            const u = s.users.find((x) => x.username.toLowerCase() === to.toLowerCase());
            if (u) setPartner(u);
          }
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (dq.trim().length < 2) return setResults([]);
    api<{ users: MiniProfile[] }>(`/api/users/search?q=${encodeURIComponent(dq.trim())}`)
      .then((r) => setResults(r.users.filter((u) => u.uid !== me?.user?.uid)))
      .catch(() => setResults([]));
  }, [dq, me?.user?.uid]);

  // Any change invalidates the last validation.
  useEffect(() => {
    setPreview(null);
    setError(null);
  }, [partner, give, get, giveCoins, getCoins]);

  const toggle = (list: string[], set: (v: string[]) => void) => (i: InvItem) => set(list.includes(i.id) ? list.filter((x) => x !== i.id) : [...list, i.id]);
  const body = () => ({
    to: partner!.username,
    give: { items: give, coins: Number(giveCoins || 0) },
    get: { items: get, coins: Number(getCoins || 0) },
  });

  async function check() {
    if (!partner) return;
    setBusy('check');
    try {
      setPreview(await api('/api/trades/preview', { method: 'POST', body: body() }));
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  async function send() {
    if (!partner) return;
    setBusy('send');
    reqId.current ??= newRequestId();
    try {
      const r = await api<{ id: string }>('/api/trades', { method: 'POST', body: { ...body(), message: message.trim() || undefined, requestId: reqId.current } });
      reqId.current = null;
      toast.success('Offer sent', `${partner.username} has 72 hours to respond.`);
      router.push(`/trades/${r.id}`);
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'offline') reqId.current = null;
      setError(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  const coinsOk = Number(giveCoins || 0) <= TRADE_MAX_COINS && Number(getCoins || 0) <= TRADE_MAX_COINS;
  const nonEmpty = (give.length || get.length) && (give.length || Number(giveCoins)) && (get.length || Number(getCoins));

  return (
    <div className="mx-auto max-w-[1400px] space-y-5 px-4 py-6 md:px-6">
      <Link href="/trades" className="inline-flex items-center gap-1 text-sm text-muted hover:text-white">
        <ChevronLeft className="h-4 w-4" /> Trades
      </Link>
      <PageHeader title="New trade" sub="Pick what you give and what you want. Both players must confirm the same version before anything moves." icon={<ArrowLeftRight className="h-6 w-6" />} />
      <P2PNotice enabled={p2p} />

      <Card className="p-4">
        <p className="mb-2 text-sm font-semibold">Trade with</p>
        {partner ? (
          <div className="flex items-center gap-3">
            <Avatar src={partner.avatar} name={partner.username} size={40} online={partner.online} />
            <div className="flex-1">
              <p className="font-semibold">{partner.username}</p>
              <p className="text-xs text-muted">Level {partner.level} · {partner.slidId}</p>
            </div>
            <Button
              size="sm"
              onClick={() => {
                setPartner(null);
                setGet([]);
              }}
            >
              Change
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <Input icon={<Users className="h-4 w-4" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by username or SLID ID" />
            <div className="flex flex-wrap gap-2">
              {(results.length ? results : friends).slice(0, 12).map((u) => (
                <button key={u.uid} onClick={() => setPartner(u)} className="flex items-center gap-2 rounded-xl border border-line bg-card-2 px-3 py-2 text-sm hover:border-lime/50">
                  <Avatar src={u.avatar} name={u.username} size={24} online={u.online} />
                  {u.username}
                </button>
              ))}
              {!results.length && !friends.length && <p className="text-sm text-muted">Search for a player, or add friends to see them here.</p>}
            </div>
          </div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <InventoryPicker username={myName} label="You give" selected={give} onToggle={toggle(give, setGive)} />
          <CoinField label="Coins you add" value={giveCoins} onChange={setGiveCoins} />
        </div>
        <div className="space-y-3">
          <InventoryPicker username={partner?.username ?? null} label={partner ? `You get from ${partner.username}` : 'You get'} selected={get} onToggle={toggle(get, setGet)} />
          <CoinField label="Coins you ask for" value={getCoins} onChange={setGetCoins} />
        </div>
      </div>

      <Card className="space-y-4 p-4">
        <label className="block space-y-1">
          <span className="text-sm font-medium">Message <span className="text-muted">(optional)</span></span>
          <Textarea rows={2} maxLength={200} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Say hi" />
        </label>
        <div className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/[0.06] p-3 text-xs text-soft">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
          Trades happen only inside slid. Never send money, gift cards or account details to anyone, and never agree to “pay first” deals off-site. Slid staff will never ask for your login or verification code.
        </div>
        {preview && (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-medium text-lime">
              <ShieldCheck className="h-4 w-4" /> Offer checked: every collectible is owned, unlocked and within limits.
            </p>
            <div className="grid gap-3 md:grid-cols-2">
              <SideView title="You give" side={preview.give} tone="give" />
              <SideView title="You get" side={preview.get} tone="get" />
            </div>
          </div>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button disabled={!partner || !nonEmpty || !coinsOk} loading={busy === 'check'} onClick={check}>
            Check offer
          </Button>
          <Button variant="primary" disabled={!p2p || !partner || !nonEmpty || !coinsOk} loading={busy === 'send'} onClick={send} title={p2p ? undefined : 'Trading between players is switched off during the beta'}>
            Send offer
          </Button>
        </div>
        {!p2p && <p className={cn('text-right text-xs text-muted')}>Sending is off during the beta. “Check offer” validates the trade without locking or moving anything.</p>}
      </Card>
    </div>
  );
}
