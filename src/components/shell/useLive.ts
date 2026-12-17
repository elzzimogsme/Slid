'use client';
import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { clientDb, missingConfig } from '@/lib/client/firebase';
import { api } from '@/lib/client/api';
import { rebase } from '@/lib/client/assets';
import type { GlobalOpen } from '@/lib/types';

/** Real-time global opens feed (public). Falls back to polling the API if the realtime channel fails. */
export function useLiveOpens(max = 24) {
  const [opens, setOpens] = useState<GlobalOpen[] | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let unsub: (() => void) | undefined;
    const poll = () => {
      const load = () => api<{ opens: GlobalOpen[] }>('/api/global-opens', { auth: false }).then((d) => setOpens(d.opens.slice(0, max))).catch(() => setOpens((o) => o ?? []));
      void load();
      timer = setInterval(load, 12_000);
    };
    if (missingConfig().length) {
      poll();
    } else {
      try {
        unsub = onSnapshot(
          query(collection(clientDb(), 'globalOpens'), orderBy('at', 'desc'), limit(max)),
          (s) => setOpens(s.docs.map((d) => rebase({ id: d.id, ...(d.data() as Omit<GlobalOpen, 'id' | 'at'>), at: d.data().at?.toMillis?.() ?? Date.now() }))),
          () => {
            unsub?.();
            unsub = undefined;
            poll();
          },
        );
      } catch {
        poll();
      }
    }
    return () => {
      unsub?.();
      if (timer) clearInterval(timer);
    };
  }, [max]);
  return opens;
}

/** Unread notification + message counts for the signed-in user (read-only listeners on their own docs). */
export function useUnread(uid: string | null | undefined) {
  const [notifications, setNotifications] = useState(0);
  const [messages, setMessages] = useState(0);
  useEffect(() => {
    if (!uid) {
      setNotifications(0);
      setMessages(0);
      return;
    }
    const db = clientDb();
    const a = onSnapshot(
      query(collection(db, 'notifications'), where('uid', '==', uid), where('read', '==', false), limit(99)),
      (s) => setNotifications(s.size),
      () => {},
    );
    const b = onSnapshot(
      query(collection(db, 'conversations'), where('participants', 'array-contains', uid), limit(100)),
      (s) => setMessages(s.docs.reduce((n, d) => n + ((d.data().unread?.[uid] as number) > 0 && !(d.data().muted?.[uid] as boolean) ? 1 : 0), 0)),
      () => {},
    );
    return () => {
      a();
      b();
    };
  }, [uid]);
  return { notifications, messages };
}
