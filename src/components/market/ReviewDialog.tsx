'use client';
import { useState } from 'react';
import { Star } from 'lucide-react';
import { useToast } from '@/components/providers/Toasts';
import { Button, Modal, Textarea, cn } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';

/** Buyer-only review of a completed marketplace transaction; the server checks eligibility. */
export function ReviewDialog({ txn, onClose, onDone }: { txn: { id: string; item: { name: string } } | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [rating, setRating] = useState(5);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (!txn) return;
    setBusy(true);
    try {
      await api('/api/market/reviews', { method: 'POST', body: { transactionId: txn.id, rating, text: text.trim() } });
      toast.success('Thanks for the review');
      setText('');
      onDone();
    } catch (e) {
      toast.error('Review failed', errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open={!!txn} onClose={onClose} title="Review seller">
      <p className="text-sm text-muted">How was buying {txn?.item.name}?</p>
      <div className="my-3 flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} onClick={() => setRating(n)} aria-label={`${n} stars`}>
            <Star className={cn('h-7 w-7', n <= rating ? 'fill-warn text-warn' : 'text-line')} />
          </button>
        ))}
      </div>
      <Textarea rows={3} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} placeholder="Optional comment" />
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={busy} onClick={submit}>
          Submit
        </Button>
      </div>
    </Modal>
  );
}
