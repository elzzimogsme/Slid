'use client';
import { useState } from 'react';
import { Flag } from 'lucide-react';
import { useToast } from '@/components/providers/Toasts';
import { Button, Modal, Select, Textarea, cn } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';

const REASONS = {
  scam: 'Scam or fraud attempt',
  cash_trading: 'Asking to trade for real money, crypto or gift cards',
  harassment: 'Harassment or bullying',
  spam: 'Spam',
  inappropriate: 'Inappropriate content',
  impersonation: 'Impersonating someone (e.g. slid staff)',
  other: 'Something else',
} as const;

export type ReportTarget = 'user' | 'listing' | 'message' | 'post' | 'comment' | 'trade';

export function ReportButton({ targetType, targetId, conversationId, label = 'Report', className, iconOnly }: { targetType: ReportTarget; targetId: string; conversationId?: string; label?: string; className?: string; iconOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className={cn('flex items-center gap-1.5 text-xs text-muted hover:text-danger', className)} aria-label={label}>
        <Flag className="h-3.5 w-3.5" />
        {!iconOnly && label}
      </button>
      <ReportDialog open={open} onClose={() => setOpen(false)} targetType={targetType} targetId={targetId} conversationId={conversationId} />
    </>
  );
}

export function ReportDialog({ open, onClose, targetType, targetId, conversationId }: { open: boolean; onClose: () => void; targetType: ReportTarget; targetId: string; conversationId?: string }) {
  const toast = useToast();
  const [reason, setReason] = useState<keyof typeof REASONS>('scam');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    try {
      await api('/api/reports', { method: 'POST', body: { targetType, targetId, reason, details: details || undefined, conversationId } });
      toast.success('Report sent', 'Thanks — our moderators will review it.');
      onClose();
      setDetails('');
    } catch (e) {
      toast.error('Could not send report', errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="Report">
      <div className="space-y-4">
        <p className="text-sm text-muted">Reports are confidential. The person you report is not told who reported them.{targetType === 'message' && ' Only the reported message is shared with moderators.'}</p>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted" htmlFor="reason">
            Reason
          </label>
          <Select id="reason" value={reason} onChange={(e) => setReason(e.target.value as keyof typeof REASONS)} className="w-full">
            {Object.entries(REASONS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted" htmlFor="details">
            Details (optional)
          </label>
          <Textarea id="details" value={details} onChange={(e) => setDetails(e.target.value.slice(0, 1000))} rows={4} placeholder="What happened?" />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={submit} loading={busy}>
            Send report
          </Button>
        </div>
      </div>
    </Modal>
  );
}
