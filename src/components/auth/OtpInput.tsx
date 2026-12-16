'use client';
import { useEffect, useRef } from 'react';
import { cn } from '@/components/ui';

/** Six-box one-time-code input with paste, backspace navigation and SMS autofill (autocomplete="one-time-code"). */
export function OtpInput({ value, onChange, onComplete, disabled, error }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; disabled?: boolean; error?: boolean }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => {
    refs.current[0]?.focus();
  }, []);
  const set = (next: string) => {
    const clean = next.replace(/\D/g, '').slice(0, 6);
    onChange(clean);
    if (clean.length === 6) onComplete?.(clean);
    refs.current[Math.min(clean.length, 5)]?.focus();
  };
  return (
    <div className="flex justify-center gap-2 sm:gap-2.5" role="group" aria-label="6-digit verification code">
      {Array.from({ length: 6 }).map((_, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={value[i] ?? ''}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${i + 1}`}
          maxLength={i === 0 ? 6 : 1}
          onFocus={(e) => e.target.select()}
          onPaste={(e) => {
            e.preventDefault();
            set(e.clipboardData.getData('text'));
          }}
          onChange={(e) => {
            const d = e.target.value.replace(/\D/g, '');
            if (d.length > 1) return set(d); // SMS autofill drops the whole code into the first box
            const next = (value.slice(0, i) + d + value.slice(i + 1)).slice(0, 6);
            onChange(next);
            if (d && i < 5) refs.current[Math.min(next.length, 5)]?.focus();
            if (d && next.length === 6) onComplete?.(next);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !value[i] && i > 0) {
              refs.current[i - 1]?.focus();
              onChange(value.slice(0, i - 1));
            } else if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
            else if (e.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus();
          }}
          className={cn(
            'h-14 w-11 rounded-xl border bg-ink text-center text-2xl font-bold tabular-nums outline-none transition-all sm:h-16 sm:w-13',
            error ? 'border-danger text-danger' : value[i] ? 'border-lime/60' : 'border-line',
            'focus:border-lime focus:shadow-[0_0_0_3px_rgba(183,245,50,0.18)] disabled:opacity-50',
          )}
        />
      ))}
    </div>
  );
}
