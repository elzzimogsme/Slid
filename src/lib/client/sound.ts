'use client';
/**
 * slid sound engine — every effect is synthesised with the Web Audio API (original, no licensed
 * samples, nothing to download). The AudioContext is only created after the first user
 * interaction, so nothing ever plays on page load.
 */
export type SoundCategory = 'ui' | 'sfx' | 'notifications' | 'music';
export interface AudioPrefs {
  muted: boolean;
  master: number;
  ui: number;
  sfx: number;
  notifications: number;
  music: number;
}
const KEY = 'slid.audio.v1';
export const DEFAULT_PREFS: AudioPrefs = { muted: false, master: 0.7, ui: 0.5, sfx: 0.8, notifications: 0.6, music: 0 };

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let prefs: AudioPrefs = DEFAULT_PREFS;
let unlocked = false;
const listeners = new Set<(p: AudioPrefs) => void>();

export function loadPrefs(): AudioPrefs {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    prefs = { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    prefs = DEFAULT_PREFS;
  }
  return prefs;
}
export function getPrefs() {
  return prefs;
}
export function setPrefs(p: Partial<AudioPrefs>) {
  prefs = { ...prefs, ...p };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {}
  if (master) master.gain.value = prefs.muted ? 0 : prefs.master;
  updateMusic();
  listeners.forEach((l) => l(prefs));
}
export function subscribePrefs(fn: (p: AudioPrefs) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Called from the first pointer/key event (see SoundUnlocker). */
export function unlockAudio() {
  if (unlocked || typeof window === 'undefined') return;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = prefs.muted ? 0 : prefs.master;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  unlocked = true;
  updateMusic();
}

function out(cat: SoundCategory): { c: AudioContext; dest: GainNode } | null {
  if (!ctx || !master || prefs.muted) return null;
  const v = prefs[cat];
  if (v <= 0) return null;
  if (ctx.state === 'suspended') void ctx.resume();
  const g = ctx.createGain();
  g.gain.value = v;
  g.connect(master);
  return { c: ctx, dest: g };
}

function tone(cat: SoundCategory, f: number, dur: number, o: { type?: OscillatorType; gain?: number; at?: number; to?: number; attack?: number } = {}) {
  const x = out(cat);
  if (!x) return;
  const { c, dest } = x;
  const t = c.currentTime + (o.at ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(f, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  const peak = o.gain ?? 0.2;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + (o.attack ?? 0.006));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(dest);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

let noiseBuf: AudioBuffer | null = null;
function noise(cat: SoundCategory, dur: number, o: { freq?: number; to?: number; q?: number; gain?: number; at?: number; type?: BiquadFilterType } = {}) {
  const x = out(cat);
  if (!x) return;
  const { c, dest } = x;
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = c.currentTime + (o.at ?? 0);
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = o.type ?? 'bandpass';
  f.Q.value = o.q ?? 1.2;
  f.frequency.setValueAtTime(o.freq ?? 2000, t);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain ?? 0.15, t + Math.min(0.03, dur / 3));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(dest);
  src.start(t, Math.random());
  src.stop(t + dur + 0.05);
}

const chord = (cat: SoundCategory, freqs: number[], dur: number, gain: number, at = 0, stagger = 0.06, type: OscillatorType = 'triangle') =>
  freqs.forEach((f, i) => tone(cat, f, dur, { type, gain, at: at + i * stagger }));

let lastTick = 0;
export const sfx = {
  click: () => tone('ui', 1700, 0.045, { to: 900, gain: 0.08, type: 'triangle' }),
  nav: () => tone('ui', 1100, 0.05, { to: 1400, gain: 0.05 }),
  tab: () => tone('ui', 1500, 0.035, { gain: 0.05, type: 'triangle' }),
  toggle: (on: boolean) => (on ? chord('ui', [880, 1320], 0.07, 0.06, 0, 0.04) : chord('ui', [1320, 880], 0.07, 0.06, 0, 0.04)),
  hover: () => tone('ui', 2400, 0.02, { gain: 0.015 }),
  error: () => chord('ui', [330, 247], 0.16, 0.1, 0, 0.09, 'square'),
  success: () => chord('ui', [784, 1175], 0.14, 0.08, 0, 0.06),
  coin: () => {
    tone('sfx', 1975, 0.12, { gain: 0.08, type: 'square' });
    tone('sfx', 2637, 0.22, { gain: 0.07, type: 'square', at: 0.06 });
  },
  notify: () => chord('notifications', [1318, 1975], 0.22, 0.07, 0, 0.09),
  message: () => tone('notifications', 990, 0.12, { to: 1480, gain: 0.08 }),
  friend: () => chord('notifications', [659, 880, 1318], 0.25, 0.07, 0, 0.07),
  trade: () => chord('notifications', [523, 659, 784, 1046], 0.3, 0.07, 0, 0.05),
  questComplete: () => chord('sfx', [784, 988, 1175, 1568], 0.35, 0.08, 0, 0.07),
  favorite: () => tone('sfx', 880, 0.09, { to: 1760, gain: 0.08, type: 'triangle' }),
  packSelect: () => noise('sfx', 0.35, { freq: 400, to: 3000, gain: 0.08 }),
  openClick: () => {
    tone('sfx', 140, 0.25, { to: 60, gain: 0.25 });
    noise('sfx', 0.25, { freq: 2500, to: 600, gain: 0.08 });
  },
  wrapper: () => {
    for (let i = 0; i < 6; i++) noise('sfx', 0.05, { freq: 3000 + Math.random() * 4000, q: 4, gain: 0.05, at: i * 0.04 + Math.random() * 0.02, type: 'highpass' });
  },
  tick: (progress = 0) => {
    const now = performance.now();
    if (now - lastTick < 28) return;
    lastTick = now;
    tone('sfx', 2200 - progress * 700, 0.025, { gain: 0.05 + progress * 0.03, type: 'square' });
  },
  land: () => {
    tone('sfx', 120, 0.3, { to: 55, gain: 0.3 });
    noise('sfx', 0.12, { freq: 900, gain: 0.08 });
  },
  inspect: () => noise('sfx', 0.3, { freq: 600, to: 2400, gain: 0.05 }),
  flip: () => noise('sfx', 0.18, { freq: 2600, to: 900, gain: 0.07, q: 2 }),
  collection: () => {
    chord('sfx', [523, 659, 784, 1046, 1318], 0.6, 0.07, 0, 0.08);
    noise('sfx', 0.8, { freq: 6000, gain: 0.03, type: 'highpass', at: 0.2 });
  },
  reveal: (rarity: string) => {
    switch (rarity) {
      case 'common':
      case 'uncommon':
        tone('sfx', 1046, 0.25, { gain: 0.08, type: 'triangle' });
        break;
      case 'rare':
        chord('sfx', [784, 1175, 1568], 0.4, 0.08, 0, 0.07);
        break;
      case 'epic':
        chord('sfx', [440, 523, 659, 880], 0.6, 0.08, 0, 0.08);
        noise('sfx', 0.6, { freq: 5000, gain: 0.03, type: 'highpass', at: 0.1 });
        break;
      case 'legendary':
        tone('sfx', 98, 0.6, { gain: 0.2 });
        chord('sfx', [523, 659, 784, 1046, 1318], 0.9, 0.08, 0.05, 0.09);
        noise('sfx', 1.0, { freq: 7000, gain: 0.04, type: 'highpass', at: 0.2 });
        break;
      case 'mythic':
      case 'ultra':
        tone('sfx', 55, 1.2, { gain: 0.32, to: 40 });
        noise('sfx', 1.0, { freq: 200, to: 6000, gain: 0.08 });
        chord('sfx', [392, 494, 587, 784, 988, 1175], 1.6, 0.07, 0.6, 0.1);
        if (rarity === 'ultra') chord('sfx', [1568, 1976, 2349, 3136], 1.2, 0.04, 1.3, 0.08, 'sine');
        break;
    }
  },
  suspense: (rarity: string) => {
    // Plays only after the outcome is already known and the reel has stopped: no false teasing.
    if (rarity === 'mythic' || rarity === 'ultra') noise('sfx', 1.1, { freq: 150, to: 4000, gain: 0.07 });
  },
};

// Optional ambient pad, off by default (music volume 0).
let musicNodes: { osc: OscillatorNode[]; gain: GainNode } | null = null;
function updateMusic() {
  if (!ctx || !master) return;
  const want = !prefs.muted && prefs.music > 0;
  if (want && !musicNodes) {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    const osc = [110, 164.81, 220, 277.18].map((f, i) => {
      const o = ctx!.createOscillator();
      o.type = i % 2 ? 'sine' : 'triangle';
      o.frequency.value = f;
      o.detune.value = (i - 1.5) * 4;
      o.connect(lp);
      o.start();
      return o;
    });
    lp.connect(gain).connect(master);
    musicNodes = { osc, gain };
  }
  if (musicNodes) musicNodes.gain.gain.linearRampToValueAtTime(want ? prefs.music * 0.05 : 0, ctx.currentTime + 0.8);
}
