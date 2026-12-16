import { ImageResponse } from 'next/og';

export const alt = 'slid — open packs, collect, trade';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** Site-wide social card, drawn from the brand palette (no external assets or fonts). */
export default function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, background: 'linear-gradient(135deg, #111820 0%, #161F29 55%, #1D2935 100%)', color: '#fff', fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div style={{ width: 64, height: 64, borderRadius: 16, background: '#B7F532', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#111820', fontSize: 44, fontWeight: 900 }}>s</div>
          <div style={{ fontSize: 56, fontWeight: 900, letterSpacing: -2 }}>slid</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ fontSize: 76, fontWeight: 900, lineHeight: 1.05, letterSpacing: -3, display: 'flex', flexWrap: 'wrap' }}>
            <span>Open packs.&nbsp;</span>
            <span style={{ color: '#B7F532' }}>Collect.&nbsp;</span>
            <span>Trade.</span>
          </div>
          <div style={{ fontSize: 30, color: '#8B98A5' }}>Published odds · Free Slid Coins · No cash value</div>
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          {['#8b98a5', '#4fd1a5', '#4c9bff', '#a855f7', '#f5b83d', '#ff4d6d', '#5ef0ff'].map((c) => (
            <div key={c} style={{ width: 120, height: 10, borderRadius: 5, background: c }} />
          ))}
        </div>
      </div>
    ),
    size,
  );
}
