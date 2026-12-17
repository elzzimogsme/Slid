'use client';
import { rebase } from '@/lib/client/assets';
import { routeSearch } from '@/lib/client/route';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, limitToLast, onSnapshot, orderBy, query, where, limit } from 'firebase/firestore';
import { ArrowLeft, Bell, BellOff, MessageCircle, Package, Send, ShieldAlert, Trash2 } from 'lucide-react';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/Toasts';
import { ItemPicker } from '@/components/social/Feed';
import { ReportButton } from '@/components/social/Report';
import { ItemImage } from '@/components/items';
import { Avatar, Button, Coins, EmptyState, Skeleton, cn, timeAgo } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import { clientDb } from '@/lib/client/firebase';
import { sfx } from '@/lib/client/sound';
import { RARITY_META, type Rarity } from '@/lib/rarity';
import type { MiniProfile } from '@/lib/types';

interface Conv {
  id: string;
  other: MiniProfile | null;
  lastMessage: { from: string; text: string; at: number } | null;
  unread: number;
  muted: boolean;
}
interface Msg {
  id: string;
  from: string;
  text: string;
  attachment: { type: 'item' | 'listing' | 'trade'; id: string; name: string; image?: string; rarity?: Rarity; price?: number; status?: string } | null;
  at: number;
  deleted: boolean;
}

const pairKey = (a: string, b: string) => [a, b].sort().join('_');

export default function MessagesPage() {
  return (
    <RequireAuth>
      <Messages />
    </RequireAuth>
  );
}

function Messages() {
  const { user } = useAuth();
  const uid = user!.uid;
  const [convs, setConvs] = useState<Conv[] | null>(null);
  const [active, setActive] = useState<{ id: string; other: MiniProfile } | null>(null);

  // Profiles for the list come from the API (participants' public mini profiles); live ordering/unread from Firestore.
  const loadList = () =>
    api<{ conversations: Conv[] }>('/api/messages')
      .then((d) => setConvs(d.conversations))
      .catch(() => setConvs([]));
  useEffect(() => {
    void loadList();
    const unsub = onSnapshot(
      query(collection(clientDb(), 'conversations'), where('participants', 'array-contains', uid), limit(60)),
      (s) => {
        setConvs((prev) => {
          if (!prev) return prev;
          const known = new Map(prev.map((c) => [c.id, c]));
          let missing = false;
          const next = s.docs.map((d) => {
            const x = d.data();
            const c = known.get(d.id);
            if (!c) missing = true;
            return {
              id: d.id,
              other: c?.other ?? null,
              lastMessage: x.lastMessage ? { from: x.lastMessage.from, text: x.lastMessage.text, at: x.lastMessage.at?.toMillis?.() ?? Date.now() } : null,
              unread: x.unread?.[uid] ?? 0,
              muted: !!x.muted?.[uid],
            };
          });
          if (missing) void loadList();
          return next.sort((a, b) => (b.lastMessage?.at ?? 0) - (a.lastMessage?.at ?? 0));
        });
      },
      () => {},
    );
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  // ?c=<conversationId> (from notifications) opens that conversation once the list has loaded.
  const openedFromLink = useRef(false);
  useEffect(() => {
    if (openedFromLink.current || !convs) return;
    const c = new URLSearchParams(routeSearch()).get('c');
    const found = c ? convs.find((x) => x.id === c && x.other) : null;
    if (found) {
      openedFromLink.current = true;
      setActive({ id: found.id, other: found.other! });
    }
  }, [convs]);

  // ?to=username opens (or starts) a conversation with a friend.
  useEffect(() => {
    const to = new URLSearchParams(routeSearch()).get('to');
    if (!to) return;
    api<{ profile: MiniProfile; relationship: string }>(`/api/users/${encodeURIComponent(to)}`)
      .then((r) => setActive({ id: pairKey(uid, r.profile.uid), other: r.profile }))
      .catch(() => {});
  }, [uid]);

  return (
    <div className="mx-auto h-[calc(100dvh-4rem)] max-w-[1200px] px-0 md:px-6 md:py-6">
      <div className="flex h-full overflow-hidden border-line/70 bg-ink-2/50 md:rounded-2xl md:border">
        <aside className={cn('w-full shrink-0 flex-col border-r border-line/70 md:flex md:w-[320px]', active ? 'hidden' : 'flex')}>
          <div className="flex items-center justify-between border-b border-line/70 p-4">
            <h1 className="text-lg font-bold">Messages</h1>
            <Link href="/friends" className="text-xs text-muted hover:text-white">
              Friends →
            </Link>
          </div>
          <div className="flex-1 overflow-y-auto p-2 pb-24 md:pb-2">
            {convs === null && Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="mb-2 h-16" />)}
            {convs?.length === 0 && <p className="p-6 text-center text-sm text-muted">No conversations yet. Message a friend from their profile or your friends list.</p>}
            {convs?.map((c) =>
              c.other ? (
                <button
                  key={c.id}
                  onClick={() => {
                    sfx.click();
                    setActive({ id: c.id, other: c.other! });
                  }}
                  className={cn('flex w-full items-center gap-3 rounded-xl p-2.5 text-left transition-colors', active?.id === c.id ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]')}
                >
                  <Avatar src={c.other.avatar} name={c.other.username} size={42} online={c.other.online} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className={cn('truncate text-sm', c.unread ? 'font-bold' : 'font-medium')}>{c.other.username}</p>
                      <span className="shrink-0 text-[11px] text-muted">{c.lastMessage && timeAgo(c.lastMessage.at)}</span>
                    </div>
                    <p className={cn('truncate text-xs', c.unread ? 'text-white' : 'text-muted')}>
                      {c.lastMessage?.from === uid && 'You: '}
                      {c.lastMessage?.text}
                    </p>
                  </div>
                  {c.muted ? <BellOff className="h-3.5 w-3.5 text-muted" /> : c.unread > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-lime px-1 text-[10px] font-bold text-ink">{c.unread}</span>}
                </button>
              ) : null,
            )}
          </div>
        </aside>
        <section className={cn('min-w-0 flex-1 flex-col', active ? 'flex' : 'hidden md:flex')}>
          {active ? (
            <Thread key={active.id} convId={active.id} other={active.other} uid={uid} onBack={() => setActive(null)} muted={!!convs?.find((c) => c.id === active.id)?.muted} />
          ) : (
            <div className="grid flex-1 place-items-center p-6">
              <EmptyState icon={<MessageCircle className="h-6 w-6" />} title="Select a conversation" body="Messages are only between friends. Never share your verification codes or trade for real money." />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Thread({ convId, other, uid, onBack, muted }: { convId: string; other: MiniProfile; uid: string; onBack: () => void; muted: boolean }) {
  const toast = useToast();
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [conv, setConv] = useState<{ typing?: Record<string, { toMillis(): number } | null>; lastRead?: Record<string, { toMillis(): number }> } | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [pick, setPick] = useState(false);
  const [now, setNow] = useState(Date.now());
  const end = useRef<HTMLDivElement>(null);
  const firstLoad = useRef(true);

  useEffect(() => {
    const db = clientDb();
    const a = onSnapshot(
      query(collection(db, 'conversations', convId, 'messages'), orderBy('at', 'asc'), limitToLast(150)),
      (s) => {
        const list = s.docs.map((d) => rebase({ id: d.id, ...(d.data() as Omit<Msg, 'id' | 'at'>), at: d.data().at?.toMillis?.() ?? Date.now() }));
        setMsgs((prev) => {
          if (prev && list.length > prev.length && list[list.length - 1].from !== uid) sfx.message();
          return list;
        });
      },
      () => setMsgs((m) => m ?? []), // conversation doesn't exist yet
    );
    const b = onSnapshot(
      doc(db, 'conversations', convId),
      (s) => setConv((s.data() as typeof conv) ?? null),
      () => {},
    );
    const t = setInterval(() => setNow(Date.now()), 2000);
    return () => {
      a();
      b();
      clearInterval(t);
    };
  }, [convId, uid]);

  useEffect(() => {
    if (!msgs) return;
    end.current?.scrollIntoView({ behavior: firstLoad.current ? 'auto' : 'smooth' });
    firstLoad.current = false;
    if (msgs.length && msgs[msgs.length - 1].from !== uid) void api(`/api/messages/${convId}`, { method: 'POST', body: { action: 'read' } }).catch(() => {});
  }, [msgs, convId, uid]);

  const typingAt = conv?.typing?.[other.uid]?.toMillis?.() ?? 0;
  const typing = now - typingAt < 6000;
  const otherRead = conv?.lastRead?.[other.uid]?.toMillis?.() ?? 0;
  const lastMine = useMemo(() => [...(msgs ?? [])].reverse().find((m) => m.from === uid), [msgs, uid]);

  const lastTyping = useRef(0);
  function onType(v: string) {
    setText(v.slice(0, 1000));
    if (Date.now() - lastTyping.current > 3000 && msgs?.length) {
      lastTyping.current = Date.now();
      void api(`/api/messages/${convId}`, { method: 'POST', body: { action: 'typing' } }).catch(() => {});
    }
  }

  async function send(attachment?: { type: 'item'; id: string }) {
    if (!text.trim() && !attachment) return;
    setSending(true);
    try {
      await api('/api/messages', { method: 'POST', body: { to: other.uid, text: attachment ? '' : text.trim(), attachment: attachment ?? null } });
      if (!attachment) setText('');
      sfx.click();
    } catch (e) {
      toast.error('Message not sent', errMsg(e));
    } finally {
      setSending(false);
    }
  }

  async function mute(v: boolean) {
    try {
      await api(`/api/messages/${convId}`, { method: 'POST', body: { action: v ? 'mute' : 'unmute' } });
      toast.info(v ? 'Conversation muted' : 'Conversation unmuted');
    } catch (e) {
      toast.error('Could not update', errMsg(e));
    }
  }

  return (
    <>
      <header className="flex items-center gap-3 border-b border-line/70 p-3">
        <button onClick={onBack} className="rounded-lg p-1.5 text-muted hover:bg-white/5 md:hidden" aria-label="Back">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <Link href={`/u/${other.username}`} className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar src={other.avatar} name={other.username} size={38} online={other.online} />
          <div className="min-w-0">
            <p className="truncate font-semibold">{other.username}</p>
            <p className="text-xs text-muted">{typing ? <span className="text-lime">typing…</span> : other.online ? 'Online' : 'Offline'}</p>
          </div>
        </Link>
        <button onClick={() => mute(!muted)} className="rounded-lg p-2 text-muted hover:bg-white/5 hover:text-white" aria-label={muted ? 'Unmute' : 'Mute'} title={muted ? 'Unmute' : 'Mute'}>
          {muted ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
        </button>
        <ReportButton targetType="user" targetId={other.uid} iconOnly className="rounded-lg p-2" />
      </header>
      <div className="mx-3 mt-3 flex items-start gap-2 rounded-xl border border-warn/25 bg-warn/[0.07] px-3 py-2 text-[12px] text-warn">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <p>Stay safe: slid staff will never DM you for codes or passwords. Never trade for real money, crypto or gift cards, and don’t click unknown links.</p>
      </div>
      <div className="flex-1 space-y-1.5 overflow-y-auto p-4">
        {msgs === null && <Skeleton className="h-20" />}
        {msgs?.length === 0 && <p className="py-10 text-center text-sm text-muted">Say hi to {other.username} 👋</p>}
        {msgs?.map((m, i) => {
          const mine = m.from === uid;
          const showTime = i === 0 || m.at - msgs[i - 1].at > 10 * 60_000;
          return (
            <div key={m.id}>
              {showTime && <p className="py-2 text-center text-[11px] text-muted">{new Date(m.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</p>}
              <div className={cn('group flex items-end gap-2', mine ? 'justify-end' : 'justify-start')}>
                {mine && !m.deleted && (
                  <button
                    onClick={() => api(`/api/messages/${convId}`, { method: 'POST', body: { action: 'delete', messageId: m.id } }).catch((e) => toast.error('Could not delete', errMsg(e)))}
                    className="hidden text-muted hover:text-danger group-hover:block"
                    aria-label="Delete message"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
                <div className={cn('max-w-[78%] rounded-2xl px-3.5 py-2 text-[14px]', mine ? 'rounded-br-md bg-lime text-ink' : 'rounded-bl-md bg-card text-white', m.deleted && 'italic opacity-60')}>
                  {m.deleted ? 'Message deleted' : m.text && <p className="whitespace-pre-line break-words">{m.text}</p>}
                  {!m.deleted && m.attachment && <Attachment a={m.attachment} mine={mine} />}
                </div>
                {!mine && !m.deleted && <ReportButton targetType="message" targetId={m.id} conversationId={convId} iconOnly className="hidden group-hover:flex" />}
              </div>
              {lastMine?.id === m.id && otherRead >= m.at && <p className="pr-1 pt-0.5 text-right text-[10px] text-muted">Seen</p>}
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form
        className="flex items-end gap-2 border-t border-line/70 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <button type="button" onClick={() => setPick(true)} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line text-muted hover:text-white" aria-label="Share a collectible">
          <Package className="h-5 w-5" />
        </button>
        <textarea
          value={text}
          onChange={(e) => onType(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          rows={1}
          placeholder={`Message ${other.username}`}
          className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-line bg-ink px-3 py-2.5 text-sm outline-none focus:border-lime/60"
        />
        <Button type="submit" variant="primary" className="h-11" loading={sending} disabled={!text.trim()} aria-label="Send">
          <Send className="h-4 w-4" />
        </Button>
      </form>
      <ItemPicker open={pick} onClose={() => setPick(false)} onPick={(i) => send({ type: 'item', id: i.id })} />
    </>
  );
}

function Attachment({ a, mine }: { a: NonNullable<Msg['attachment']>; mine: boolean }) {
  const href = a.type === 'listing' ? `/market/listing/${a.id}` : a.type === 'trade' ? `/trades/${a.id}` : undefined;
  const body = (
    <div className={cn('mt-1 flex items-center gap-3 rounded-xl p-2', mine ? 'bg-ink/15' : 'bg-ink/60')}>
      {a.image ? <ItemImage src={a.image} alt={a.name} rarity={a.rarity} className="h-14 w-14" /> : <Package className="h-8 w-8" />}
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{a.name}</p>
        {a.rarity && (
          <p className="text-[11px] font-bold uppercase" style={{ color: mine ? undefined : RARITY_META[a.rarity].color }}>
            {RARITY_META[a.rarity].label}
          </p>
        )}
        {a.price !== undefined && <Coins value={a.price} className="text-xs" />}
        {a.status && <p className="text-[11px] capitalize opacity-80">{a.status}</p>}
      </div>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}
