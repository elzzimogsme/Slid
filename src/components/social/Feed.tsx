'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ImagePlus, Heart, Loader2, MessageSquare, MoreHorizontal, Package, Repeat2, Send, Trash2, X, Globe, Users } from 'lucide-react';
import { ref as sref, uploadBytes } from 'firebase/storage';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/Toasts';
import { ItemImage } from '@/components/items';
import { Avatar, Button, EmptyState, Modal, RarityBadge, Skeleton, Textarea, cn, timeAgo } from '@/components/ui';
import { ReportButton } from './Report';
import { api, errMsg } from '@/lib/client/api';
import { clientStorage } from '@/lib/client/firebase';
import { sfx } from '@/lib/client/sound';
import { RARITY_META, type Rarity } from '@/lib/rarity';
import type { InvItem } from '@/lib/types';

interface PostItem {
  inventoryId: string;
  itemId: string;
  name: string;
  image: string;
  rarity: Rarity;
  packName: string;
}
export interface Post {
  id: string;
  uid: string;
  username: string;
  avatar: string | null;
  text: string;
  image: string | null;
  item: PostItem | null;
  shared: { postId: string; username: string; text: string; image: string | null; item: PostItem | null } | null;
  visibility: 'public' | 'friends';
  likes: number;
  comments: number;
  shares: number;
  at: number;
  liked: boolean;
}
interface Comment {
  id: string;
  uid: string;
  username: string;
  avatar: string | null;
  text: string;
  parentId: string | null;
  at: number;
}

/** Resize + re-encode an image in the browser (strips EXIF/location metadata) before upload. */
async function compress(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not process image'))), 'image/webp', 0.85));
}

export function Composer({ onPosted, share, onClose }: { onPosted: (p: Post) => void; share?: Post | null; onClose?: () => void }) {
  const { me, user } = useAuth();
  const toast = useToast();
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [item, setItem] = useState<InvItem | null>(null);
  const [pick, setPick] = useState(false);
  const [visibility, setVisibility] = useState<'public' | 'friends'>('public');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  async function submit() {
    if (!user) return;
    setBusy(true);
    try {
      let imagePath: string | null = null;
      if (file) {
        const blob = await compress(file);
        if (blob.size > 5 * 1024 * 1024) throw new Error('Images must be under 5 MB.');
        imagePath = `posts/${user.uid}/${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}.webp`;
        await uploadBytes(sref(clientStorage(), imagePath), blob, { contentType: 'image/webp' });
      }
      const r = await api<{ post: Post }>('/api/feed', { method: 'POST', body: { text: text.trim() || undefined, imagePath, inventoryId: item?.id ?? null, sharedPostId: share?.id ?? null, visibility } });
      onPosted(r.post);
      setText('');
      setFile(null);
      setItem(null);
      sfx.success();
      onClose?.();
    } catch (e) {
      toast.error('Could not post', errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  const p = me?.profile;
  return (
    <div className="rounded-2xl border border-line/70 bg-card/50 p-4">
      <div className="flex gap-3">
        <Avatar src={p?.avatar} name={p?.username} size={38} />
        <div className="min-w-0 flex-1">
          <Textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 1000))} placeholder={share ? 'Add a comment…' : 'Show off a pull, share a tip…'} rows={2} className="border-0 bg-transparent px-0 focus:shadow-none" />
          {share && <SharedPreview s={{ postId: share.id, username: share.username, text: share.text, image: share.image, item: share.item }} />}
          {preview && (
            <div className="relative mt-2 inline-block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="Attachment preview" className="max-h-60 rounded-xl" />
              <button onClick={() => setFile(null)} className="absolute right-2 top-2 rounded-full bg-black/70 p-1" aria-label="Remove image">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          {item && (
            <div className="mt-2 flex items-center gap-3 rounded-xl border border-line bg-ink/60 p-2 pr-3">
              <ItemImage src={item.image} alt={item.name} rarity={item.rarity} className="h-12 w-12" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{item.name}</p>
                <RarityBadge rarity={item.rarity} size="xs" />
              </div>
              <button onClick={() => setItem(null)} aria-label="Remove collectible">
                <X className="h-4 w-4 text-muted" />
              </button>
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-line/60 pt-3">
            {!share && (
              <>
                <input
                  ref={input}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f && f.size > 15 * 1024 * 1024) toast.error('Image too large', 'Choose an image under 15 MB.');
                    else setFile(f ?? null);
                    e.target.value = '';
                  }}
                />
                <button onClick={() => input.current?.click()} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted hover:bg-white/5 hover:text-white">
                  <ImagePlus className="h-4 w-4" /> Image
                </button>
                <button onClick={() => setPick(true)} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted hover:bg-white/5 hover:text-white">
                  <Package className="h-4 w-4" /> Collectible
                </button>
              </>
            )}
            <button onClick={() => setVisibility((v) => (v === 'public' ? 'friends' : 'public'))} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted hover:bg-white/5 hover:text-white">
              {visibility === 'public' ? <Globe className="h-4 w-4" /> : <Users className="h-4 w-4" />}
              {visibility === 'public' ? 'Public' : 'Friends only'}
            </button>
            <Button variant="primary" size="sm" className="ml-auto" onClick={submit} loading={busy} disabled={!text.trim() && !file && !item && !share}>
              <Send className="h-3.5 w-3.5" /> {share ? 'Share' : 'Post'}
            </Button>
          </div>
        </div>
      </div>
      <ItemPicker open={pick} onClose={() => setPick(false)} onPick={(i) => setItem(i)} />
    </div>
  );
}

export function ItemPicker({ open, onClose, onPick, filter }: { open: boolean; onClose: () => void; onPick: (i: InvItem) => void; filter?: (i: InvItem) => boolean }) {
  const [items, setItems] = useState<InvItem[] | null>(null);
  useEffect(() => {
    if (open && !items)
      api<{ items: InvItem[] }>('/api/inventory')
        .then((d) => setItems(d.items))
        .catch(() => setItems([]));
  }, [open, items]);
  const list = (items ?? []).filter(filter ?? (() => true));
  return (
    <Modal open={open} onClose={onClose} title="Choose a collectible" wide>
      {!items ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="aspect-square" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">No eligible collectibles.</p>
      ) : (
        <div className="grid max-h-[60vh] grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5">
          {list.map((i) => (
            <button
              key={i.id}
              onClick={() => {
                onPick(i);
                onClose();
              }}
              className="rounded-xl border border-line bg-ink/60 p-2 text-left transition-colors hover:border-lime/50"
            >
              <ItemImage src={i.image} alt={i.name} rarity={i.rarity} className="mx-auto aspect-square w-full" />
              <p className="mt-1 truncate text-[11px] font-medium">{i.name}</p>
              <p className="text-[10px] font-semibold uppercase" style={{ color: RARITY_META[i.rarity].color }}>
                {RARITY_META[i.rarity].label}
              </p>
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}

function SharedPreview({ s }: { s: NonNullable<Post['shared']> }) {
  return (
    <div className="mt-2 rounded-xl border border-line bg-ink/50 p-3">
      <p className="text-xs font-semibold text-muted">@{s.username}</p>
      {s.text && <p className="mt-1 line-clamp-3 text-sm text-soft">{s.text}</p>}
      {s.item && <ItemChip item={s.item} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {s.image && <img src={s.image} alt="" className="mt-2 max-h-48 rounded-lg" />}
    </div>
  );
}

function ItemChip({ item }: { item: PostItem }) {
  const m = RARITY_META[item.rarity];
  return (
    <div className="rarity-frame relative mt-2 flex items-center gap-4 overflow-hidden rounded-xl border p-3" data-rarity={item.rarity} style={{ borderColor: `${m.color}55` }}>
      <div className="rarity-glow absolute inset-0" />
      <ItemImage src={item.image} alt={item.name} rarity={item.rarity} className="relative h-24 w-24" />
      <div className="relative">
        <RarityBadge rarity={item.rarity} />
        <p className="mt-1 font-semibold">{item.name}</p>
        <p className="text-xs text-muted">from {item.packName}</p>
      </div>
    </div>
  );
}

function PostCard({ post, onRemoved, onShare, initialComments }: { post: Post; onRemoved: () => void; onShare: (p: Post) => void; initialComments?: Comment[] }) {
  const { status, user, me } = useAuth();
  const toast = useToast();
  const [p, setP] = useState(post);
  const [open, setOpen] = useState(!!initialComments);
  const [comments, setComments] = useState<Comment[] | null>(initialComments ?? null);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const mine = user?.uid === p.uid;
  const signedIn = status === 'ready';

  async function like() {
    if (!signedIn) return toast.info('Sign in to like posts');
    const v = !p.liked;
    setP({ ...p, liked: v, likes: p.likes + (v ? 1 : -1) });
    sfx.favorite();
    try {
      await api(`/api/feed/${p.id}`, { method: 'POST', body: { action: v ? 'like' : 'unlike' } });
    } catch (e) {
      setP(p);
      toast.error('Could not update like', errMsg(e));
    }
  }
  const loadComments = useCallback(() => api<{ comments: Comment[] }>(`/api/feed/${p.id}`, { auth: signedIn }).then((d) => setComments(d.comments)), [p.id, signedIn]);
  async function comment() {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await api(`/api/feed/${p.id}`, { method: 'POST', body: { action: 'comment', text: text.trim(), parentId: replyTo?.id ?? null } });
      setText('');
      setReplyTo(null);
      setP((x) => ({ ...x, comments: x.comments + 1 }));
      await loadComments();
    } catch (e) {
      toast.error('Could not comment', errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function removePost() {
    if (!confirm('Delete this post?')) return;
    try {
      await api(`/api/feed/${p.id}`, { method: 'POST', body: { action: 'delete' } });
      onRemoved();
    } catch (e) {
      toast.error('Could not delete', errMsg(e));
    }
  }
  async function removeComment(c: Comment) {
    try {
      await api(`/api/feed/comments/${c.id}`, { method: 'DELETE' });
      setComments((l) => l?.filter((x) => x.id !== c.id && x.parentId !== c.id) ?? null);
      setP((x) => ({ ...x, comments: Math.max(0, x.comments - 1) }));
    } catch (e) {
      toast.error('Could not delete', errMsg(e));
    }
  }

  const roots = comments?.filter((c) => !c.parentId) ?? [];
  return (
    <motion.article layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl border border-line/70 bg-card/40 p-4">
      <header className="flex items-start gap-3">
        <Link href={`/u/${p.username}`}>
          <Avatar src={p.avatar} name={p.username} size={40} />
        </Link>
        <div className="min-w-0 flex-1">
          <Link href={`/u/${p.username}`} className="font-semibold hover:underline">
            {p.username}
          </Link>
          <p className="flex items-center gap-1 text-xs text-muted">
            {timeAgo(p.at)} · {p.visibility === 'friends' ? <Users className="h-3 w-3" /> : <Globe className="h-3 w-3" />}
          </p>
        </div>
        {signedIn && (
          <div className="relative">
            <button onClick={() => setMenu((m) => !m)} className="rounded-lg p-1.5 text-muted hover:bg-white/5" aria-label="Post options">
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {menu && (
              <div className="absolute right-0 top-full z-10 mt-1 w-40 rounded-xl border border-line bg-ink-2 p-1.5 shadow-xl" onMouseLeave={() => setMenu(false)}>
                {(mine || me?.flags.isAdmin) && (
                  <button onClick={removePost} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-danger hover:bg-white/5">
                    <Trash2 className="h-4 w-4" /> Delete
                  </button>
                )}
                {!mine && <ReportButton targetType="post" targetId={p.id} label="Report post" className="w-full rounded-lg px-2.5 py-2 !text-sm hover:bg-white/5" />}
              </div>
            )}
          </div>
        )}
      </header>
      {p.text && <p className="mt-3 whitespace-pre-line break-words text-[15px] text-soft">{p.text}</p>}
      {p.item && <ItemChip item={p.item} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {p.image && <img src={p.image} alt="" loading="lazy" className="mt-3 max-h-[520px] w-full rounded-xl object-cover" />}
      {p.shared && <SharedPreview s={p.shared} />}
      <footer className="mt-3 flex items-center gap-1 border-t border-line/50 pt-2 text-sm text-muted">
        <button onClick={like} className={cn('flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 hover:bg-white/5', p.liked && 'text-[#ff6b81]')} aria-pressed={p.liked}>
          <Heart className={cn('h-4 w-4', p.liked && 'fill-current')} /> {p.likes}
        </button>
        <button
          onClick={() => {
            setOpen((o) => !o);
            if (!comments) void loadComments();
          }}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 hover:bg-white/5"
        >
          <MessageSquare className="h-4 w-4" /> {p.comments}
        </button>
        {p.visibility === 'public' && signedIn && (
          <button onClick={() => onShare(p)} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 hover:bg-white/5">
            <Repeat2 className="h-4 w-4" /> {p.shares}
          </button>
        )}
      </footer>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="mt-3 space-y-3">
              {comments === null && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted" />}
              {roots.map((c) => (
                <div key={c.id}>
                  <CommentRow c={c} canDelete={c.uid === user?.uid || mine || !!me?.flags.isAdmin} onDelete={() => removeComment(c)} onReply={signedIn ? () => setReplyTo(c) : undefined} />
                  <div className="ml-10 mt-2 space-y-2 border-l border-line/60 pl-3">
                    {comments!
                      .filter((r) => r.parentId === c.id)
                      .map((r) => (
                        <CommentRow key={r.id} c={r} canDelete={r.uid === user?.uid || mine || !!me?.flags.isAdmin} onDelete={() => removeComment(r)} />
                      ))}
                  </div>
                </div>
              ))}
              {signedIn ? (
                <div>
                  {replyTo && (
                    <p className="mb-1 flex items-center gap-1 text-xs text-muted">
                      Replying to @{replyTo.username}
                      <button onClick={() => setReplyTo(null)} aria-label="Cancel reply">
                        <X className="h-3 w-3" />
                      </button>
                    </p>
                  )}
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void comment();
                    }}
                  >
                    <input value={text} onChange={(e) => setText(e.target.value.slice(0, 500))} placeholder="Write a comment…" className="h-10 flex-1 rounded-xl border border-line bg-ink px-3 text-sm outline-none focus:border-lime/60" />
                    <Button type="submit" size="sm" variant="primary" loading={busy} disabled={!text.trim()}>
                      <Send className="h-3.5 w-3.5" />
                    </Button>
                  </form>
                </div>
              ) : (
                <p className="text-center text-xs text-muted">Sign in to comment.</p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
}

function CommentRow({ c, canDelete, onDelete, onReply }: { c: Comment; canDelete: boolean; onDelete: () => void; onReply?: () => void }) {
  return (
    <div className="flex gap-2.5">
      <Avatar src={c.avatar} name={c.username} size={28} />
      <div className="min-w-0 flex-1">
        <div className="rounded-xl bg-ink/60 px-3 py-2">
          <Link href={`/u/${c.username}`} className="text-xs font-semibold hover:underline">
            {c.username}
          </Link>
          <p className="break-words text-sm text-soft">{c.text}</p>
        </div>
        <div className="mt-1 flex gap-3 pl-1 text-[11px] text-muted">
          <span>{timeAgo(c.at)}</span>
          {onReply && (
            <button onClick={onReply} className="hover:text-white">
              Reply
            </button>
          )}
          {canDelete && (
            <button onClick={onDelete} className="hover:text-danger">
              Delete
            </button>
          )}
          <ReportButton targetType="comment" targetId={c.id} label="Report" className="!text-[11px]" />
        </div>
      </div>
    </div>
  );
}

export function FeedList({ tab, username, composer }: { tab: 'all' | 'friends' | 'following' | 'user'; username?: string; composer?: boolean }) {
  const { status } = useAuth();
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [share, setShare] = useState<Post | null>(null);

  const load = useCallback(
    async (c?: number) => {
      const q = new URLSearchParams({ tab });
      if (username) q.set('username', username);
      if (c) q.set('cursor', String(c));
      const d = await api<{ posts: Post[]; nextCursor: number | null }>(`/api/feed?${q}`, { auth: status === 'ready' });
      setPosts((p) => (c ? [...(p ?? []), ...d.posts] : d.posts));
      setCursor(d.nextCursor);
    },
    [tab, username, status],
  );
  useEffect(() => {
    if (status === 'loading') return;
    setPosts(null);
    setError(null);
    load().catch((e) => setError(errMsg(e)));
  }, [load, status]);

  return (
    <div className="space-y-4">
      {composer && status === 'ready' && <Composer onPosted={(p) => setPosts((l) => [p, ...(l ?? [])])} />}
      {error && <p className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
      {posts === null && !error && Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-40" />)}
      {posts?.length === 0 && <EmptyState icon={<MessageSquare className="h-6 w-6" />} title="No posts yet" body={tab === 'friends' ? 'Posts from you and your friends show up here.' : tab === 'following' ? 'Follow collectors to see their posts here.' : 'Be the first to post something.'} />}
      {posts?.map((p) => (
        <PostCard key={p.id} post={p} onRemoved={() => setPosts((l) => l?.filter((x) => x.id !== p.id) ?? null)} onShare={setShare} />
      ))}
      {cursor && (
        <div className="flex justify-center">
          <Button
            variant="secondary"
            loading={more}
            onClick={async () => {
              setMore(true);
              await load(cursor).catch(() => {});
              setMore(false);
            }}
          >
            Load more
          </Button>
        </div>
      )}
      <Modal open={!!share} onClose={() => setShare(null)} title="Share post">
        {share && <Composer share={share} onClose={() => setShare(null)} onPosted={(p) => setPosts((l) => [p, ...(l ?? [])])} />}
      </Modal>
    </div>
  );
}

/** One post opened from a link (notifications, shares): `/community?post=<id>`. */
export function FocusedPost({ id, onClose }: { id: string; onClose: () => void }) {
  const { status } = useAuth();
  const [d, setD] = useState<{ post: Post; comments: Comment[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [share, setShare] = useState<Post | null>(null);
  useEffect(() => {
    if (status === 'loading') return;
    api<{ post: Post; comments: Comment[] }>(`/api/feed/${id}`, { auth: status === 'ready' })
      .then(setD)
      .catch((e) => setError(errMsg(e)));
  }, [id, status]);
  return (
    <div className="mb-6 space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="font-semibold text-soft">Linked post</span>
        <button onClick={onClose} className="text-muted hover:text-white">
          Back to feed
        </button>
      </div>
      {error ? (
        <p className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>
      ) : !d ? (
        <Skeleton className="h-40" />
      ) : (
        <div className="rounded-2xl ring-2 ring-lime/30">
          <PostCard post={d.post} initialComments={d.comments} onRemoved={onClose} onShare={setShare} />
        </div>
      )}
      <Modal open={!!share} onClose={() => setShare(null)} title="Share post">
        {share && <Composer share={share} onClose={() => setShare(null)} onPosted={() => setShare(null)} />}
      </Modal>
    </div>
  );
}
