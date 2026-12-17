'use client';
import { useState } from 'react';
import { GoogleAuthProvider, reauthenticateWithPopup } from 'firebase/auth';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { clientAuth } from '@/lib/client/firebase';
import { authCode, authMessage } from '@/lib/client/authErrors';
import { sfx } from '@/lib/client/sound';

/**
 * Re-authenticate the current user with Google again. Required before sensitive actions (deleting the account) so a
 * stolen, long-lived session can't perform them. The server also checks the token's auth_time.
 */
export function ReauthDialog({ open, onClose, onDone, reason }: { open: boolean; onClose: () => void; onDone: () => void; reason: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    const u = clientAuth().currentUser;
    if (!u) return;
    setBusy(true);
    setError(null);
    try {
      await reauthenticateWithPopup(u, new GoogleAuthProvider());
      await u.getIdToken(true);
      sfx.success();
      onDone();
    } catch (e) {
      if (!['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(authCode(e))) setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        setError(null);
        onClose();
      }}
      title="Confirm it’s you"
    >
      <div className="space-y-4">
        <p className="text-sm text-muted">{reason} Sign in with Google again to continue.</p>
        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[13px] text-danger">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </p>
        )}
        <Button variant="primary" className="w-full" onClick={start} loading={busy}>
          <ShieldCheck className="h-4 w-4" /> Continue with Google
        </Button>
      </div>
    </Modal>
  );
}
