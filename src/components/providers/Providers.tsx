'use client';
import { useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import { AuthProvider } from './AuthProvider';
import { ToastProvider } from './Toasts';
import { unlockAudio } from '@/lib/client/sound';

/** Browsers only allow audio after a user gesture: unlock the Web Audio context on the first interaction. */
function SoundUnlocker() {
  useEffect(() => {
    const go = () => {
      unlockAudio();
      window.removeEventListener('pointerdown', go);
      window.removeEventListener('keydown', go);
    };
    window.addEventListener('pointerdown', go);
    window.addEventListener('keydown', go);
    return () => {
      window.removeEventListener('pointerdown', go);
      window.removeEventListener('keydown', go);
    };
  }, []);
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <ToastProvider>
          <SoundUnlocker />
          {children}
        </ToastProvider>
      </AuthProvider>
    </MotionConfig>
  );
}
